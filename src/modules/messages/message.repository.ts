import type { ClientSession, FilterQuery } from 'mongoose';
import { toObjectId } from '#shared/validation/common.js';
import { MessageModel, type MessageDoc } from './message.model.js';

type NewMessage = Omit<MessageDoc, '_id' | 'createdAt' | 'readBy'>;

export class MessageRepository {
  async create(data: NewMessage, session?: ClientSession) {
    const [doc] = await MessageModel.create([{ ...data, readBy: [] }], { session });
    return doc!.toObject();
  }

  /** Cursor pagination: newest `limit` messages older than `before`, returned oldest → newest. */
  async listForTicket(ticketId: MessageDoc['ticketId'], opts: { before?: Date; limit: number; includeInternal: boolean }) {
    const filter: FilterQuery<MessageDoc> = { ticketId };
    if (!opts.includeInternal) filter.type = { $ne: 'INTERNAL_NOTE' };
    if (opts.before) filter.createdAt = { $lt: opts.before };
    const rows = await MessageModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(opts.limit).lean();
    return rows.reverse();
  }

  findById(id: string) {
    return MessageModel.findById(id).lean();
  }

  findByStoredName(storedName: string) {
    return MessageModel.findOne({ 'attachments.storedName': storedName }).lean();
  }

  /** Read receipts: every message up to `upTo` not written by the reader. */
  async markReadUpTo(ticketId: MessageDoc['ticketId'], upTo: Date, userId: string, at: Date) {
    const uid = toObjectId(userId);
    await MessageModel.updateMany(
      { ticketId, createdAt: { $lte: upTo }, authorId: { $ne: uid }, 'readBy.userId': { $ne: uid } },
      { $push: { readBy: { userId: uid, at } } },
    );
  }
}
