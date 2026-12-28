/** Pure SLA rules: deadlines, pause/resume, status transitions, progress. */
import type { TicketStatus } from '#shared/types/roles.js';
import { addBusinessMinutes, type BusinessCalendar } from './business-time.js';

const MINUTE = 60_000;

export interface SlaPolicyLike {
  firstResponseMinutes: number;
  resolutionMinutes: number;
  businessHoursOnly: boolean;
}

export interface TicketSla {
  firstResponseDueAt: Date;
  resolutionDueAt: Date;
  firstRespondedAt: Date | null;
  resolvedAt: Date | null;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  pausedAt: Date | null;
  pausedMinutes: number;
  warnedAt: Date | null;
}

export interface SlaProgress {
  /** Which clock is currently running; null when resolved. */
  target: 'FIRST_RESPONSE' | 'RESOLUTION' | null;
  dueAt: string | null;
  elapsedPct: number;
  remainingMinutes: number | null;
  paused: boolean;
  breached: boolean;
}

/** BR-01: deadlines from `createdAt`, in business minutes when the policy says so. */
export function computeDeadlines(createdAt: Date, policy: SlaPolicyLike, cal: BusinessCalendar, pausedMinutes = 0) {
  const add = (m: number) =>
    policy.businessHoursOnly ? addBusinessMinutes(createdAt, m, cal) : new Date(createdAt.getTime() + m * MINUTE);
  return {
    firstResponseDueAt: add(policy.firstResponseMinutes),
    resolutionDueAt: new Date(add(policy.resolutionMinutes).getTime() + pausedMinutes * MINUTE),
  };
}

export function initialSla(createdAt: Date, policy: SlaPolicyLike, cal: BusinessCalendar): TicketSla {
  return {
    ...computeDeadlines(createdAt, policy, cal),
    firstRespondedAt: null,
    resolvedAt: null,
    firstResponseBreached: false,
    resolutionBreached: false,
    pausedAt: null,
    pausedMinutes: 0,
    warnedAt: null,
  };
}

/** BR-05: new policy → recompute both deadlines from createdAt; breached flags stay. */
export function recomputeForPriority(sla: TicketSla, createdAt: Date, policy: SlaPolicyLike, cal: BusinessCalendar): TicketSla {
  return { ...sla, ...computeDeadlines(createdAt, policy, cal, sla.pausedMinutes), warnedAt: null };
}

export function elapsedPct(createdAt: Date, dueAt: Date, now: Date) {
  const total = dueAt.getTime() - createdAt.getTime();
  return total <= 0 ? 100 : Math.max(0, Math.min(100, Math.round(((now.getTime() - createdAt.getTime()) / total) * 100)));
}

/** BR-03: pausing stops the resolution clock. */
export function pause(sla: TicketSla, now: Date): TicketSla {
  return sla.pausedAt ? sla : { ...sla, pausedAt: now };
}

/** BR-03: leaving PENDING adds the paused duration to the resolution deadline. */
export function resume(sla: TicketSla, now: Date): TicketSla {
  if (!sla.pausedAt) return sla;
  const minutes = Math.max(0, Math.ceil((now.getTime() - sla.pausedAt.getTime()) / MINUTE));
  return {
    ...sla,
    pausedAt: null,
    pausedMinutes: sla.pausedMinutes + minutes,
    resolutionDueAt: new Date(sla.resolutionDueAt.getTime() + minutes * MINUTE),
  };
}

/** SLA side-effects of a status change (pause, resume, resolve, reopen). */
export function applyTransition(sla: TicketSla, from: TicketStatus, to: TicketStatus, now: Date): TicketSla {
  let next = sla;
  if (from === 'PENDING' && to !== 'PENDING') next = resume(next, now);
  if (to === 'PENDING') next = pause(next, now);
  if (to === 'RESOLVED') next = { ...resume(next, now), resolvedAt: now };
  if (from === 'RESOLVED' && to === 'OPEN') next = { ...next, resolvedAt: null };
  return next;
}

/** BR-02: first public agent reply sets firstRespondedAt only once. */
export function markFirstResponse(sla: TicketSla, now: Date): TicketSla {
  return sla.firstRespondedAt ? sla : { ...sla, firstRespondedAt: now };
}

export function progress(sla: TicketSla, createdAt: Date, now = new Date()): SlaProgress {
  if (sla.resolvedAt) {
    return { target: null, dueAt: null, elapsedPct: 100, remainingMinutes: null, paused: false, breached: sla.resolutionBreached };
  }
  const waitingFirst = !sla.firstRespondedAt;
  const due = waitingFirst ? sla.firstResponseDueAt : sla.resolutionDueAt;
  const at = sla.pausedAt && !waitingFirst ? sla.pausedAt : now;
  return {
    target: waitingFirst ? 'FIRST_RESPONSE' : 'RESOLUTION',
    dueAt: due.toISOString(),
    elapsedPct: elapsedPct(createdAt, due, at),
    remainingMinutes: Math.round((due.getTime() - at.getTime()) / MINUTE),
    paused: !!sla.pausedAt,
    breached: waitingFirst ? sla.firstResponseBreached : sla.resolutionBreached,
  };
}
