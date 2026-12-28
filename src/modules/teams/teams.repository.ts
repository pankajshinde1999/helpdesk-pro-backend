import type { ClientSession, FilterQuery } from 'mongoose';
import { UserModel } from '#modules/users/user.model.js';
import { toObjectId } from '#shared/validation/common.js';
import type { Category } from '#shared/types/roles.js';
import { TeamModel, type TeamDoc } from './team.model.js';

export class TeamsRepository {
  list(includeInactive: boolean) {
    const filter: FilterQuery<TeamDoc> = includeInactive ? {} : { isActive: true };
    return TeamModel.find(filter).sort({ name: 1 }).lean();
  }

  findById(id: string) {
    return TeamModel.findById(id).lean();
  }

  findByIds(ids: string[]) {
    return TeamModel.find({ _id: { $in: ids.map(toObjectId) } }).lean();
  }

  findBySlug(slug: string) {
    return TeamModel.findOne({ slug }).lean();
  }

  findLedBy(userId: string) {
    return TeamModel.find({ leadId: toObjectId(userId), isActive: true }).select('_id name').lean();
  }

  /** Active teams (other than `excludeId`) that already route any of these categories. */
  findCategoryOwners(categories: Category[], excludeId?: string) {
    const filter: FilterQuery<TeamDoc> = { isActive: true, categories: { $in: categories } };
    if (excludeId) filter._id = { $ne: toObjectId(excludeId) };
    return TeamModel.find(filter).select('name categories').lean();
  }

  /** { teamId → number of active agents } for list views. */
  async memberCounts(teamIds: string[]): Promise<Map<string, number>> {
    const rows = await UserModel.aggregate<{ _id: unknown; count: number }>([
      { $match: { roles: 'AGENT', isActive: true, teamIds: { $in: teamIds.map(toObjectId) } } },
      { $unwind: '$teamIds' },
      { $group: { _id: '$teamIds', count: { $sum: 1 } } },
    ]);
    return new Map(rows.map((r) => [String(r._id), r.count]));
  }

  async create(data: Omit<TeamDoc, '_id' | 'createdAt' | 'updatedAt' | 'lastAssignedIndex' | 'isActive'>, session?: ClientSession) {
    const [doc] = await TeamModel.create([{ ...data, lastAssignedIndex: 0, isActive: true }], { session });
    return doc!.toObject();
  }

  update(id: string, $set: Partial<TeamDoc>, session?: ClientSession) {
    return TeamModel.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true, session }).lean();
  }

  /** Makes `memberIds` exactly the set of AGENT users whose `teamIds` contain this team. */
  async syncMembers(teamId: string, memberIds: string[], session?: ClientSession) {
    const team = toObjectId(teamId);
    const members = memberIds.map(toObjectId);
    await UserModel.updateMany(
      { teamIds: team, _id: { $nin: members } },
      { $pull: { teamIds: team } },
      { session },
    );
    if (members.length) {
      await UserModel.updateMany({ _id: { $in: members } }, { $addToSet: { teamIds: team } }, { session });
    }
  }
}
