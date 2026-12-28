import type { ClientSession } from 'mongoose';
import type { TeamDoc } from '#modules/teams/team.model.js';
import type { AssignmentRepository } from '../assignment.repository.js';
import type { AssignmentStrategy } from './assignment.strategy.js';

/** Picks the eligible agent with the fewest open tickets (ties → lowest id). */
export class LeastLoadedStrategy implements AssignmentStrategy {
  constructor(private readonly repo: AssignmentRepository) {}

  async pick(team: TeamDoc, session?: ClientSession) {
    const [agent] = await this.repo.eligibleAgents(team._id, 'load', session);
    return agent?._id ?? null;
  }
}
