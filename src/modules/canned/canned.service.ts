import { ForbiddenError, NotFoundError } from '#shared/errors/app-error.js';
import { toObjectId } from '#shared/validation/common.js';
import { logger } from '#shared/logger/logger.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TicketService } from '#modules/tickets/ticket.service.js';
import { isAdmin, type Viewer } from '#modules/tickets/ticket.policy.js';
import type { CannedDoc } from './canned.model.js';
import type { CannedRepository } from './canned.repository.js';
import type { CannedListQuery, CreateCannedDto, RenderCannedDto, UpdateCannedDto } from './canned.schema.js';

export interface CannedDto {
  id: string;
  title: string;
  body: string;
  teamId: string | null;
  scope: 'GLOBAL' | 'TEAM';
  usageCount: number;
  canEdit: boolean;
  updatedAt: string;
}

/** Placeholders supported in canned bodies (requirements §3). */
export const PLACEHOLDERS = ['customerName', 'ticketNo', 'agentName', 'ticketSubject'] as const;

/**
 * Global responses: admins only. Team responses: any agent of the team can use them;
 * the author, the team lead and admins can edit/delete (authorization matrix §10).
 */
export class CannedService {
  constructor(
    private readonly repo: CannedRepository,
    private readonly teams: TeamsRepository,
    private readonly users: UsersRepository,
    private readonly tickets: TicketService,
  ) {}

  async list(v: Viewer, q: CannedListQuery) {
    if (q.teamId && !isAdmin(v) && !v.teamIds.includes(q.teamId)) throw new ForbiddenError();
    const rows = await this.repo.list(isAdmin(v) ? null : v.teamIds, q.q, q.teamId);
    const led = await this.ledTeamIds(v);
    return rows.map((c) => this.toDto(c, v, led));
  }

  async create(v: Viewer, dto: CreateCannedDto) {
    this.assertScope(v, dto.teamId);
    const c = await this.repo.create({ title: dto.title, body: dto.body, teamId: dto.teamId ? toObjectId(dto.teamId) : null, createdBy: toObjectId(v.id) });
    logger.info({ id: String(c._id), teamId: dto.teamId }, 'canned.created');
    return this.toDto(c, v, await this.ledTeamIds(v));
  }

  async update(v: Viewer, id: string, dto: UpdateCannedDto) {
    const c = await this.editable(v, id);
    if (dto.teamId !== undefined) this.assertScope(v, dto.teamId);
    const updated = await this.repo.update(String(c._id), {
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.body !== undefined && { body: dto.body }),
      ...(dto.teamId !== undefined && { teamId: dto.teamId ? toObjectId(dto.teamId) : null }),
    });
    return this.toDto(updated!, v, await this.ledTeamIds(v));
  }

  async remove(v: Viewer, id: string) {
    await this.editable(v, id);
    await this.repo.delete(id);
  }

  /** Fills placeholders for a ticket the agent can see and counts the use. */
  async render(v: Viewer, id: string, dto: RenderCannedDto) {
    const c = await this.repo.findById(id);
    if (!c || !this.canUse(v, c)) throw new NotFoundError('Canned response');
    const t = await this.tickets.getVisibleDoc(v, dto.ticketNo);
    const [customer] = await this.users.findManyByIds([String(t.customerId)]);
    const values: Record<(typeof PLACEHOLDERS)[number], string> = {
      customerName: customer?.fullName.split(' ')[0] ?? 'there',
      ticketNo: t.ticketNo,
      agentName: v.fullName,
      ticketSubject: t.subject,
    };
    const body = c.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => (key in values ? values[key as keyof typeof values] : m));
    await this.repo.incrementUsage(id);
    return { id, body };
  }

  private canUse(v: Viewer, c: CannedDoc) {
    return isAdmin(v) || !c.teamId || v.teamIds.includes(String(c.teamId));
  }

  private assertScope(v: Viewer, teamId: string | null) {
    if (isAdmin(v)) return;
    if (!teamId) throw new ForbiddenError('Only admins can manage global responses');
    if (!v.teamIds.includes(teamId)) throw new ForbiddenError('You can only add responses for your own teams');
  }

  private async editable(v: Viewer, id: string) {
    const c = await this.repo.findById(id);
    if (!c || !this.canUse(v, c)) throw new NotFoundError('Canned response');
    if (!this.canEdit(v, c, await this.ledTeamIds(v))) throw new ForbiddenError('Only the author, the team lead or an admin can change this');
    return c;
  }

  private canEdit(v: Viewer, c: CannedDoc, led: string[]) {
    if (isAdmin(v)) return true;
    if (!c.teamId) return false;
    return String(c.createdBy) === v.id || led.includes(String(c.teamId));
  }

  private async ledTeamIds(v: Viewer) {
    if (isAdmin(v)) return [];
    return (await this.teams.findLedBy(v.id)).map((t) => String(t._id));
  }

  private toDto(c: CannedDoc, v: Viewer, led: string[]): CannedDto {
    return {
      id: String(c._id),
      title: c.title,
      body: c.body,
      teamId: c.teamId ? String(c.teamId) : null,
      scope: c.teamId ? 'TEAM' : 'GLOBAL',
      usageCount: c.usageCount ?? 0,
      canEdit: this.canEdit(v, c, led),
      updatedAt: new Date(c.updatedAt ?? c.createdAt ?? Date.now()).toISOString(),
    };
  }
}
