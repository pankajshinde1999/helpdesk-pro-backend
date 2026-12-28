import { Schema, model, type Types } from 'mongoose';

export const NOTIFICATION_TYPES = [
  'TICKET_ASSIGNED',
  'CUSTOMER_REPLY',
  'AGENT_REPLY',
  'SLA_WARNING',
  'SLA_BREACHED',
  'URGENT_ESCALATION',
  'TICKET_CLOSED',
  'CSAT_RECEIVED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDoc {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  ticketId: Types.ObjectId | null;
  ticketNo: string | null;
  isRead: boolean;
  createdAt: Date;
}

/** Auto-deleted after 30 days by the TTL index (DB guide). */
const notificationSchema = new Schema<NotificationDoc>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 500 },
    ticketId: { type: Schema.Types.ObjectId, default: null },
    ticketNo: { type: String, default: null },
    isRead: { type: Boolean, default: false },
  },
  { collection: 'notifications', timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export const NotificationModel = model<NotificationDoc>('Notification', notificationSchema);
