import type { ClientSession, Types } from 'mongoose';
import type { AssignmentStrategy as StrategyName, Category } from '#shared/types/roles.js';
import type { TeamDoc } from '#modules/teams/team.model.js';
import type { AssignmentRepository } from './assignment.repository.js';
import type { AssignmentStrategy } from './strategies/assignment.strategy.js';
import { RoundRobinStrategy } from './strategies/round-robin.strategy.js';
import { LeastLoadedStrategy } from './strategies/least-loaded.strategy.js';

export interface Routing {
  team: TeamDoc | null;
  assigneeId: Types.ObjectId | null;
}

/**
 * Routes a category to its team and auto-assigns with the team's strategy.
 * Open/Closed: a new strategy (e.g. skills-based) is one more class in the map.
 */
export class AssignmentService {
  private readonly strategies: Partial<Record<StrategyName, AssignmentStrategy>>;

  constructor(private readonly repo: AssignmentRepository) {
    this.strategies = { ROUND_ROBIN: new RoundRobinStrategy(repo), LEAST_LOADED: new LeastLoadedStrategy(repo) };
  }

  async route(category: Category, session?: ClientSession): Promise<Routing> {
    const team = await this.repo.findRoutingTeam(category);
    if (!team) return { team: null, assigneeId: null };
    const strategy = this.strategies[team.assignmentStrategy]; // MANUAL → undefined → team queue
    return { team, assigneeId: strategy ? await strategy.pick(team, session) : null };
  }
}
