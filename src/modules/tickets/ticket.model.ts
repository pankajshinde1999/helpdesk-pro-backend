import { Schema, model, type Types } from 'mongoose';
import { CATEGORIES, PRIORITIES, TICKET_STATUSES, type Category, type Priority, type TicketStatus } from '#shared/types/roles.js';
import type { TicketSla } from '#modules/sla/sla.calculator.js';

export interface TicketRead {
  userId: Types.ObjectId;
  at: Date;
}

export interface TicketDoc {
  _id: Types.ObjectId;
  ticketNo: string;
  subject: string;
  description: string;
  customerId: Types.ObjectId;
  category: Category;
  priority: Priority;
  status: TicketStatus;
  channel: 'WEB' | 'EMAIL' | 'CHAT';
  teamId: Types.ObjectId | null;
  assigneeId: Types.ObjectId | null;
  tags: string[];
  sla: TicketSla;
  satisfaction: { rating: number; comment?: string; at: Date } | null;
  lastMessageAt: Date;
  lastMessagePreview: string;
  lastMessageBy: 'CUSTOMER' | 'AGENT' | 'SYSTEM';
  messageCount: number;
  reads: TicketRead[];
  createdBy: Types.ObjectId;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const slaSchema = new Schema<TicketSla>(
  {
    firstResponseDueAt: { type: Date, required: true },
    resolutionDueAt: { type: Date, required: true },
    firstRespondedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    firstResponseBreached: { type: Boolean, default: false },
    resolutionBreached: { type: Boolean, default: false },
    pausedAt: { type: Date, default: null },
    pausedMinutes: { type: Number, default: 0 },
    warnedAt: { type: Date, default: null },
  },
  { _id: false },
);

const ticketSchema = new Schema<TicketDoc>(
  {
    ticketNo: { type: String, required: true },
    subject: { type: String, required: true, trim: true, minlength: 5, maxlength: 200 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 10000 },
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    category: { type: String, enum: CATEGORIES, required: true },
    priority: { type: String, enum: PRIORITIES, required: true },
    status: { type: String, enum: TICKET_STATUSES, required: true, default: 'NEW' },
    channel: { type: String, enum: ['WEB', 'EMAIL', 'CHAT'], default: 'WEB' },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', default: null },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    tags: { type: [String], default: [] },
    sla: { type: slaSchema, required: true },
    satisfaction: { type: new Schema({ rating: Number, comment: String, at: Date }, { _id: false }), default: null },
    lastMessageAt: { type: Date, required: true },
    lastMessagePreview: { type: String, default: '' },
    lastMessageBy: { type: String, enum: ['CUSTOMER', 'AGENT', 'SYSTEM'], default: 'CUSTOMER' },
    messageCount: { type: Number, default: 0 },
    reads: { type: [new Schema<TicketRead>({ userId: Schema.Types.ObjectId, at: Date }, { _id: false })], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    closedAt: { type: Date, default: null },
  },
  { collection: 'tickets', timestamps: true, versionKey: false },
);

// Mirrors db/03-indexes.js so a fresh dev database gets them too (autoIndex is off in production).
ticketSchema.index({ ticketNo: 1 }, { unique: true });
ticketSchema.index({ assigneeId: 1, status: 1, lastMessageAt: -1 });
ticketSchema.index({ teamId: 1, status: 1, priority: 1, createdAt: 1 });
ticketSchema.index({ customerId: 1, createdAt: -1 });
ticketSchema.index({ status: 1, updatedAt: -1 });
ticketSchema.index({ tags: 1 });
ticketSchema.index(
  { subject: 'text', description: 'text', tags: 'text' },
  { name: 'ticket_text', weights: { subject: 5, tags: 3, description: 1 } },
);

export const TicketModel = model<TicketDoc>('Ticket', ticketSchema);
