import type { FilterQuery } from 'mongoose';
import { toObjectId } from '#shared/validation/common.js';
import { KbModel, type KbDoc } from './kb.model.js';

export interface KbListFilter {
  statuses?: KbDoc['status'][];
  category?: KbDoc['category'];
  q?: string;
}

const SUMMARY = 'title slug category tags status views helpful publishedAt updatedAt createdAt authorId body';

export class KbRepository {
  async list(f: KbListFilter, page: number, limit: number) {
    const filter: FilterQuery<KbDoc> = {};
    if (f.statuses?.length) filter.status = { $in: f.statuses };
    if (f.category) filter.category = f.category;
    if (f.q) filter.$text = { $search: f.q };
    const query = KbModel.find(filter, f.q ? { score: { $meta: 'textScore' } } : undefined)
      .select(SUMMARY)
      .sort(f.q ? { score: { $meta: 'textScore' } } : { publishedAt: -1, updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();
    const [items, total] = await Promise.all([query, KbModel.countDocuments(filter)]);
    return { items, total };
  }

  /** Top published matches for a free-text subject (text index, relevance order). */
  suggest(text: string, limit = 3) {
    return KbModel.find({ status: 'PUBLISHED', $text: { $search: text } }, { score: { $meta: 'textScore' }, title: 1, slug: 1, category: 1 })
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .lean();
  }

  findBySlug(slug: string) {
    return KbModel.findOne({ slug }).lean();
  }

  findById(id: string) {
    return KbModel.findById(id).lean();
  }

  /** Atomically counts a view and returns the published article. */
  viewPublished(slug: string) {
    return KbModel.findOneAndUpdate({ slug, status: 'PUBLISHED' }, { $inc: { views: 1 } }, { new: true }).lean();
  }

  vote(slug: string, helpful: boolean) {
    return KbModel.findOneAndUpdate(
      { slug, status: 'PUBLISHED' },
      { $inc: { [helpful ? 'helpful.yes' : 'helpful.no']: 1 } },
      { new: true },
    ).lean();
  }

  async create(data: Omit<KbDoc, '_id' | 'createdAt' | 'updatedAt' | 'views' | 'helpful'>) {
    return (await KbModel.create({ ...data, views: 0, helpful: { yes: 0, no: 0 } })).toObject();
  }

  update(id: string, set: Partial<KbDoc>) {
    return KbModel.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
  }

  async delete(id: string) {
    await KbModel.deleteOne({ _id: toObjectId(id) });
  }

  slugExists(slug: string, exceptId?: string) {
    return KbModel.exists({ slug, ...(exceptId && { _id: { $ne: toObjectId(exceptId) } }) });
  }
}
