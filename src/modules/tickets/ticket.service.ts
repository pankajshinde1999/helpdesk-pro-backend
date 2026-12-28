import type { ClientSession, Types } from 'mongoose';
import { BusinessRuleError, ConflictError, ForbiddenError, NotFoundError } from '#shared/errors/app-error.js';
import { buildMeta } from '#shared/http/pagination.js';
import { logger } from '#shared/logger/logger.js';
import { toObjectId } from '#shared/validation/common.js';
import { withMongoTransaction } from '#db/mongo.js';
import { ACTIVE_STATUSES, type Priority, type TicketStatus } from '#shared/types/roles.js';
import type { BusinessCalendar } from '#config/business-hours.js';
import type { StoredAttachment } from '#modules/messages/message.model.js';
import type { MessageRepository } from '#modules/messages/message.repository.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import { DEFAULT_SLA_POLICIES, type SlaRepository } from '#modules/sla/sla.repository.js';
import * as sla from '#modules/sla/sla.calculator.js';
import type { AssignmentService } from '#modules/assignment/assignment.service.js';
import type { ActivityService } from '#modules/activity/activity.service.js';
import type { ActivityType } from '#modules/activity/activity.model.js';
import type { RealtimeGateway } from '#realtime/realtime.gateway.js';
import type { NotificationService } from '#modules/notifications/notification.service.js';
import type { TicketChanges, TicketRef } from '#realtime/events.js';
import { nextTicketNo } from './counter.model.js';
import type { TicketDoc } from './ticket.model.js';
import type { TicketRepository } from './ticket.repository.js';
import { assertTransition, statusAfterAssign } from './ticket.state.js';
import { canView, isAdmin, isCustomerOnly, isStaff, permissions, scopeFor, type Viewer } from './ticket.policy.js';
import type { AssignDto, CreateTicketDto, CsatDto, InboxView, PriorityDto, StatusDto, TagsDto, TicketListQuery } from './ticket.schema.js';
import type { SlaInfoDto, TicketCounts, TicketDetailDto, TicketListCriteria, TicketSummaryDto } from './ticket.types.js';

type Person = { _id: Types.ObjectId; fullName: string; email: string; organization?: string };
type Lookup = { people: Map<string, Person>; teams: Map<string, { id: string; name: string; leadId: string | null }> };

const PREVIEW_LENGTH = 140;
export const preview = (body: string) => body.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH);

/** Seed data may lack newer SLA fields — normalise before running pure SLA functions. */
export const normalizeSla = (s: Partial<sla.TicketSla> & Pick<sla.TicketSla, 'firstResponseDueAt' | 'resolutionDueAt'>): sla.TicketSla => ({
  firstRespondedAt: null,
  resolvedAt: null,
  firstResponseBreached: false,
  resolutionBreached: false,
  pausedAt: null,
  pausedMinutes: 0,
  warnedAt: null,
  ...s,
});

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

