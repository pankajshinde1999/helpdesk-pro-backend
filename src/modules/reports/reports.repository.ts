import type { FilterQuery, PipelineStage, Types } from 'mongoose';
import { env } from '#config/env.js';
import { ACTIVE_STATUSES } from '#shared/types/roles.js';
import { TicketModel, type TicketDoc } from '#modules/tickets/ticket.model.js';

/** `null` = all teams (admin). */
export type TeamScope = Types.ObjectId[] | null;

const scopeMatch = (teams: TeamScope): FilterQuery<TicketDoc> => (teams ? { teamId: { $in: teams } } : {});
const minutesBetween = (a: string, b: string) => ({ $divide: [{ $subtract: [a, b] }, 60_000] });
const TZ = env.BUSINESS_TIMEZONE;

/** All reporting aggregations (read-only). Times are wall-clock; SLA flags carry the business-hours view. */
export class ReportsRepository {
  async overview(teams: TeamScope, since: Date, csatSince: Date) {
    const [row] = await TicketModel.aggregate<{
      byStatus: { _id: string; n: number }[];
      byPriority: { _id: string; n: number }[];
      unassigned: { n: number }[];
      breached: { n: number }[];
      frt: { avg: number | null; n: number }[];
      csat: { avg: number | null; n: number }[];
      backlog: { _id: string; n: number }[];
    }>([
      { $match: scopeMatch(teams) },
      {
        $facet: {
          byStatus: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
          byPriority: [{ $match: { status: { $in: ACTIVE_STATUSES } } }, { $group: { _id: '$priority', n: { $sum: 1 } } }],
          unassigned: [{ $match: { status: { $in: ACTIVE_STATUSES }, assigneeId: null } }, { $count: 'n' }],
          breached: [
            { $match: { status: { $in: ACTIVE_STATUSES }, $or: [{ 'sla.firstResponseBreached': true }, { 'sla.resolutionBreached': true }] } },
            { $count: 'n' },
          ],
          frt: [
            { $match: { 'sla.firstRespondedAt': { $gte: since } } },
            { $group: { _id: null, avg: { $avg: minutesBetween('$sla.firstRespondedAt', '$createdAt') }, n: { $sum: 1 } } },
          ],
          csat: [{ $match: { 'satisfaction.at': { $gte: csatSince } } }, { $group: { _id: null, avg: { $avg: '$satisfaction.rating' }, n: { $sum: 1 } } }],
          // Backlog age buckets for open tickets (days since creation).
          backlog: [
            { $match: { status: { $in: ACTIVE_STATUSES } } },
            {
              $bucket: {
                groupBy: { $divide: [{ $subtract: ['$$NOW', '$createdAt'] }, 86_400_000] },
                boundaries: [0, 1, 3, 7, 30, 100000],
                default: 'older',
                output: { n: { $sum: 1 } },
              },
            },
          ],
        },
      },
    ] as PipelineStage[]);
    return row!;
  }

  async sla(teams: TeamScope, from: Date, to: Date) {
    const [row] = await TicketModel.aggregate<{ fr: { met: number; total: number }[]; res: { met: number; total: number }[] }>([
      { $match: { ...scopeMatch(teams), createdAt: { $gte: from, $lte: to } } },
      {
        $facet: {
          // Decided = responded, or already breached.
          fr: [
            { $match: { $or: [{ 'sla.firstRespondedAt': { $ne: null } }, { 'sla.firstResponseBreached': true }] } },
            { $group: { _id: null, total: { $sum: 1 }, met: { $sum: { $cond: [{ $eq: ['$sla.firstResponseBreached', true] }, 0, 1] } } } },
          ],
          res: [
            { $match: { $or: [{ 'sla.resolvedAt': { $ne: null } }, { 'sla.resolutionBreached': true }] } },
            { $group: { _id: null, total: { $sum: 1 }, met: { $sum: { $cond: [{ $eq: ['$sla.resolutionBreached', true] }, 0, 1] } } } },
          ],
        },
      },
    ]);
    return { fr: row?.fr[0] ?? { met: 0, total: 0 }, res: row?.res[0] ?? { met: 0, total: 0 } };
  }

  agents(teams: TeamScope, from: Date, to: Date, assigneeId?: Types.ObjectId) {
    return TicketModel.aggregate<{ _id: Types.ObjectId; resolved: number; avgFrt: number | null; csat: number | null; csatCount: number; open: number }>([
      { $match: { ...scopeMatch(teams), assigneeId: assigneeId ?? { $ne: null } } },
      {
        $group: {
          _id: '$assigneeId',
          resolved: { $sum: { $cond: [{ $and: [{ $gte: ['$sla.resolvedAt', from] }, { $lte: ['$sla.resolvedAt', to] }] }, 1, 0] } },
          frtSum: {
            $sum: {
              $cond: [{ $and: [{ $gte: ['$sla.firstRespondedAt', from] }, { $lte: ['$sla.firstRespondedAt', to] }] }, minutesBetween('$sla.firstRespondedAt', '$createdAt'), 0],
            },
          },
          frtN: { $sum: { $cond: [{ $and: [{ $gte: ['$sla.firstRespondedAt', from] }, { $lte: ['$sla.firstRespondedAt', to] }] }, 1, 0] } },
          csatSum: { $sum: { $cond: [{ $and: [{ $gte: ['$satisfaction.at', from] }, { $lte: ['$satisfaction.at', to] }] }, '$satisfaction.rating', 0] } },
          csatCount: { $sum: { $cond: [{ $and: [{ $gte: ['$satisfaction.at', from] }, { $lte: ['$satisfaction.at', to] }] }, 1, 0] } },
          open: { $sum: { $cond: [{ $in: ['$status', ACTIVE_STATUSES] }, 1, 0] } },
        },
      },
      {
        $project: {
          resolved: 1,
          open: 1,
          csatCount: 1,
          avgFrt: { $cond: [{ $gt: ['$frtN', 0] }, { $divide: ['$frtSum', '$frtN'] }, null] },
          csat: { $cond: [{ $gt: ['$csatCount', 0] }, { $divide: ['$csatSum', '$csatCount'] }, null] },
        },
      },
      { $sort: { resolved: -1, csat: -1 } },
      { $limit: 50 },
    ]);
  }

  /** Tickets created per weekday (1 = Sunday … 7 = Saturday) × hour, in the business time zone. */
  heatmap(teams: TeamScope, since: Date) {
    return TicketModel.aggregate<{ _id: { d: number; h: number }; n: number }>([
      { $match: { ...scopeMatch(teams), createdAt: { $gte: since } } },
      { $group: { _id: { d: { $dayOfWeek: { date: '$createdAt', timezone: TZ } }, h: { $hour: { date: '$createdAt', timezone: TZ } } }, n: { $sum: 1 } } },
    ]);
  }

  csatTrend(teams: TeamScope, since: Date) {
    return TicketModel.aggregate<{ _id: string; avg: number; n: number }>([
      { $match: { ...scopeMatch(teams), 'satisfaction.at': { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$satisfaction.at', timezone: TZ } }, avg: { $avg: '$satisfaction.rating' }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);
  }

  /** Streams tickets for CSV export (bounded). */
  exportCursor(teams: TeamScope, from: Date, to: Date) {
    return TicketModel.find({ ...scopeMatch(teams), createdAt: { $gte: from, $lte: to } })
      .sort({ createdAt: 1 })
      .limit(50_000)
      .lean()
      .cursor();
  }
}
