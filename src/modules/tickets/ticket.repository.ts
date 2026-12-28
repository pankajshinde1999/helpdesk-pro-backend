import type { ClientSession, FilterQuery, PipelineStage } from 'mongoose';
import { toObjectId } from '#shared/validation/common.js';
import { escapeRegex } from '#shared/http/pagination.js';
import { ACTIVE_STATUSES } from '#shared/types/roles.js';
import { TicketModel, type TicketDoc } from './ticket.model.js';
import type { TicketCounts, TicketListCriteria, TicketScope } from './ticket.types.js';

type NewTicket = Omit<TicketDoc, '_id' | 'createdAt' | 'updatedAt'>;

function scopeFilter(scope: TicketScope): FilterQuery<TicketDoc> {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'customer':
      return { customerId: toObjectId(scope.customerId) };
    case 'agent':
      return { $or: [{ teamId: { $in: scope.teamIds.map(toObjectId) } }, { assigneeId: toObjectId(scope.userId) }] };
  }
}

const breachedFilter: FilterQuery<TicketDoc> = {
  $or: [{ 'sla.firstResponseBreached': true }, { 'sla.resolutionBreached': true }],
};

export class TicketRepository {
  async create(data: NewTicket, session?: ClientSession) {
    const [doc] = await TicketModel.create([data], { session });
    return doc!.toObject();
  }

  findByNo(ticketNo: string) {
    return TicketModel.findOne({ ticketNo }).lean();
  }

  findById(id: string) {
    return TicketModel.findById(id).lean();
  }

  async list(c: TicketListCriteria, sort: Record<string, 1 | -1>, page: number, limit: number) {
    const filter = this.buildFilter(c);
    const textSearch = !!c.q && !/^HD-\d+$/i.test(c.q);
    const query = TicketModel.find(filter, textSearch ? { score: { $meta: 'textScore' } } : undefined)
      .sort(textSearch ? { score: { $meta: 'textScore' }, ...sort } : sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    const [items, total] = await Promise.all([query, TicketModel.countDocuments(filter)]);
    return { items, total };
  }

  /** Sidebar badges in one round trip. */
  async counts(scope: TicketScope, meId: string): Promise<TicketCounts> {
    const active = { status: { $in: ACTIVE_STATUSES } };
    const facet = (match: FilterQuery<TicketDoc>) => [{ $match: match }, { $count: 'n' }];
    const pipeline: PipelineStage[] = [
      { $match: scopeFilter(scope) },
      {
        $facet: {
          mine: facet({ ...active, assigneeId: toObjectId(meId) }),
          unassigned: facet({ ...active, assigneeId: null }),
          team: facet(active),
          breached: facet({ ...active, ...breachedFilter }),
          pending: facet({ status: 'PENDING' }),
          all: [{ $count: 'n' }],
        },
      },
    ] as PipelineStage[];
    const [row] = await TicketModel.aggregate<Record<keyof TicketCounts, { n: number }[]>>(pipeline);
    const n = (k: keyof TicketCounts) => row?.[k]?.[0]?.n ?? 0;
    return { mine: n('mine'), unassigned: n('unassigned'), team: n('team'), breached: n('breached'), pending: n('pending'), all: n('all') };
  }

  /** `$set` (+ optional `$inc`) and return the updated document. */
  update(id: TicketDoc['_id'], set: Partial<TicketDoc>, inc?: Partial<Record<'messageCount', number>>, session?: ClientSession) {
    return TicketModel.findByIdAndUpdate(
      id,
      { $set: set, ...(inc && { $inc: inc }) },
      { new: true, runValidators: true, session },
    ).lean();
  }

  /** Sets CSAT only if none exists (atomic once-only, BR-10). */
  setSatisfactionOnce(id: TicketDoc['_id'], satisfaction: NonNullable<TicketDoc['satisfaction']>) {
    return TicketModel.findOneAndUpdate({ _id: id, satisfaction: null }, { $set: { satisfaction } }, { new: true }).lean();
  }

  /** Replaces this user's read marker (`reads` keeps one entry per user). */
  async setRead(id: TicketDoc['_id'], userId: string, at: Date) {
    const uid = toObjectId(userId);
    await TicketModel.updateOne({ _id: id }, [
      {
        $set: {
          reads: {
            $concatArrays: [
              { $filter: { input: { $ifNull: ['$reads', []] }, cond: { $ne: ['$$this.userId', uid] } } },
              [{ userId: uid, at }],
            ],
          },
        },
      },
    ]);
  }

  // ------------------------------------------------------------ job queries (partial SLA indexes)

  /** Not yet responded, not yet flagged, first-response deadline passed. */
  findFirstResponseBreaches(now: Date) {
    return TicketModel.find({
      status: { $nin: ['RESOLVED', 'CLOSED'] },
      'sla.firstRespondedAt': null,
      'sla.firstResponseBreached': { $ne: true },
      'sla.firstResponseDueAt': { $lt: now },
    }).lean();
  }

  /** Paused (PENDING) tickets never breach resolution (BR-03). */
  findResolutionBreaches(now: Date) {
    return TicketModel.find({
      status: { $nin: ['RESOLVED', 'CLOSED'] },
      'sla.resolvedAt': null,
      'sla.resolutionBreached': { $ne: true },
      'sla.pausedAt': null,
      'sla.resolutionDueAt': { $lt: now },
    }).lean();
  }

  /** Active, un-paused tickets that may need an 80 % warning (filtered precisely in the job). */
  findWarningCandidates(limit = 1000) {
    return TicketModel.find({
      status: { $in: ['NEW', 'OPEN', 'ON_HOLD'] },
      'sla.pausedAt': null,
      $or: [
        { 'sla.firstRespondedAt': null, 'sla.firstResponseBreached': { $ne: true } },
        { 'sla.firstRespondedAt': { $ne: null }, 'sla.resolutionBreached': { $ne: true } },
      ],
    })
      .limit(limit)
      .lean();
  }

  async flag(ids: TicketDoc['_id'][], set: Record<string, unknown>) {
    if (!ids.length) return;
    await TicketModel.updateMany({ _id: { $in: ids } }, { $set: set });
  }

  findAutoCloseCandidates(resolvedBefore: Date, limit = 500) {
    return TicketModel.find({ status: 'RESOLVED', 'sla.resolvedAt': { $lte: resolvedBefore } }).limit(limit).lean();
  }

  private buildFilter(c: TicketListCriteria): FilterQuery<TicketDoc> {
    const and: FilterQuery<TicketDoc>[] = [scopeFilter(c.scope)];
    if (c.statuses?.length) and.push({ status: { $in: c.statuses } });
    if (c.priorities?.length) and.push({ priority: { $in: c.priorities } });
    if (c.category) and.push({ category: c.category });
    if (c.teamId) and.push({ teamId: toObjectId(c.teamId) });
    if (c.assignee === 'me') and.push({ assigneeId: toObjectId(c.meId) });
    else if (c.assignee === 'unassigned') and.push({ assigneeId: null });
    else if (c.assignee) and.push({ assigneeId: toObjectId(c.assignee) });
    if (c.tag) and.push({ tags: c.tag });
    if (c.breached) and.push(breachedFilter);
    if (c.from || c.to) and.push({ createdAt: { ...(c.from && { $gte: c.from }), ...(c.to && { $lte: c.to }) } });
    if (c.q) {
      and.push(
        /^HD-\d+$/i.test(c.q)
          ? { ticketNo: { $regex: `^${escapeRegex(c.q.toUpperCase())}` } }
          : { $text: { $search: c.q } },
      );
    }
    return and.length === 1 ? and[0]! : { $and: and };
  }
}
