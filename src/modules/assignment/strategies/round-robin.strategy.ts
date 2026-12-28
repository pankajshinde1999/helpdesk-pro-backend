import type { ClientSession } from 'mongoose';
import type { TeamDoc } from '#modules/teams/team.model.js';
import type { AssignmentRepository } from '../assignment.repository.js';
import type { AssignmentStrategy } from './assignment.strategy.js';

/** Cycles through eligible agents (sorted by id) using an atomic `$inc` on the team pointer. */
export class RoundRobinStrategy implements AssignmentStrategy {
  constructor(private readonly repo: AssignmentRepository) {}

  async pick(team: TeamDoc, session?: ClientSession) {
    const agents = await this.repo.eligibleAgents(team._id, 'id', session);
    if (!agents.length) return null;
    const index = await this.repo.nextRoundRobinIndex(team._id, session);
    return agents[(index - 1) % agents.length]!._id;
  }
}
