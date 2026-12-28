import type { ClientSession, PipelineStage, Types } from 'mongoose';
import { UserModel } from '#modules/users/user.model.js';
import { TeamModel } from '#modules/teams/team.model.js';
import { ACTIVE_STATUSES } from '#shared/types/roles.js';

export interface EligibleAgent {
  _id: Types.ObjectId;
  fullName: string;
  openCount: number;
}

/**
 * BR-08: ONLINE, active AGENTs of the team whose open-ticket count is below `maxOpenTickets`
 * (aggregation 8.5 in the DB guide). Sorted by `sortBy`.
 */
function eligiblePipeline(teamId: Types.ObjectId, sortBy: 'id' | 'load'): PipelineStage[] {
  return [
    { $match: { roles: 'AGENT', teamIds: teamId, availability: 'ONLINE', isActive: true } },
    {
      $lookup: {
        from: 'tickets',
        localField: '_id',
        foreignField: 'assigneeId',
        as: 'open',
        pipeline: [{ $match: { status: { $in: ACTIVE_STATUSES } } }, { $project: { _id: 1 } }],
      },
    },
    { $project: { fullName: 1, openCount: { $size: '$open' }, maxOpenTickets: { $ifNull: ['$maxOpenTickets', 20] } } },
    { $match: { $expr: { $lt: ['$openCount', '$maxOpenTickets'] } } },
    { $sort: sortBy === 'load' ? { openCount: 1, _id: 1 } : { _id: 1 } },
  ];
}

export class AssignmentRepository {
  findRoutingTeam(category: string) {
    return TeamModel.findOne({ categories: category, isActive: true }).lean();
  }

  eligibleAgents(teamId: Types.ObjectId, sortBy: 'id' | 'load', session?: ClientSession) {
    return UserModel.aggregate<EligibleAgent>(eligiblePipeline(teamId, sortBy)).session(session ?? null);
  }

  /** Atomic round-robin pointer. */
  async nextRoundRobinIndex(teamId: Types.ObjectId, session?: ClientSession): Promise<number> {
    const t = await TeamModel.findOneAndUpdate({ _id: teamId }, { $inc: { lastAssignedIndex: 1 } }, { new: true, session }).lean();
    return t?.lastAssignedIndex ?? 1;
  }
}
