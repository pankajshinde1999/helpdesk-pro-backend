import { Schema, model, type Types } from 'mongoose';
import { CATEGORIES, type Category } from '#shared/types/roles.js';

export const KB_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type KbStatus = (typeof KB_STATUSES)[number];

export interface KbDoc {
  _id: Types.ObjectId;
  title: string;
  slug: string;
  category: Category;
  tags: string[];
  body: string;
  status: KbStatus;
  authorId: Types.ObjectId;
  views: number;
  helpful: { yes: number; no: number };
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const kbSchema = new Schema<KbDoc>(
  {
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 200 },
    slug: { type: String, required: true, unique: true },
    category: { type: String, enum: CATEGORIES, required: true },
    tags: { type: [String], default: [] },
    body: { type: String, required: true, maxlength: 50000 },
    status: { type: String, enum: KB_STATUSES, default: 'DRAFT' },
    authorId: { type: Schema.Types.ObjectId, required: true },
    views: { type: Number, default: 0 },
    helpful: { type: new Schema({ yes: { type: Number, default: 0 }, no: { type: Number, default: 0 } }, { _id: false }), default: () => ({ yes: 0, no: 0 }) },
    publishedAt: { type: Date, default: null },
  },
  { collection: 'kb_articles', timestamps: true, versionKey: false },
);
kbSchema.index({ title: 'text', body: 'text', tags: 'text' }, { weights: { title: 10, tags: 5, body: 1 }, name: 'kb_text' });
kbSchema.index({ status: 1, category: 1 });

export const KbModel = model<KbDoc>('KbArticle', kbSchema);
