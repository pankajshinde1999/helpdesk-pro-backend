/** Shared real-time payload types and the typed Socket.IO event maps (docs/socket-events.md). */
import type { Availability, Priority, Role, TicketStatus } from '#shared/types/roles.js';

export interface TicketRef {
  id: string;
  ticketNo: string;
  teamId: string | null;
  customerId: string;
}

export interface TicketChanges {
  status?: TicketStatus;
  priority?: Priority;
  assigneeId?: string | null;
  teamId?: string | null;
  tags?: string[];
  /** A new public message arrived (list rows re-sort / show unread). */
  lastMessageAt?: string;
}

export type SlaKind = 'FIRST_RESPONSE' | 'RESOLUTION';
export interface SlaEvent {
  ticketId: string;
  ticketNo: string;
  kind: SlaKind;
  dueAt: string;
}

export interface NotificationDto {
  id: string;
  type: string;
  title: string;
  body: string;
  ticketNo: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface TicketUpdatedEvent {
  ticketId: string;
  ticketNo: string;
  changes: TicketChanges;
  by: string;
}

export interface ServerToClientEvents {
  'ticket:created': (t: unknown) => void;
  'ticket:updated': (e: TicketUpdatedEvent) => void;
  'ticket:assigned': (t: unknown) => void;
  'message:new': (m: unknown) => void;
  'message:read': (e: { ticketId: string; messageId: string; userId: string }) => void;
  typing: (e: { ticketId: string; userId: string; name: string; isTyping: boolean; isAgent: boolean }) => void;
  'presence:changed': (e: { userId: string; availability: Availability }) => void;
  'sla:warning': (e: SlaEvent) => void;
  'sla:breached': (e: SlaEvent) => void;
  'notification:new': (n: NotificationDto) => void;
  'dashboard:refresh': () => void;
  'activity:new': (a: unknown) => void;
}

export interface ClientToServerEvents {
  'ticket:join': (ticketId: string, ack: (r: { ok: boolean; error?: string }) => void) => void;
  'ticket:leave': (ticketId: string) => void;
  typing: (e: { ticketId: string; isTyping: boolean }) => void;
  'presence:set': (s: 'ONLINE' | 'AWAY') => void;
}

export interface SocketUser {
  id: string;
  fullName: string;
  roles: Role[];
  teamIds: string[];
  isAgent: boolean;
}

export interface SocketData {
  user: SocketUser;
  typingHits: number;
  typingWindow: number;
}
