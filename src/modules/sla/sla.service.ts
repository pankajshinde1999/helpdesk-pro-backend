import { PRIORITIES } from '#shared/types/roles.js';
import { logger } from '#shared/logger/logger.js';
import type { SlaRepository } from './sla.repository.js';
import type { UpsertSlaPoliciesDto } from './sla.schema.js';
import type { SlaPolicyDto } from './sla.types.js';
import type { SlaPolicyDoc } from './sla-policy.model.js';

/** URGENT first — matches how admins read the table. */
const ORDER = [...PRIORITIES].reverse();

export class SlaService {
  constructor(private readonly repo: SlaRepository) {}

  async list(): Promise<SlaPolicyDto[]> {
    const docs = await this.repo.list();
    return docs.sort((a, b) => ORDER.indexOf(a.priority) - ORDER.indexOf(b.priority)).map(this.toDto);
  }

  async upsert(dto: UpsertSlaPoliciesDto, actorId: string): Promise<SlaPolicyDto[]> {
    await this.repo.upsertMany(dto.policies);
    logger.info({ actorId, priorities: dto.policies.map((p) => p.priority) }, 'sla.policies_updated');
    // Existing tickets keep their deadlines; new tickets and priority changes use the new policy (BR-05).
    return this.list();
  }

  private toDto = (d: SlaPolicyDoc): SlaPolicyDto => ({
    id: String(d._id),
    priority: d.priority,
    firstResponseMinutes: d.firstResponseMinutes,
    resolutionMinutes: d.resolutionMinutes,
    businessHoursOnly: d.businessHoursOnly,
    isActive: d.isActive,
    updatedAt: d.updatedAt ? d.updatedAt.toISOString() : null,
  });
}
