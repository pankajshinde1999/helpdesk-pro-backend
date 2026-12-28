import { toObjectId } from '#shared/validation/common.js';
import { NotificationModel, type NotificationDoc } from './notification.model.js';

type NewNotification = Omit<NotificationDoc, '_id' | 'createdAt' | 'isRead'>;

export class NotificationRepository {
  async createMany(rows: NewNotification[]) {
    if (!rows.length) return [];
    const docs = await NotificationModel.insertMany(rows.map((r) => ({ ...r, isRead: false })));
    return docs.map((d) => d.toObject() as NotificationDoc);
  }

  async list(userId: string, unreadOnly: boolean, page: number, limit: number) {
    const filter = { userId: toObjectId(userId), ...(unreadOnly && { isRead: false }) };
    const [items, total, unread] = await Promise.all([
      NotificationModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      NotificationModel.countDocuments(filter),
      NotificationModel.countDocuments({ userId: toObjectId(userId), isRead: false }),
    ]);
    return { items, total, unread };
  }

  markRead(userId: string, id: string) {
    return NotificationModel.findOneAndUpdate({ _id: toObjectId(id), userId: toObjectId(userId) }, { $set: { isRead: true } }, { new: true }).lean();
  }

  async markAllRead(userId: string) {
    const r = await NotificationModel.updateMany({ userId: toObjectId(userId), isRead: false }, { $set: { isRead: true } });
    return r.modifiedCount;
  }
}
