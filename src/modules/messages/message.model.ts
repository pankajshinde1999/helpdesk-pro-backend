import { Schema, model, type Types } from 'mongoose';
import { MESSAGE_TYPES, type MessageType } from '#shared/types/roles.js';

export interface StoredAttachment {
  storedName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MessageDoc {
  _id: Types.ObjectId;
  ticketId: Types.ObjectId;
  authorId: Types.ObjectId | null; // null for SYSTEM
  authorRole: 'ADMIN' | 'AGENT' | 'CUSTOMER' | 'SYSTEM';
  type: MessageType;
  body: string;
  attachments: StoredAttachment[];
  readBy: { userId: Types.ObjectId; at: Date }[];
  createdAt: Date;
}

const attachmentSchema = new Schema<StoredAttachment>(
  { storedName: { type: String, required: true }, originalName: String, mimeType: { type: String, required: true }, sizeBytes: { type: Number, required: true } },
  { _id: false },
);

const messageSchema = new Schema<MessageDoc>(
  {
    ticketId: { type: Schema.Types.ObjectId, ref: 'Ticket', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    authorRole: { type: String, enum: ['ADMIN', 'AGENT', 'CUSTOMER', 'SYSTEM'], required: true },
    type: { type: String, enum: MESSAGE_TYPES, required: true },
    body: { type: String, required: true, minlength: 1, maxlength: 20000 },
    attachments: { type: [attachmentSchema], default: [] },
    readBy: { type: [new Schema({ userId: Schema.Types.ObjectId, at: Date }, { _id: false })], default: [] },
  },
  { collection: 'ticket_messages', timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

messageSchema.index({ ticketId: 1, createdAt: 1 });
messageSchema.index({ authorId: 1, createdAt: -1 });
messageSchema.index({ 'attachments.storedName': 1 });

export const MessageModel = model<MessageDoc>('TicketMessage', messageSchema);
