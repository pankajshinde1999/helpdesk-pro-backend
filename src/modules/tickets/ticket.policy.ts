/** Visibility & permission rules (BR-09, authorization matrix §10). Pure — no DB access. */
import type { Types } from 'mongoose';
import type { TicketStatus } from '#shared/types/roles.js';
import type { TicketPermissions, TicketScope } from './ticket.types.js';

export type Viewer = Pick<Express.AuthUser, 'id' | 'roles' | 'teamIds' | 'fullName'>;

interface TicketLike {
  customerId: Types.ObjectId;
  teamId: Types.ObjectId | null;
  assigneeId: Types.ObjectId | null;
  status: TicketStatus;
  satisfaction?: { rating: number } | null;
}

export const isAdmin = (v: Viewer) => v.roles.includes('ADMIN');
export const isAgent = (v: Viewer) => v.roles.includes('AGENT');
export const isStaff = (v: Viewer) => isAdmin(v) || isAgent(v);
export const isCustomerOnly = (v: Viewer) => !isStaff(v);

export function scopeFor(v: Viewer): TicketScope {
  if (isAdmin(v)) return { kind: 'all' };
  if (isAgent(v)) return { kind: 'agent', userId: v.id, teamIds: v.teamIds };
  return { kind: 'customer', customerId: v.id };
}

/** Agents: tickets of their teams (or assigned to them); customers: their own; admins: all. */
export function canView(v: Viewer, t: TicketLike): boolean {
  if (isAdmin(v)) return true;
  if (isAgent(v)) return (!!t.teamId && v.teamIds.includes(String(t.teamId))) || String(t.assigneeId) === v.id;
  return String(t.customerId) === v.id;
}

export function permissions(v: Viewer, t: TicketLike, teamLeadId: string | null): TicketPermissions {
  const closed = t.status === 'CLOSED';
  const staff = isStaff(v) && canView(v, t);
  const owner = String(t.customerId) === v.id;
  const lead = !!teamLeadId && teamLeadId === v.id;
  const member = !!t.teamId && v.teamIds.includes(String(t.teamId));
  return {
    canReply: !closed && (staff || owner),
    canNote: !closed && staff,
    canChangeStatus: !closed && staff,
    canChangePriority: !closed && staff,
    canEditTags: !closed && staff,
    canAssignAny: !closed && (isAdmin(v) || (lead && isAgent(v))),
    canSelfAssign: !closed && isAgent(v) && member && !t.assigneeId,
    canChangeTeam: !closed && isAdmin(v),
    canReopen: owner && t.status === 'RESOLVED',
    canRate: owner && (t.status === 'RESOLVED' || t.status === 'CLOSED') && !t.satisfaction, // BR-10
  };
}
