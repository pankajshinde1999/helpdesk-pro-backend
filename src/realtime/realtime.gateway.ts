import type { Server } from 'socket.io';
import { logger } from '#shared/logger/logger.js';
import type { Availability } from '#shared/types/roles.js';
import { rooms } from './rooms.js';
import type {
  ClientToServerEvents,
  NotificationDto,
  ServerToClientEvents,
  SlaEvent,
  SocketData,
  TicketChanges,
  TicketRef,
} from './events.js';

export type AppServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

/**
 * Port used by services to push events (Dependency Inversion: services never import socket.io).
 */
export interface RealtimeGateway {
  ticketCreated(ticket: TicketRef, summary: unknown): void;
  ticketUpdated(ticket: TicketRef, changes: TicketChanges, by: string): void;
  ticketAssigned(ticket: TicketRef, assigneeId: string, summary: unknown): void;
  messageCreated(ticket: TicketRef, message: { id: string; type: string }, payload: unknown): void;
  messageRead(ticket: TicketRef, e: { messageId: string; userId: string }): void;
  slaEvent(ticket: TicketRef, kind: 'warning' | 'breached', e: SlaEvent): void;
  notify(userId: string, n: NotificationDto): void;
  presenceChanged(userId: string, teamIds: string[], availability: Availability): void;
  activity(entry: { teamId: string | null }): void;
  connectedCount(): number;
}

/** Used when sockets are disabled (scripts, jobs-only processes). */
export class NoopGateway implements RealtimeGateway {
  ticketCreated(t: TicketRef) {
    logger.debug({ ticketNo: t.ticketNo }, 'rt.ticket_created');
  }
  ticketUpdated(t: TicketRef, changes: TicketChanges) {
    logger.debug({ ticketNo: t.ticketNo, changes }, 'rt.ticket_updated');
  }
  ticketAssigned(t: TicketRef, assigneeId: string) {
    logger.debug({ ticketNo: t.ticketNo, assigneeId }, 'rt.ticket_assigned');
  }
  messageCreated(t: TicketRef, m: { id: string; type: string }) {
    logger.debug({ ticketNo: t.ticketNo, messageId: m.id, type: m.type }, 'rt.message_created');
  }
  messageRead(t: TicketRef, e: { messageId: string; userId: string }) {
    logger.debug({ ticketNo: t.ticketNo, ...e }, 'rt.message_read');
  }
  slaEvent(t: TicketRef, kind: string) {
    logger.debug({ ticketNo: t.ticketNo, kind }, 'rt.sla_event');
  }
  notify(userId: string, n: NotificationDto) {
    logger.debug({ userId, type: n.type }, 'rt.notify');
  }
  presenceChanged(userId: string, _teamIds: string[], availability: Availability) {
    logger.debug({ userId, availability }, 'rt.presence');
  }
  activity() {
    /* no-op */
  }
  connectedCount() {
    return 0;
  }
}

const DASHBOARD_THROTTLE_MS = 5000;

/**
 * Socket.IO implementation. Created before the HTTP server exists and attached later,
 * so the composition root can wire services first; emits are dropped until `attach()`.
 */
export class SocketGateway implements RealtimeGateway {
  private io: AppServer | null = null;
  private dashboardTimer: NodeJS.Timeout | null = null;

  attach(io: AppServer) {
    this.io = io;
  }

  ticketCreated(t: TicketRef, summary: unknown) {
    this.staffRooms(t)?.emit('ticket:created', summary);
    this.dashboard();
  }

  ticketUpdated(t: TicketRef, changes: TicketChanges, by: string) {
    const e = { ticketId: t.id, ticketNo: t.ticketNo, changes, by };
    this.io?.to([...this.staffRoomNames(t), rooms.ticket(t.id), rooms.user(t.customerId)]).emit('ticket:updated', e);
    this.dashboard();
  }

  ticketAssigned(_t: TicketRef, assigneeId: string, summary: unknown) {
    this.io?.to(rooms.user(assigneeId)).emit('ticket:assigned', summary);
  }

  messageCreated(t: TicketRef, m: { id: string; type: string }, payload: unknown) {
    if (!this.io) return;
    if (m.type === 'INTERNAL_NOTE') {
      this.io.to(rooms.ticketAgents(t.id)).emit('message:new', payload); // BR-09: never to customers
      return;
    }
    // Staff-only read receipts are stripped from the public copy.
    const { readBy: _readBy, ...publicPayload } = payload as Record<string, unknown>;
    this.io.to(rooms.ticketAgents(t.id)).emit('message:new', payload);
    this.io.to(rooms.ticket(t.id)).except(rooms.ticketAgents(t.id)).emit('message:new', publicPayload);
    const e = { ticketId: t.id, ticketNo: t.ticketNo, changes: { lastMessageAt: new Date().toISOString() }, by: 'message' };
    this.io.to([...this.staffRoomNames(t), rooms.user(t.customerId)]).emit('ticket:updated', e);
  }

  messageRead(t: TicketRef, e: { messageId: string; userId: string }) {
    this.io?.to(rooms.ticket(t.id)).emit('message:read', { ticketId: t.id, ...e });
  }

  slaEvent(t: TicketRef, kind: 'warning' | 'breached', e: SlaEvent) {
    const event = kind === 'warning' ? 'sla:warning' : 'sla:breached';
    this.io?.to([...this.staffRoomNames(t), rooms.ticketAgents(t.id)]).emit(event, e);
    this.dashboard();
  }

  notify(userId: string, n: NotificationDto) {
    this.io?.to(rooms.user(userId)).emit('notification:new', n);
  }

  presenceChanged(userId: string, teamIds: string[], availability: Availability) {
    this.io?.to([...teamIds.map(rooms.team), rooms.admins, rooms.user(userId)]).emit('presence:changed', { userId, availability });
  }

  /** Live activity feed for admins and the team's lead dashboards. */
  activity(entry: { teamId: string | null }) {
    this.io?.to([rooms.admins, ...(entry.teamId ? [rooms.team(entry.teamId)] : [])]).emit('activity:new', entry);
  }

  connectedCount() {
    return this.io?.engine.clientsCount ?? 0;
  }

  /** Admin dashboards re-fetch at most once per 5 s (Phase 4 consumes it). */
  private dashboard() {
    if (!this.io || this.dashboardTimer) return;
    this.dashboardTimer = setTimeout(() => {
      this.dashboardTimer = null;
      this.io?.to(rooms.admins).emit('dashboard:refresh');
    }, DASHBOARD_THROTTLE_MS);
    this.dashboardTimer.unref();
  }

  private staffRoomNames(t: TicketRef): string[] {
    return [...(t.teamId ? [rooms.team(t.teamId)] : []), rooms.admins];
  }

  private staffRooms(t: TicketRef) {
    return this.io?.to(this.staffRoomNames(t));
  }
}
