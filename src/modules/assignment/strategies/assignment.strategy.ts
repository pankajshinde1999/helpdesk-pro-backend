import type { ClientSession, Types } from 'mongoose';
import type { TeamDoc } from '#modules/teams/team.model.js';

export interface AssignmentStrategy {
  /** Returns the chosen agent id, or null when nobody is eligible. */
  pick(team: TeamDoc, session?: ClientSession): Promise<Types.ObjectId | null>;
}
