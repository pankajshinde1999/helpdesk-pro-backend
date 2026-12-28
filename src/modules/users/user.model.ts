import { Schema, model, type Types } from 'mongoose';
import { AVAILABILITY, ROLES, type Availability, type Role } from '#shared/types/roles.js';

export interface UserDoc {
  _id: Types.ObjectId;
  fullName: string;
  email: string;
  passwordHash: string;
  roles: Role[];
  teamIds: Types.ObjectId[];
  availability: Availability;
  maxOpenTickets?: number;
  organization?: string;
  phone?: string;
  isActive: boolean;
  lastLoginAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    roles: { type: [String], enum: ROLES, required: true },
    teamIds: { type: [Schema.Types.ObjectId], ref: 'Team', default: [] },
    availability: { type: String, enum: AVAILABILITY, default: 'OFFLINE' },
    maxOpenTickets: { type: Number, min: 1, max: 200 },
    organization: { type: String, trim: true, maxlength: 100 },
    phone: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { collection: 'users', timestamps: true, versionKey: false },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ teamIds: 1, availability: 1 }); // roles is also an array: MongoDB cannot index two arrays together

export const UserModel = model<UserDoc>('User', userSchema);
