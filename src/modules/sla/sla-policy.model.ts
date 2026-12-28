import { Schema, model, type Types } from 'mongoose';
import { PRIORITIES, type Priority } from '#shared/types/roles.js';

export interface SlaPolicyDoc {
  _id: Types.ObjectId;
  priority: Priority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  businessHoursOnly: boolean;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

const slaPolicySchema = new Schema<SlaPolicyDoc>(
  {
    priority: { type: String, enum: PRIORITIES, required: true },
    firstResponseMinutes: { type: Number, required: true, min: 5 },
    resolutionMinutes: { type: Number, required: true, min: 15 },
    businessHoursOnly: { type: Boolean, required: true, default: false },
    isActive: { type: Boolean, required: true, default: true },
  },
  { collection: 'sla_policies', timestamps: true, versionKey: false },
);

slaPolicySchema.index({ priority: 1 }, { unique: true });

export const SlaPolicyModel = model<SlaPolicyDoc>('SlaPolicy', slaPolicySchema);
