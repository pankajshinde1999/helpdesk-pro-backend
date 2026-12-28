import { BusinessRuleError, ConflictError, NotFoundError } from '#shared/errors/app-error.js';
import { withMongoTransaction } from '#db/mongo.js';
import { logger } from '#shared/logger/logger.js';
import type { Category } from '#shared/types/roles.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TeamDoc } from './team.model.js';
import type { TeamsRepository } from './teams.repository.js';
import type { CreateTeamDto, TeamListQuery, UpdateTeamDto } from './teams.schema.js';
import type { TeamDetailDto, TeamDto } from './teams.types.js';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

export class TeamsService {
  constructor(
    private readonly teams: TeamsRepository,
    private readonly users: UsersRepository,
  ) {}

  async list(q: TeamListQuery): Promise<TeamDto[]> {
    const docs = await this.teams.list(q.includeInactive);
    return this.toDtos(docs);
  }

  async get(id: string): Promise<TeamDetailDto> {
    const team = await this.teams.findById(id);
    if (!team) throw new NotFoundError('Team');
    const [dto] = await this.toDtos([team]);
    const members = await this.users.findMembersOfTeam(id);
    return {
      ...dto!,
      members: members.map((m) => ({
        id: String(m._id),
        fullName: m.fullName,
        email: m.email,
        availability: m.availability,
        maxOpenTickets: m.maxOpenTickets ?? 20,
        isActive: m.isActive,
      })),
    };
  }

  async create(dto: CreateTeamDto): Promise<TeamDetailDto> {
    const slug = dto.slug ?? slugify(dto.name);
    if (await this.teams.findBySlug(slug)) throw new ConflictError(`Team slug "${slug}" already exists`);
    await this.assertCategoriesFree(dto.categories);
    await this.assertMembersAndLead(dto.memberIds, dto.leadId);

    const team = await withMongoTransaction(async (session) => {
      const t = await this.teams.create(
        {
          name: dto.name,
          slug,
          description: dto.description,
          categories: dto.categories,
          assignmentStrategy: dto.assignmentStrategy,
          leadId: dto.leadId ? (await this.users.findById(dto.leadId))!._id : null,
        },
        session,
      );
      await this.teams.syncMembers(String(t._id), dto.memberIds, session);
      return t;
    });

    logger.info({ teamId: String(team._id), slug }, 'team.created');
    return this.get(String(team._id));
  }

  async update(id: string, dto: UpdateTeamDto): Promise<TeamDetailDto> {
    const current = await this.teams.findById(id);
    if (!current) throw new NotFoundError('Team');

    if (dto.slug && dto.slug !== current.slug) {
      const other = await this.teams.findBySlug(dto.slug);
      if (other) throw new ConflictError(`Team slug "${dto.slug}" already exists`);
    }

    const willBeActive = dto.isActive ?? current.isActive;
    const categories = dto.categories ?? current.categories;
    if (willBeActive) await this.assertCategoriesFree(categories, id);

    const memberIds = dto.memberIds ?? (await this.users.findMembersOfTeam(id)).map((m) => String(m._id));
    const leadId = dto.leadId !== undefined ? dto.leadId : current.leadId ? String(current.leadId) : null;
    await this.assertMembersAndLead(memberIds, leadId);

    const { memberIds: _ignored, leadId: _lead, ...rest } = dto;
    const $set: Partial<TeamDoc> = { ...rest };
    if (dto.leadId !== undefined) $set.leadId = dto.leadId ? (await this.users.findById(dto.leadId))!._id : null;

    await withMongoTransaction(async (session) => {
      await this.teams.update(id, $set, session);
      if (dto.memberIds) await this.teams.syncMembers(id, dto.memberIds, session);
    });

    logger.info({ teamId: id, changes: Object.keys(dto) }, 'team.updated');
    return this.get(id);
  }

  /** Teams are never hard-deleted (tickets reference them) — they are deactivated. */
  async deactivate(id: string) {
    const t = await this.teams.update(id, { isActive: false });
    if (!t) throw new NotFoundError('Team');
    logger.info({ teamId: id }, 'team.deactivated');
  }

  // ---------------------------------------------------------------- rules

  /** Routing is category → team, so a category may belong to only one active team. */
  private async assertCategoriesFree(categories: Category[], excludeId?: string) {
    if (!categories.length) return;
    const owners = await this.teams.findCategoryOwners(categories, excludeId);
    if (owners.length) {
      const clashes = owners.map((o) => `${o.categories.filter((c) => categories.includes(c)).join('/')} → ${o.name}`);
      throw new BusinessRuleError(`Category already routed to another team: ${clashes.join('; ')}`, [
        { field: 'categories', message: 'Already routed to another team' },
      ]);
    }
  }

  /** Members must be active AGENTs; the lead must be one of the members. */
  private async assertMembersAndLead(memberIds: string[], leadId: string | null) {
    const unique = [...new Set(memberIds)];
    if (unique.length) {
      const agents = await this.users.findActiveAgents(unique);
      if (agents.length !== unique.length) {
        throw new BusinessRuleError('Members must be active agents', [{ field: 'memberIds', message: 'Unknown or inactive agent' }]);
      }
    }
    if (leadId && !unique.includes(leadId)) {
      throw new BusinessRuleError('Team lead must be a member of the team', [{ field: 'leadId', message: 'Lead is not a member' }]);
    }
  }

  private async toDtos(docs: TeamDoc[]): Promise<TeamDto[]> {
    const ids = docs.map((d) => String(d._id));
    const counts = await this.teams.memberCounts(ids);
    const leadIds = docs.map((d) => d.leadId).filter((x): x is NonNullable<typeof x> => !!x).map(String);
    const leads = leadIds.length ? await this.users.findActiveAgents(leadIds) : [];
    const leadMap = new Map(leads.map((l) => [String(l._id), l.fullName]));

    return docs.map((d) => {
      const leadId = d.leadId ? String(d.leadId) : null;
      return {
        id: String(d._id),
        name: d.name,
        slug: d.slug,
        description: d.description ?? null,
        categories: d.categories,
        assignmentStrategy: d.assignmentStrategy,
        lead: leadId ? { id: leadId, fullName: leadMap.get(leadId) ?? 'Unknown' } : null,
        memberCount: counts.get(String(d._id)) ?? 0,
        isActive: d.isActive,
        createdAt: (d.createdAt ?? new Date(0)).toISOString(),
        updatedAt: (d.updatedAt ?? d.createdAt ?? new Date(0)).toISOString(),
      };
    });
  }
}
