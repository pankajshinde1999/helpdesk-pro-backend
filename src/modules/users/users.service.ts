import type { Types } from 'mongoose';
import { BusinessRuleError, ConflictError, NotFoundError } from '#shared/errors/app-error.js';
import { buildMeta } from '#shared/http/pagination.js';
import { generateTempPassword, hashPassword } from '#shared/security/password.js';
import { logger } from '#shared/logger/logger.js';
import type { IAuthRepository } from '#modules/auth/auth.types.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import type { UserDoc } from './user.model.js';
import type { UsersRepository } from './users.repository.js';
import type { AgentListQuery, AvailabilityDto, CreateAgentDto, UpdateAgentDto } from './users.schema.js';
import type { AgentDto, AgentWithTempPassword, TeamRef } from './users.types.js';

export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly teams: TeamsRepository,
    private readonly auth: Pick<IAuthRepository, 'revokeAllForUser'>,
    /** Broadcasts manual availability (socket presence service). */
    private readonly presence?: { setManual(userId: string, a: 'ONLINE' | 'AWAY', teamIds?: string[]): Promise<void> },
  ) {}

  async list(q: AgentListQuery) {
    const { items, total } = await this.users.listStaff(q);
    const teamMap = await this.teamMap(items.flatMap((u) => u.teamIds));
    return { data: items.map((u) => this.toDto(u, teamMap)), meta: buildMeta(q, total) };
  }

  async get(id: string): Promise<AgentDto> {
    const u = await this.findStaff(id);
    return this.toDto(u, await this.teamMap(u.teamIds));
  }

  async create(dto: CreateAgentDto): Promise<AgentWithTempPassword> {
    if (await this.users.findByEmail(dto.email)) throw new ConflictError('Email already registered');
    await this.assertTeamsExist(dto.teamIds);
    const temporaryPassword = generateTempPassword();
    const doc = await this.users.create({ ...dto, passwordHash: await hashPassword(temporaryPassword) });
    logger.info({ agentId: String(doc._id) }, 'agent.created');
    return { agent: this.toDto(doc, await this.teamMap(doc.teamIds)), temporaryPassword };
  }

  async update(id: string, dto: UpdateAgentDto, actorId: string): Promise<AgentDto> {
    const current = await this.findStaff(id);
    const self = id === actorId;

    if (self && dto.isActive === false) throw new BusinessRuleError('You cannot deactivate your own account');
    if (self && dto.roles && !dto.roles.includes('ADMIN')) throw new BusinessRuleError('You cannot remove your own ADMIN role');
    if (dto.teamIds) await this.assertTeamsExist(dto.teamIds);

    // A team lead must stay an active AGENT member of the team they lead.
    const led = await this.teams.findLedBy(id);
    if (led.length) {
      const keepsTeams = !dto.teamIds || led.every((t) => dto.teamIds!.includes(String(t._id)));
      const staysAgent = !dto.roles || dto.roles.includes('AGENT');
      if (dto.isActive === false || !keepsTeams || !staysAgent) {
        throw new BusinessRuleError(`Agent leads ${led.map((t) => t.name).join(', ')} — assign another lead first`);
      }
    }

    const patch: Parameters<UsersRepository['update']>[1] = { ...dto };
    if (dto.isActive === false) patch.availability = 'OFFLINE';
    const updated = await this.users.update(id, patch);
    if (!updated) throw new NotFoundError('Agent');

    // Role / team / status changes must reach the token → force re-login
    const claimsChanged = dto.isActive === false || !!dto.roles || !!dto.teamIds;
    if (claimsChanged && !self) await this.auth.revokeAllForUser(id);

    logger.info({ agentId: id, changes: Object.keys(dto), wasActive: current.isActive }, 'agent.updated');
    return this.toDto(updated, await this.teamMap(updated.teamIds));
  }

  async deactivate(id: string, actorId: string) {
    await this.update(id, { isActive: false }, actorId);
  }

  async resetPassword(id: string): Promise<AgentWithTempPassword> {
    const u = await this.findStaff(id);
    const temporaryPassword = generateTempPassword();
    await this.users.setPassword(id, await hashPassword(temporaryPassword));
    await this.auth.revokeAllForUser(id);
    logger.info({ agentId: id }, 'agent.password_reset');
    return { agent: this.toDto(u, await this.teamMap(u.teamIds)), temporaryPassword };
  }

  /** Manual availability (ONLINE/AWAY). Socket presence will drive OFFLINE in Phase 3. */
  async setAvailability(userId: string, dto: AvailabilityDto) {
    if (this.presence) await this.presence.setManual(userId, dto.availability);
    else await this.users.setAvailability(userId, dto.availability);
    return { availability: dto.availability };
  }

  // ---------------------------------------------------------------- helpers

  private async findStaff(id: string) {
    const u = await this.users.findById(id);
    if (!u || !u.roles.some((r) => r === 'AGENT' || r === 'ADMIN')) throw new NotFoundError('Agent');
    return u;
  }

  private async assertTeamsExist(teamIds: string[]) {
    if (!teamIds.length) return;
    const found = await this.teams.findByIds(teamIds);
    if (found.length !== new Set(teamIds).size) {
      throw new BusinessRuleError('One or more teams do not exist', [{ field: 'teamIds', message: 'Unknown team' }]);
    }
  }

  private async teamMap(ids: Types.ObjectId[]): Promise<Map<string, TeamRef>> {
    const unique = [...new Set(ids.map(String))];
    if (!unique.length) return new Map();
    const teams = await this.teams.findByIds(unique);
    return new Map(teams.map((t) => [String(t._id), { id: String(t._id), name: t.name }]));
  }

  private toDto(u: UserDoc, teams: Map<string, TeamRef>): AgentDto {
    const teamIds = u.teamIds.map(String);
    return {
      id: String(u._id),
      fullName: u.fullName,
      email: u.email,
      roles: u.roles,
      teamIds,
      teams: teamIds.map((id) => teams.get(id)).filter((t): t is TeamRef => !!t),
      availability: u.availability,
      maxOpenTickets: u.maxOpenTickets ?? 20,
      isActive: u.isActive,
      lastLoginAt: u.lastLoginAt ? u.lastLoginAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
    };
  }
}
