import { Schema, model, type Types } from 'mongoose';

export type ActivityType =
  | 'TICKET_CREATED'
  | 'TICKET_ASSIGNED'
  | 'STATUS_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'TICKET_REOPENED'
  | 'SLA_WARNING'
  | 'SLA_BREACHED'
  | 'CSAT_RECEIVED';

export interface ActivityDoc {
  _id: Types.ObjectId;
  type: ActivityType;
  ticketId?: Types.ObjectId;
  ticketNo?: string;
  teamId?: Types.ObjectId | null;
  actor: string;
  detail?: string;
  at: Date;
}

/** CAPPED collection (5 MB / 5000 docs): fixed size, insertion order, auto-discard (DB guide Step 4). */
const activitySchema = new Schema<ActivityDoc>(
  {
    type: { type: String, required: true },
    ticketId: Schema.Types.ObjectId,
    ticketNo: String,
    teamId: { type: Schema.Types.ObjectId, default: null },
    actor: { type: String, required: true },
    detail: String,
    at: { type: Date, default: () => new Date() },
  },
  { collection: 'activity_feed', capped: { size: 5 * 1024 * 1024, max: 5000 }, versionKey: false },
);

export const ActivityModel = model<ActivityDoc>('Activity', activitySchema);
