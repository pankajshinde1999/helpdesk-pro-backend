import type { FilterQuery } from 'mongoose';
import { escapeRegex } from '#shared/http/pagination.js';
import { toObjectId } from '#shared/validation/common.js';
import { CannedModel, type CannedDoc } from './canned.model.js';

export class CannedRepository {
  /** `teamIds === null` → no scope restriction (admin). Global responses are always included. */
  list(teamIds: string[] | null, q?: string, teamId?: string) {
    const and: FilterQuery<CannedDoc>[] = [];
    if (teamIds) and.push({ $or: [{ teamId: null }, { teamId: { $in: teamIds.map(toObjectId) } }] });
    if (teamId) and.push({ $or: [{ teamId: null }, { teamId: toObjectId(teamId) }] });
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      and.push({ $or: [{ title: rx }, { body: rx }] });
    }
    return CannedModel.find(and.length ? { $and: and } : {})
      .sort({ usageCount: -1, title: 1 })
      .limit(200)
      .lean();
  }

  findById(id: string) {
    return CannedModel.findById(id).lean();
  }

  async create(data: Pick<CannedDoc, 'title' | 'body' | 'teamId' | 'createdBy'>) {
    return (await CannedModel.create({ ...data, usageCount: 0 })).toObject();
  }

  update(id: string, set: Partial<CannedDoc>) {
    return CannedModel.findByIdAndUpdate(id, { $set: set }, { new: true, runValidators: true }).lean();
  }

  async delete(id: string) {
    await CannedModel.deleteOne({ _id: toObjectId(id) });
  }

  async incrementUsage(id: string) {
    await CannedModel.updateOne({ _id: toObjectId(id) }, { $inc: { usageCount: 1 } });
  }
}
