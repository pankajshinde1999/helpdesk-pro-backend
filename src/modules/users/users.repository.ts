import type { FilterQuery } from 'mongoose';
import { escapeRegex, parseSort } from '#shared/http/pagination.js';
import { toObjectId } from '#shared/validation/common.js';
import type { Availability, Role } from '#shared/types/roles.js';
import { UserModel, type UserDoc } from './user.model.js';
import type { AgentListQuery } from './users.schema.js';

const SORTABLE = { fullName: 'fullName', email: 'email', createdAt: 'createdAt', availability: 'availability' };

export class UsersRepository {
  async listStaff(q: AgentListQuery) {
    const filter: FilterQuery<UserDoc> = { roles: { $in: ['AGENT', 'ADMIN'] } };
    if (q.teamId) filter.teamIds = toObjectId(q.teamId);
    if (q.availability) filter.availability = q.availability;
    if (q.isActive !== undefined) filter.isActive = q.isActive;
    if (q.search) {
      const rx = new RegExp(escapeRegex(q.search), 'i');
      filter.$or = [{ fullName: rx }, { email: rx }];
    }
    const sort = q.sort ? parseSort(q.sort, SORTABLE, 'fullName') : { fullName: 1 as const };
    const [items, total] = await Promise.all([
      UserModel.find(filter)
        .sort(sort)
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .lean(),
      UserModel.countDocuments(filter),
    ]);
    return { items, total };
  }

  findById(id: string) {
    return UserModel.findById(id).lean();
  }

  findByEmail(email: string) {
    return UserModel.findOne({ email }).lean();
  }

  /** Active AGENT users among the given ids (used to validate team membership & leads). */
  findActiveAgents(ids: string[]) {
    return UserModel.find({ _id: { $in: ids.map(toObjectId) }, roles: 'AGENT', isActive: true })
      .select('_id fullName')
      .lean();
  }

  findMembersOfTeam(teamId: string) {
    return UserModel.find({ teamIds: toObjectId(teamId), roles: 'AGENT' }).sort({ fullName: 1 }).lean();
  }

  async create(data: {
    fullName: string;
    email: string;
    passwordHash: string;
    roles: Role[];
    teamIds: string[];
    maxOpenTickets: number;
  }) {
    const doc = await UserModel.create({
      ...data,
      teamIds: data.teamIds.map(toObjectId),
      availability: 'OFFLINE',
      isActive: true,
    });
    return doc.toObject();
  }

  update(
    id: string,
    patch: Partial<{ fullName: string; roles: Role[]; teamIds: string[]; maxOpenTickets: number; isActive: boolean; availability: Availability }>,
  ) {
    const { teamIds, ...rest } = patch;
    const $set: Record<string, unknown> = { ...rest };
    if (teamIds) $set['teamIds'] = teamIds.map(toObjectId);
    return UserModel.findByIdAndUpdate(id, { $set }, { new: true, runValidators: true }).lean();
  }

  /** Names/emails for DTO hydration (tickets, messages). */
  findManyByIds(ids: string[]) {
    const unique = [...new Set(ids)];
    if (!unique.length) return Promise.resolve([]);
    return UserModel.find({ _id: { $in: unique.map(toObjectId) } })
      .select('fullName email organization roles isActive availability teamIds')
      .lean();
  }

  async findActiveAdminIds(): Promise<string[]> {
    const rows = await UserModel.find({ roles: 'ADMIN', isActive: true }).select('_id').lean();
    return rows.map((r) => String(r._id));
  }

  findActiveCustomer(id: string) {
    return UserModel.findOne({ _id: toObjectId(id), roles: 'CUSTOMER', isActive: true }).lean();
  }

  searchCustomers(search: string | undefined, limit: number) {
    const filter: FilterQuery<UserDoc> = { roles: 'CUSTOMER', isActive: true };
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: rx }, { email: rx }, { organization: rx }];
    }
    return UserModel.find(filter).select('fullName email organization').sort({ fullName: 1 }).limit(limit).lean();
  }

  async setPassword(id: string, passwordHash: string) {
    await UserModel.updateOne({ _id: toObjectId(id) }, { $set: { passwordHash } });
  }

  async setAvailability(id: string, availability: Availability) {
    await UserModel.updateOne({ _id: toObjectId(id) }, { $set: { availability } });
  }
}
