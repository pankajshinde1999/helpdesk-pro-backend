/** Pure ticket status rules (requirements §2.1). */
import { BusinessRuleError } from '#shared/errors/app-error.js';
import type { TicketStatus } from '#shared/types/roles.js';

const TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  NEW: ['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED'],
  OPEN: ['PENDING', 'ON_HOLD', 'RESOLVED'],
  PENDING: ['OPEN', 'ON_HOLD', 'RESOLVED'],
  ON_HOLD: ['OPEN', 'PENDING', 'RESOLVED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [], // terminal (BR-11)
};

export const canTransition = (from: TicketStatus, to: TicketStatus) => TRANSITIONS[from].includes(to);

export function assertTransition(from: TicketStatus, to: TicketStatus) {
  if (from === 'CLOSED') throw new BusinessRuleError('Closed tickets are read-only');
  if (from === to) throw new BusinessRuleError(`Ticket is already ${to}`);
  if (!canTransition(from, to)) throw new BusinessRuleError(`Cannot change status from ${from} to ${to}`);
}

export const isReadOnly = (s: TicketStatus) => s === 'CLOSED';
export const isActive = (s: TicketStatus) => s !== 'RESOLVED' && s !== 'CLOSED';

/** BR-04: a customer reply on PENDING or RESOLVED moves the ticket back to OPEN. */
export const statusAfterCustomerReply = (s: TicketStatus): TicketStatus => (s === 'PENDING' || s === 'RESOLVED' ? 'OPEN' : s);

/** NEW ──first agent reply──► OPEN */
export const statusAfterAgentReply = (s: TicketStatus): TicketStatus => (s === 'NEW' ? 'OPEN' : s);

/** NEW ──assign──► OPEN */
export const statusAfterAssign = (s: TicketStatus, assigned: boolean): TicketStatus => (assigned && s === 'NEW' ? 'OPEN' : s);
