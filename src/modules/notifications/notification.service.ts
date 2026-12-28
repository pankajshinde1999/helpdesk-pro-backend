import type { Types } from 'mongoose';
import { NotFoundError } from '#shared/errors/app-error.js';
import { buildMeta } from '#shared/http/pagination.js';
import { logger } from '#shared/logger/logger.js';
import { toObjectId } from '#shared/validation/common.js';
import type { NotificationDto, TicketRef } from '#realtime/events.js';
import type { RealtimeGateway } from '#realtime/realtime.gateway.js';
import type { NotificationDoc, NotificationType } from './notification.model.js';
import type { NotificationRepository } from './notification.repository.js';
import type { NotificationListQuery } from './notification.schema.js';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  body?: string;
  ticket?: Pick<TicketRef, 'id' | 'ticketNo'>;
}

const toDto = (n: NotificationDoc): NotificationDto => ({
  id: String(n._id),
  type: n.type,
  title: n.title,
  body: n.body,
  ticketNo: n.ticketNo,
  isRead: n.isRead,
  createdAt: new Date(n.createdAt).toISOString(),
});

/** In-app notifications: stored (30-day TTL) and pushed to `user:<id>`. */
export class NotificationService {
  constructor(
    private readonly repo: NotificationRepository,
    private readonly gateway: RealtimeGateway,
  ) {}

  /** Fire-and-forget: a failed notification never fails the business action. */
  notify(userIds: (string | Types.ObjectId | null | undefined)[], input: NotifyInput, exceptUserId?: string) {
    const ids = [...new Set(userIds.filter(Boolean).map(String))].filter((id) => id !== exceptUserId);
    if (!ids.length) return;
    this.repo
      .createMany(
        ids.map((id) => ({
          userId: toObjectId(id),
          type: input.type,
          title: input.title.slice(0, 200),
          body: (input.body ?? '').slice(0, 500),
          ticketId: input.ticket ? toObjectId(input.ticket.id) : null,
          ticketNo: input.ticket?.ticketNo ?? null,
        })),
      )
      .then((docs) => docs.forEach((d) => this.gateway.notify(String(d.userId), toDto(d))))
      .catch((err) => logger.warn({ err, type: input.type }, 'notification.failed'));
  }

  async list(userId: string, q: NotificationListQuery) {
    const { items, total, unread } = await this.repo.list(userId, q.unread, q.page, q.limit);
    return { data: items.map(toDto), meta: { ...buildMeta(q, total), unread } };
  }

  async markRead(userId: string, id: string) {
    const n = await this.repo.markRead(userId, id);
    if (!n) throw new NotFoundError('Notification');
    return toDto(n);
  }

  async markAllRead(userId: string) {
    return { updated: await this.repo.markAllRead(userId) };
  }
}
