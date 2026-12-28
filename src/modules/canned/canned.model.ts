import { Schema, model, type Types } from 'mongoose';

export interface CannedDoc {
  _id: Types.ObjectId;
  title: string;
  body: string;
  /** null = global (admin-managed), otherwise team-scoped. */
  teamId: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  usageCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const cannedSchema = new Schema<CannedDoc>(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    body: { type: String, required: true, maxlength: 5000 },
    teamId: { type: Schema.Types.ObjectId, default: null },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    usageCount: { type: Number, default: 0 },
  },
  { collection: 'canned_responses', timestamps: true, versionKey: false },
);
cannedSchema.index({ teamId: 1, title: 1 });

export const CannedModel = model<CannedDoc>('CannedResponse', cannedSchema);
