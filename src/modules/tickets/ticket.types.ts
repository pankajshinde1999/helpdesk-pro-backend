import type { Category, Priority, TicketStatus } from '#shared/types/roles.js';
import type { SlaProgress } from '#modules/sla/sla.calculator.js';

export type TicketScope =
  | { kind: 'all' }
  | { kind: 'customer'; customerId: string }
  | { kind: 'agent'; userId: string; teamIds: string[] };

export interface TicketListCriteria {
  scope: TicketScope;
  meId: string;
  statuses?: TicketStatus[];
  priorities?: Priority[];
  category?: Category;
  teamId?: string;
  assignee?: 'me' | 'unassigned' | string;
  tag?: string;
  breached?: boolean;
  q?: string;
  from?: Date;
  to?: Date;
}

export interface SlaInfoDto {
  firstResponseDueAt: string;
  resolutionDueAt: string;
  firstRespondedAt: string | null;
  resolvedAt: string | null;
  firstResponseBreached: boolean;
  resolutionBreached: boolean;
  pausedAt: string | null;
}

export interface PersonRef {
  id: string;
  fullName: string;
}

export interface TicketSummaryDto {
  id: string;
  ticketNo: string;
  subject: string;
  status: TicketStatus;
  priority: Priority;
  category: Category;
  customer: PersonRef;
  assignee: PersonRef | null;
  teamId: string | null;
  team: { id: string; name: string } | null;
  tags: string[];
  sla: SlaInfoDto;
  lastMessageAt: string;
  lastMessagePreview: string;
  messageCount: number;
  unread: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TicketPermissions {
  canReply: boolean;
  canNote: boolean;
  canChangeStatus: boolean;
  canChangePriority: boolean;
  canEditTags: boolean;
  canAssignAny: boolean;
  canSelfAssign: boolean;
  canChangeTeam: boolean;
  canReopen: boolean;
  canRate: boolean;
}

export interface TicketDetailDto extends TicketSummaryDto {
  description: string;
  channel: string;
  customer: PersonRef & { email: string; organization: string | null };
  slaStatus: SlaProgress;
  satisfaction: { rating: number; comment: string | null; at: string } | null;
  closedAt: string | null;
  permissions: TicketPermissions;
}

export interface TicketCounts {
  mine: number;
  unassigned: number;
  team: number;
  breached: number;
  pending: number;
  all: number;
}
