import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { z } from 'zod';
import { env } from '#config/env.js';
import { logger } from '#shared/logger/logger.js';
import { objectId } from '#shared/validation/common.js';
import type { TicketRepository } from '#modules/tickets/ticket.repository.js';
import { canView } from '#modules/tickets/ticket.policy.js';
import { rooms } from './rooms.js';
import { socketAuth } from './socket.auth.js';
import type { AppServer, SocketGateway } from './realtime.gateway.js';
import type { PresenceService } from './presence.service.js';

export interface SocketDeps {
  gateway: SocketGateway;
  presence: PresenceService;
  tickets: Pick<TicketRepository, 'findById'>;
}

const typingSchema = z.object({ ticketId: objectId, isTyping: z.boolean() });
const presenceSchema = z.enum(['ONLINE', 'AWAY']);
const TYPING_WINDOW_MS = 5000;
const TYPING_MAX_PER_WINDOW = 10;

/**
 * Socket.IO on the same HTTP server. Sockets only push events and carry ephemeral signals
 * (typing, presence); every mutation goes through REST (requirements §5).
 */
export function createSocketServer(http: HttpServer, deps: SocketDeps): AppServer {
  const io: AppServer = new Server(http, {
    path: env.SOCKET_PATH,
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    serveClient: false,
    pingInterval: 25_000,
    pingTimeout: 20_000,
  });

  io.use(socketAuth);

  io.on('connection', async (socket) => {
    const user = socket.data.user;
    logger.debug({ userId: user.id, socketId: socket.id }, 'socket.connected');
    await socket.join([
      rooms.user(user.id),
      ...(user.isAgent ? user.teamIds.map(rooms.team) : []),
      ...(user.roles.includes('ADMIN') ? [rooms.admins] : []),
    ]);
    void deps.presence.connected(user, socket.id);

    socket.on('ticket:join', async (ticketId, ack) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      if (!objectId.safeParse(ticketId).success) return reply({ ok: false, error: 'INVALID' });
      try {
        const t = await deps.tickets.findById(ticketId);
        if (!t || !canView(user, t)) return reply({ ok: false, error: 'NOT_FOUND' }); // BR-09 on sockets too
        await socket.join(user.isAgent ? [rooms.ticket(ticketId), rooms.ticketAgents(ticketId)] : [rooms.ticket(ticketId)]);
        reply({ ok: true });
      } catch (err) {
        logger.warn({ err, ticketId }, 'socket.join_failed');
        reply({ ok: false, error: 'ERROR' });
      }
    });

    socket.on('ticket:leave', (ticketId) => {
      if (typeof ticketId !== 'string') return;
      void socket.leave(rooms.ticket(ticketId));
      void socket.leave(rooms.ticketAgents(ticketId));
    });

    socket.on('typing', (payload) => {
      const parsed = typingSchema.safeParse(payload);
      if (!parsed.success) return logger.debug({ userId: user.id }, 'socket.typing_invalid');
      // Flood guard: simple per-socket counter per window.
      const now = Date.now();
      if (now - socket.data.typingWindow > TYPING_WINDOW_MS) {
        socket.data.typingWindow = now;
        socket.data.typingHits = 0;
      }
      if (++socket.data.typingHits > TYPING_MAX_PER_WINDOW) return;
      const { ticketId, isTyping } = parsed.data;
      if (!socket.rooms.has(rooms.ticket(ticketId))) return;
      socket.to(rooms.ticket(ticketId)).emit('typing', { ticketId, userId: user.id, name: user.fullName, isTyping, isAgent: user.isAgent });
    });

    socket.on('presence:set', (status) => {
      const parsed = presenceSchema.safeParse(status);
      if (!parsed.success || !user.isAgent) return;
      void deps.presence.setManual(user.id, parsed.data, user.teamIds);
    });

    socket.on('disconnect', (reason) => {
      logger.debug({ userId: user.id, reason }, 'socket.disconnected');
      deps.presence.disconnected(user, socket.id);
    });
  });

  deps.gateway.attach(io);
  logger.info({ path: env.SOCKET_PATH }, 'Socket.IO ready');
  return io;
}
