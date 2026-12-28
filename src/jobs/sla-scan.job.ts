import { env } from '#config/env.js';
import { logger } from '#shared/logger/logger.js';
import * as sla from '#modules/sla/sla.calculator.js';
import type { TicketRepository } from '#modules/tickets/ticket.repository.js';
import type { TicketDoc } from '#modules/tickets/ticket.model.js';
import type { TicketService } from '#modules/tickets/ticket.service.js';
import { normalizeSla } from '#modules/tickets/ticket.service.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { NotificationService } from '#modules/notifications/notification.service.js';
import type { ActivityService } from '#modules/activity/activity.service.js';
import type { RealtimeGateway } from '#realtime/realtime.gateway.js';
import type { SlaKind } from '#realtime/events.js';

const KIND_LABEL: Record<SlaKind, string> = { FIRST_RESPONSE: 'First response', RESOLUTION: 'Resolution' };

/**
 * Every minute (BR-06/BR-07): flag breaches once, warn once at SLA_WARNING_PCT, escalate URGENT breaches.
 * Idempotent: flags are set before events are emitted, and queries skip already-flagged tickets.
 */
export class SlaScanJob {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly ticketService: TicketService,
    private readonly teams: TeamsRepository,
    private readonly users: UsersRepository,
    private readonly notifications: NotificationService,
    private readonly activity: ActivityService,
    private readonly gateway: RealtimeGateway,
  ) {}

  async run(now = new Date()) {
    const started = Date.now();
    const fr = await this.tickets.findFirstResponseBreaches(now);
    await this.tickets.flag(fr.map((t) => t._id), { 'sla.firstResponseBreached': true });

    const res = await this.tickets.findResolutionBreaches(now);
    await this.tickets.flag(res.map((t) => t._id), { 'sla.resolutionBreached': true });

    const warned = await this.warnings(now);

    const leads = new Map<string, string | null>();
    const admins = fr.some((t) => t.priority === 'URGENT') || res.some((t) => t.priority === 'URGENT') ? await this.users.findActiveAdminIds() : [];
    for (const t of fr) await this.breached(t, 'FIRST_RESPONSE', t.sla.firstResponseDueAt, leads, admins);
    for (const t of res) await this.breached(t, 'RESOLUTION', t.sla.resolutionDueAt, leads, admins);

    const counts = { firstResponseBreaches: fr.length, resolutionBreaches: res.length, warnings: warned, ms: Date.now() - started };
    if (fr.length || res.length || warned) logger.info(counts, 'job.sla_scan');
    else logger.debug(counts, 'job.sla_scan');
    return counts;
  }

  private async warnings(now: Date) {
    const candidates = await this.tickets.findWarningCandidates();
    const due = candidates.filter((t) => {
      const s = normalizeSla(t.sla);
      // One warning per target: a warning given before the first response does not cover resolution.
      const alreadyWarned = !!s.warnedAt && (!s.firstRespondedAt || s.warnedAt >= s.firstRespondedAt);
      if (alreadyWarned) return false;
      const p = sla.progress(s, t.createdAt, now);
      return !!p.target && !p.breached && p.elapsedPct >= env.SLA_WARNING_PCT;
    });
    await this.tickets.flag(due.map((t) => t._id), { 'sla.warnedAt': now });
    for (const t of due) {
      const s = normalizeSla(t.sla);
      const kind: SlaKind = s.firstRespondedAt ? 'RESOLUTION' : 'FIRST_RESPONSE';
      const dueAt = kind === 'FIRST_RESPONSE' ? s.firstResponseDueAt : s.resolutionDueAt;
      const ref = this.ticketService.ref(t);
      this.gateway.slaEvent(ref, 'warning', { ticketId: ref.id, ticketNo: t.ticketNo, kind, dueAt: dueAt.toISOString() });
      const recipients = t.assigneeId ? [t.assigneeId] : [await this.leadOf(t, new Map())];
      this.notifications.notify(recipients, {
        type: 'SLA_WARNING',
        title: `${t.ticketNo}: ${KIND_LABEL[kind].toLowerCase()} SLA at ${env.SLA_WARNING_PCT}%`,
        body: t.subject,
        ticket: ref,
      });
      this.activity.record({ type: 'SLA_WARNING', ticketId: t._id, ticketNo: t.ticketNo, teamId: t.teamId, actor: 'system', detail: KIND_LABEL[kind] });
    }
    return due.length;
  }

  private async breached(t: TicketDoc, kind: SlaKind, dueAt: Date, leads: Map<string, string | null>, admins: string[]) {
    const ref = this.ticketService.ref(t);
    this.gateway.slaEvent(ref, 'breached', { ticketId: ref.id, ticketNo: t.ticketNo, kind, dueAt: new Date(dueAt).toISOString() });
    await this.ticketService.system(t._id, `${KIND_LABEL[kind]} SLA breached`);
    this.activity.record({ type: 'SLA_BREACHED', ticketId: t._id, ticketNo: t.ticketNo, teamId: t.teamId, actor: 'system', detail: `${KIND_LABEL[kind]} · ${t.priority}` });

    const lead = await this.leadOf(t, leads);
    this.notifications.notify([t.assigneeId ?? lead], {
      type: 'SLA_BREACHED',
      title: `${t.ticketNo}: ${KIND_LABEL[kind].toLowerCase()} SLA breached`,
      body: t.subject,
      ticket: ref,
    });
    // BR-07: URGENT breach → team lead + admins.
    if (t.priority === 'URGENT') {
      this.notifications.notify([lead, ...admins], {
        type: 'URGENT_ESCALATION',
        title: `URGENT ${t.ticketNo} breached its ${KIND_LABEL[kind].toLowerCase()} SLA`,
        body: t.subject,
        ticket: ref,
      });
      logger.warn({ ticketNo: t.ticketNo, kind }, 'sla.urgent_escalation');
    }
    logger.info({ ticketNo: t.ticketNo, kind, priority: t.priority }, 'sla.breached');
  }

  private async leadOf(t: TicketDoc, cache: Map<string, string | null>): Promise<string | null> {
    if (!t.teamId) return null;
    const key = String(t.teamId);
    if (!cache.has(key)) {
      const team = await this.teams.findById(key);
      cache.set(key, team?.leadId ? String(team.leadId) : null);
    }
    return cache.get(key) ?? null;
  }
}
