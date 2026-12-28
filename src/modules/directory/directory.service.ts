import { NotFoundError } from '#shared/errors/app-error.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import type { CustomerSearchQuery } from './directory.schema.js';

/** Read-only lookups for staff UIs (team filters, assignee pickers, "create on behalf"). */
export class DirectoryService {
  constructor(
    private readonly users: UsersRepository,
    private readonly teams: TeamsRepository,
  ) {}

  async teamsList() {
    const teams = await this.teams.list(false);
    return teams.map((t) => ({ id: String(t._id), name: t.name, categories: t.categories, leadId: t.leadId ? String(t.leadId) : null }));
  }

  async teamAgents(teamId: string) {
    if (!(await this.teams.findById(teamId))) throw new NotFoundError('Team');
    const members = await this.users.findMembersOfTeam(teamId);
    return members
      .filter((m) => m.isActive)
      .map((m) => ({ id: String(m._id), fullName: m.fullName, availability: m.availability }));
  }

  async customers(q: CustomerSearchQuery) {
    const rows = await this.users.searchCustomers(q.search, q.limit);
    return rows.map((c) => ({ id: String(c._id), fullName: c.fullName, email: c.email, organization: c.organization ?? null }));
  }
}
