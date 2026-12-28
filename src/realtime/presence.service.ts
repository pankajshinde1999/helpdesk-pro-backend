import { logger } from '#shared/logger/logger.js';
import type { Availability } from '#shared/types/roles.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { RealtimeGateway } from './realtime.gateway.js';
import type { SocketUser } from './events.js';

const GRACE_MS = 30_000;

/**
 * Connection-driven availability for staff (requirements §5.5):
 * first socket → ONLINE (unless manually AWAY), last socket gone → OFFLINE after a 30 s grace period.
 * In-memory: correct for one API instance (multi-instance presence is a documented stretch goal).
 */
export class PresenceService {
  private readonly sockets = new Map<string, Set<string>>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly teams = new Map<string, string[]>();

  constructor(
    private readonly users: UsersRepository,
    private readonly gateway: RealtimeGateway,
  ) {}

  async connected(user: SocketUser, socketId: string) {
    if (!user.isAgent) return;
    this.teams.set(user.id, user.teamIds);
    const pending = this.timers.get(user.id);
    if (pending) {
      clearTimeout(pending); // reconnect inside the grace window: nothing changed
      this.timers.delete(user.id);
    }
    const set = this.sockets.get(user.id) ?? new Set<string>();
    const first = set.size === 0;
    set.add(socketId);
    this.sockets.set(user.id, set);
    if (!first) return;

    const [doc] = await this.users.findManyByIds([user.id]);
    if (doc && doc.availability === 'OFFLINE') await this.write(user.id, 'ONLINE');
  }

  disconnected(user: SocketUser, socketId: string) {
    if (!user.isAgent) return;
    const set = this.sockets.get(user.id);
    if (!set) return;
    set.delete(socketId);
    if (set.size > 0) return;
    this.sockets.delete(user.id);
    const timer = setTimeout(() => {
      this.timers.delete(user.id);
      if (!this.sockets.has(user.id)) void this.write(user.id, 'OFFLINE');
    }, GRACE_MS);
    timer.unref();
    this.timers.set(user.id, timer);
  }

  /** Manual ONLINE/AWAY from the socket or the REST endpoint. */
  async setManual(userId: string, availability: 'ONLINE' | 'AWAY', teamIds?: string[]) {
    if (teamIds) this.teams.set(userId, teamIds);
    await this.write(userId, availability);
  }

  isConnected(userId: string) {
    return this.sockets.has(userId);
  }

  private async write(userId: string, availability: Availability) {
    try {
      await this.users.setAvailability(userId, availability);
      this.gateway.presenceChanged(userId, this.teams.get(userId) ?? [], availability);
      logger.debug({ userId, availability }, 'presence.changed');
    } catch (err) {
      logger.warn({ err, userId }, 'presence.write_failed');
    }
  }

  dispose() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
  }
}