export class TicketService {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly messages: MessageRepository,
    private readonly users: UsersRepository,
    private readonly teams: TeamsRepository,
    private readonly slaPolicies: SlaRepository,
    private readonly assignment: AssignmentService,
    private readonly activity: ActivityService,
    private readonly gateway: RealtimeGateway,
    private readonly calendar: BusinessCalendar,
    private readonly notifications: NotificationService,
    /** KB suggestions for a subject (injected to keep tickets independent of the KB module). */
    private readonly suggestArticles: (subject: string) => Promise<{ title: string; slug: string }[]> = async () => [],
  ) {}

  // ================================================================= queries

  async list(v: Viewer, q: TicketListQuery) {
    const criteria = this.criteriaFor(v, q);
    const sortKey = q.sort.replace(/^-/, '');
    const { items, total } = await this.tickets.list(criteria, { [sortKey]: q.sort.startsWith('-') ? -1 : 1 }, q.page, q.limit);
    const lookup = await this.lookup(items);
    return { data: items.map((t) => this.toSummary(t, v, lookup)), meta: buildMeta(q, total) };
  }

  counts(v: Viewer): Promise<TicketCounts> {
    if (!isStaff(v)) throw new ForbiddenError();
    return this.tickets.counts(scopeFor(v), v.id);
  }

  async get(v: Viewer, ticketNo: string): Promise<TicketDetailDto> {
    return this.toDetail(await this.getVisibleDoc(v, ticketNo), v);
  }

  /** Loads a ticket the viewer may see. Invisible tickets are reported as 404 (BR-09). */
  async getVisibleDoc(v: Viewer, ticketNo: string): Promise<TicketDoc> {
    const t = await this.tickets.findByNo(ticketNo);
    if (!t || !canView(v, t)) throw new NotFoundError('Ticket');
    return t;
  }

  // ================================================================ commands

  async create(v: Viewer, dto: CreateTicketDto, attachments: StoredAttachment[]): Promise<TicketDetailDto & { suggestedArticles: unknown[] }> {
    const staff = isStaff(v);
    let customerId = v.id;
    if (staff) {
      if (!dto.customerId) throw new BusinessRuleError('Choose the customer this ticket is for', [{ field: 'customerId', message: 'Required' }]);
      const customer = await this.users.findActiveCustomer(dto.customerId);
      if (!customer) throw new BusinessRuleError('Customer not found', [{ field: 'customerId', message: 'Unknown customer' }]);
      customerId = dto.customerId;
    }
    // Customers may choose LOW/MEDIUM/HIGH only; URGENT is downgraded.
    const priority: Priority = !staff && dto.priority === 'URGENT' ? 'HIGH' : dto.priority;
    const policy = await this.policyFor(priority);
    const now = new Date();

    const created = await withMongoTransaction(async (session) => {
      const ticketNo = await nextTicketNo(session);
      const routing = await this.assignment.route(dto.category, session);
      const ticket = await this.tickets.create(
        {
          ticketNo,
          subject: dto.subject,
          description: dto.description,
          customerId: toObjectId(customerId),
          category: dto.category,
          priority,
          status: 'NEW',
          channel: 'WEB',
          teamId: routing.team?._id ?? null,
          assigneeId: routing.assigneeId,
          tags: staff ? (dto.tags ?? []) : [],
          sla: sla.initialSla(now, policy, this.calendar),
          satisfaction: null,
          lastMessageAt: now,
          lastMessagePreview: preview(dto.description),
          lastMessageBy: 'CUSTOMER',
          messageCount: 1,
          reads: [{ userId: toObjectId(customerId), at: now }],
          createdBy: toObjectId(v.id),
          closedAt: null,
        },
        session,
      );
      await this.messages.create(
        { ticketId: ticket._id, authorId: toObjectId(customerId), authorRole: 'CUSTOMER', type: 'PUBLIC_REPLY', body: dto.description, attachments },
        session,
      );
      if (staff) await this.system(ticket._id, `Ticket created by ${v.fullName} on behalf of the customer`, session);
      if (routing.assigneeId) {
        const agent = (await this.users.findManyByIds([String(routing.assigneeId)]))[0];
        await this.system(ticket._id, `Auto-assigned to ${agent?.fullName ?? 'an agent'} (${routing.team!.assignmentStrategy.toLowerCase().replace('_', ' ')})`, session);
      } else if (!routing.team) {
        logger.warn({ ticketNo, category: dto.category }, 'ticket.no_routing_team');
      }
      return ticket;
    });

    this.record('TICKET_CREATED', created, v.fullName, `${created.priority} · ${created.category}`);
    logger.info({ ticketNo: created.ticketNo, teamId: String(created.teamId), assigneeId: String(created.assigneeId) }, 'ticket.created');

    const lookup = await this.lookup([created]);
    const summary = this.toSummary(created, v, lookup);
    this.gateway.ticketCreated(this.ref(created), summary);
    if (created.assigneeId) {
      this.record('TICKET_ASSIGNED', created, 'system', `Auto-assigned to ${summary.assignee?.fullName}`);
      this.gateway.ticketAssigned(this.ref(created), String(created.assigneeId), summary);
      this.notifications.notify([created.assigneeId], {
        type: 'TICKET_ASSIGNED',
        title: `${created.ticketNo} was assigned to you`,
        body: created.subject,
        ticket: this.ref(created),
      });
    }
    return { ...(await this.toDetail(created, v)), suggestedArticles: await this.suggestArticles(created.subject) };
  }

  async changeStatus(v: Viewer, ticketNo: string, dto: StatusDto) {
    const t = await this.getVisibleDoc(v, ticketNo);
    if (!isStaff(v)) throw new ForbiddenError();
    const updated = await this.applyStatus(v, t, dto.status);
    if (dto.note) {
      await this.messages.create({ ticketId: t._id, authorId: toObjectId(v.id), authorRole: this.role(v), type: 'INTERNAL_NOTE', body: dto.note, attachments: [] });
    }
    return this.toDetail(updated, v);
  }

  /**
   * Shared status transition (used by the status endpoint, "send & set status", reopen and customer replies):
   * validates the transition, applies SLA side-effects, writes a SYSTEM message + activity (BR-12).
   */
  async applyStatus(v: Viewer | 'system', t: TicketDoc, to: TicketStatus, reason?: string): Promise<TicketDoc> {
    assertTransition(t.status, to);
    const now = new Date();
    const nextSla = sla.applyTransition(normalizeSla(t.sla), t.status, to, now);
    const updated = await this.tickets.update(t._id, { status: to, sla: nextSla, ...(to === 'CLOSED' && { closedAt: now }) });
    if (!updated) throw new NotFoundError('Ticket');

    const actor = v === 'system' ? 'system' : v.fullName;
    await this.system(t._id, reason ?? `Status changed from ${t.status} to ${to} by ${actor}`);
    this.record(to === 'OPEN' && t.status === 'RESOLVED' ? 'TICKET_REOPENED' : 'STATUS_CHANGED', updated, actor, `${t.status} → ${to}`);
    this.gateway.ticketUpdated(this.ref(updated), { status: to }, v === 'system' ? 'system' : v.id);
    logger.info({ ticketNo: t.ticketNo, from: t.status, to }, 'ticket.status_changed');
    return updated;
  }

  async changePriority(v: Viewer, ticketNo: string, dto: PriorityDto) {
    const t = await this.getVisibleDoc(v, ticketNo);
    this.assertCan(v, t, 'canChangePriority', await this.leadOf(t));
    if (t.priority === dto.priority) return this.toDetail(t, v);

    const policy = await this.policyFor(dto.priority);
    const nextSla = sla.recomputeForPriority(normalizeSla(t.sla), t.createdAt, policy, this.calendar); // BR-05
    const updated = await this.tickets.update(t._id, { priority: dto.priority, sla: nextSla });
    await this.system(t._id, `Priority changed from ${t.priority} to ${dto.priority} by ${v.fullName} — SLA recalculated`);
    this.record('PRIORITY_CHANGED', updated!, v.fullName, `${t.priority} → ${dto.priority}`);
    this.gateway.ticketUpdated(this.ref(updated!), { priority: dto.priority }, v.id);
    return this.toDetail(updated!, v);
  }

  async assign(v: Viewer, ticketNo: string, dto: AssignDto) {
    const t = await this.getVisibleDoc(v, ticketNo);
    if (!isStaff(v)) throw new ForbiddenError();
    if (t.status === 'CLOSED') throw new BusinessRuleError('Closed tickets are read-only');

    const currentTeamId = t.teamId ? String(t.teamId) : null;
    const targetTeamId = dto.teamId ?? currentTeamId;
    const teamChanged = targetTeamId !== currentTeamId;
    const perms = permissions(v, t, await this.leadOf(t));

    if (teamChanged && !perms.canChangeTeam) throw new ForbiddenError('Only admins can move tickets between teams');
    if (dto.assigneeId) {
      const selfAssign = dto.assigneeId === v.id && perms.canSelfAssign && !teamChanged;
      if (!perms.canAssignAny && !selfAssign) throw new ForbiddenError('You can only assign unassigned tickets to yourself');
      if (!targetTeamId) throw new BusinessRuleError('Ticket has no team — choose a team first');
      const members = await this.users.findManyByIds([dto.assigneeId]);
      const a = members[0];
      if (!a || !a.isActive || !a.roles.includes('AGENT') || !a.teamIds.map(String).includes(targetTeamId)) {
        throw new BusinessRuleError('Assignee must be an active agent of the team', [{ field: 'assigneeId', message: 'Not a team member' }]);
      }
    } else if (!perms.canAssignAny && String(t.assigneeId) !== v.id) {
      throw new ForbiddenError('You can only unassign yourself');
    }

    const assigneeId = dto.assigneeId ? toObjectId(dto.assigneeId) : null;
    if (String(assigneeId) === String(t.assigneeId) && !teamChanged) return this.toDetail(t, v);

    const status = statusAfterAssign(t.status, !!assigneeId);
    const updated = await this.tickets.update(t._id, {
      assigneeId,
      teamId: targetTeamId ? toObjectId(targetTeamId) : null,
      status,
    });
    const lookup = await this.lookup([updated!]);
    const summary = this.toSummary(updated!, v, lookup);
    const who = summary.assignee?.fullName;
    const text = [
      teamChanged ? `Moved to team ${summary.team?.name ?? '—'}` : null,
      who ? `Assigned to ${who}` : 'Unassigned',
    ]
      .filter(Boolean)
      .join(' · ');
    await this.system(t._id, `${text} by ${v.fullName}`);
    this.record('TICKET_ASSIGNED', updated!, v.fullName, text);

    const changes: TicketChanges = { assigneeId: assigneeId ? String(assigneeId) : null };
    if (teamChanged) changes.teamId = targetTeamId;
    if (status !== t.status) changes.status = status;
    this.gateway.ticketUpdated(this.ref(updated!), changes, v.id);
    if (assigneeId) {
      this.gateway.ticketAssigned(this.ref(updated!), String(assigneeId), summary);
      this.notifications.notify(
        [assigneeId],
        { type: 'TICKET_ASSIGNED', title: `${t.ticketNo} was assigned to you by ${v.fullName}`, body: t.subject, ticket: this.ref(updated!) },
        v.id, // no notification for self-assignment
      );
    }
    logger.info({ ticketNo, assigneeId: changes.assigneeId, teamId: targetTeamId }, 'ticket.assigned');
    return this.toDetail(updated!, v);
  }

  async setTags(v: Viewer, ticketNo: string, dto: TagsDto) {
    const t = await this.getVisibleDoc(v, ticketNo);
    this.assertCan(v, t, 'canEditTags', await this.leadOf(t));
    const updated = await this.tickets.update(t._id, { tags: dto.tags });
    this.gateway.ticketUpdated(this.ref(updated!), { tags: dto.tags }, v.id);
    return this.toDetail(updated!, v);
  }

  /** Customer reopens a RESOLVED ticket (CLOSED requires a new ticket). */
  async reopen(v: Viewer, ticketNo: string) {
    const t = await this.getVisibleDoc(v, ticketNo);
    if (String(t.customerId) !== v.id) throw new ForbiddenError('Only the customer can reopen this ticket');
    if (t.status !== 'RESOLVED') throw new BusinessRuleError('Only resolved tickets can be reopened');
    const updated = await this.applyStatus(v, t, 'OPEN', `Ticket reopened by ${v.fullName}`);
    return this.toDetail(updated, v);
  }

  /** BR-10: once, by the ticket's customer, only when RESOLVED or CLOSED. */
  async rate(v: Viewer, ticketNo: string, dto: CsatDto) {
    const t = await this.getVisibleDoc(v, ticketNo);
    if (String(t.customerId) !== v.id) throw new ForbiddenError('Only the customer can rate this ticket');
    if (t.status !== 'RESOLVED' && t.status !== 'CLOSED') throw new BusinessRuleError('You can rate a ticket once it is resolved');
    if (t.satisfaction) throw new ConflictError('This ticket has already been rated');
    const satisfaction = { rating: dto.rating, ...(dto.comment && { comment: dto.comment }), at: new Date() };
    const updated = await this.tickets.setSatisfactionOnce(t._id, satisfaction);
    if (!updated) throw new ConflictError('This ticket has already been rated'); // lost a race
    await this.system(t._id, `Customer rated the support ${dto.rating}/5`);
    this.record('CSAT_RECEIVED', updated, v.fullName, `${dto.rating}/5`);
    if (updated.assigneeId) {
      this.notifications.notify([updated.assigneeId], { type: 'CSAT_RECEIVED', title: `${t.ticketNo} rated ${dto.rating}/5`, body: dto.comment ?? t.subject, ticket: this.ref(updated) });
    }
    this.gateway.ticketUpdated(this.ref(updated), {}, v.id);
    logger.info({ ticketNo, rating: dto.rating }, 'ticket.csat');
    return this.toDetail(updated, v);
  }

  async markRead(t: TicketDoc, userId: string, at: Date) {
    await this.tickets.setRead(t._id, userId, at);
  }

  // ================================================================ mapping

  ref(t: TicketDoc): TicketRef {
    return { id: String(t._id), ticketNo: t.ticketNo, teamId: t.teamId ? String(t.teamId) : null, customerId: String(t.customerId) };
  }

  async toDetail(t: TicketDoc, v: Viewer): Promise<TicketDetailDto> {
    const lookup = await this.lookup([t]);
    const summary = this.toSummary(t, v, lookup);
    const customer = lookup.people.get(String(t.customerId));
    const leadId = t.teamId ? (lookup.teams.get(String(t.teamId))?.leadId ?? null) : null;
    return {
      ...summary,
      description: t.description,
      channel: t.channel,
      customer: { ...summary.customer, email: customer?.email ?? '', organization: customer?.organization ?? null },
      slaStatus: sla.progress(normalizeSla(t.sla), t.createdAt),
      satisfaction: t.satisfaction ? { rating: t.satisfaction.rating, comment: t.satisfaction.comment ?? null, at: iso(t.satisfaction.at)! } : null,
      closedAt: iso(t.closedAt),
      permissions: permissions(v, t, leadId),
    };
  }

  private toSummary(t: TicketDoc, v: Viewer, lookup: Lookup): TicketSummaryDto {
    const person = (id: Types.ObjectId | null) => {
      if (!id) return null;
      const p = lookup.people.get(String(id));
      return { id: String(id), fullName: p?.fullName ?? 'Unknown user' };
    };
    const team = t.teamId ? lookup.teams.get(String(t.teamId)) : undefined;
    const myRead = t.reads?.find((r) => String(r.userId) === v.id)?.at;
    const mySide = isCustomerOnly(v) ? 'CUSTOMER' : 'AGENT';
    const s = normalizeSla(t.sla);
    const slaDto: SlaInfoDto = {
      firstResponseDueAt: iso(s.firstResponseDueAt)!,
      resolutionDueAt: iso(s.resolutionDueAt)!,
      firstRespondedAt: iso(s.firstRespondedAt),
      resolvedAt: iso(s.resolvedAt),
      firstResponseBreached: s.firstResponseBreached,
      resolutionBreached: s.resolutionBreached,
      pausedAt: iso(s.pausedAt),
    };
    return {
      id: String(t._id),
      ticketNo: t.ticketNo,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      category: t.category,
      customer: person(t.customerId)!,
      assignee: person(t.assigneeId),
      teamId: t.teamId ? String(t.teamId) : null,
      team: team ? { id: team.id, name: team.name } : null,
      tags: t.tags ?? [],
      sla: slaDto,
      lastMessageAt: iso(t.lastMessageAt ?? t.createdAt)!,
      lastMessagePreview: t.lastMessagePreview ?? '',
      messageCount: t.messageCount ?? 0,
      unread: (t.lastMessageBy ?? 'CUSTOMER') !== mySide && (!myRead || new Date(t.lastMessageAt) > new Date(myRead)),
      createdAt: iso(t.createdAt)!,
      updatedAt: iso(t.updatedAt ?? t.createdAt)!,
    };
  }

  private async lookup(tickets: TicketDoc[]): Promise<Lookup> {
    const personIds = tickets.flatMap((t) => [String(t.customerId), ...(t.assigneeId ? [String(t.assigneeId)] : [])]);
    const teamIds = [...new Set(tickets.filter((t) => t.teamId).map((t) => String(t.teamId)))];
    const [people, teams] = await Promise.all([this.users.findManyByIds(personIds), teamIds.length ? this.teams.findByIds(teamIds) : []]);
    return {
      people: new Map(people.map((p) => [String(p._id), p as Person])),
      teams: new Map(teams.map((t) => [String(t._id), { id: String(t._id), name: t.name, leadId: t.leadId ? String(t.leadId) : null }])),
    };
  }

  // ================================================================ helpers

  /** Inbox view → filter set (kept on the server so list and counts agree). */
  private criteriaFor(v: Viewer, q: TicketListQuery): TicketListCriteria {
    const c: TicketListCriteria = {
      scope: scopeFor(v),
      meId: v.id,
      statuses: q.status,
      priorities: q.priority,
      category: q.category,
      teamId: q.teamId,
      assignee: q.assignee,
      tag: q.tag,
      breached: q.breached,
      q: q.q,
      from: q.from ? new Date(q.from) : undefined,
      to: q.to ? new Date(q.to) : undefined,
    };
    const views: Record<InboxView, Partial<TicketListCriteria>> = {
      mine: { assignee: 'me', statuses: c.statuses ?? ACTIVE_STATUSES },
      unassigned: { assignee: 'unassigned', statuses: c.statuses ?? ACTIVE_STATUSES },
      team: { statuses: c.statuses ?? ACTIVE_STATUSES },
      breached: { breached: true, statuses: c.statuses ?? ACTIVE_STATUSES },
      pending: { statuses: ['PENDING'] },
      all: {},
    };
    return q.view && isStaff(v) ? { ...c, ...views[q.view] } : c;
  }

  private async policyFor(priority: Priority) {
    const p = await this.slaPolicies.findActiveByPriority(priority);
    if (!p) logger.warn({ priority }, 'sla.policy_missing_using_default');
    return p ?? DEFAULT_SLA_POLICIES[priority];
  }

  private async leadOf(t: TicketDoc): Promise<string | null> {
    if (!t.teamId) return null;
    const team = await this.teams.findById(String(t.teamId));
    return team?.leadId ? String(team.leadId) : null;
  }

  private assertCan(v: Viewer, t: TicketDoc, perm: keyof ReturnType<typeof permissions>, leadId: string | null) {
    if (t.status === 'CLOSED') throw new BusinessRuleError('Closed tickets are read-only');
    if (!permissions(v, t, leadId)[perm]) throw new ForbiddenError();
  }

  private role(v: Viewer): 'ADMIN' | 'AGENT' | 'CUSTOMER' {
    return isAdmin(v) ? 'ADMIN' : isStaff(v) ? 'AGENT' : 'CUSTOMER';
  }

  /** BR-12: every state change leaves a SYSTEM message in the conversation. */
  async system(ticketId: Types.ObjectId, body: string, session?: ClientSession) {
    return this.messages.create({ ticketId, authorId: null, authorRole: 'SYSTEM', type: 'SYSTEM', body, attachments: [] }, session);
  }

  private record(type: ActivityType, t: TicketDoc, actor: string, detail?: string) {
    this.activity.record({ type, ticketId: t._id, ticketNo: t.ticketNo, teamId: t.teamId, actor, detail });
  }
}
