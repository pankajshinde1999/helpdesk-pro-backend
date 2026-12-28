import { Schema, model, type Types } from 'mongoose';
import { ASSIGNMENT_STRATEGIES, CATEGORIES, type AssignmentStrategy, type Category } from '#shared/types/roles.js';

export interface TeamDoc {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  leadId: Types.ObjectId | null;
  categories: Category[];
  assignmentStrategy: AssignmentStrategy;
  lastAssignedIndex: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<TeamDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 500 },
    leadId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    categories: { type: [String], enum: CATEGORIES, default: [] },
    assignmentStrategy: { type: String, enum: ASSIGNMENT_STRATEGIES, default: 'ROUND_ROBIN' },
    lastAssignedIndex: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'teams', timestamps: true, versionKey: false },
);

teamSchema.index({ slug: 1 }, { unique: true });
teamSchema.index({ categories: 1 });

export const TeamModel = model<TeamDoc>('Team', teamSchema);
