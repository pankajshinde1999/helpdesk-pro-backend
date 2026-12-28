import { SlaPolicyModel } from './sla-policy.model.js';
import type { SlaPolicyInput } from './sla.schema.js';
import type { Priority } from '#shared/types/roles.js';

export class SlaRepository {
  list() {
    return SlaPolicyModel.find().lean();
  }

  findActiveByPriority(priority: Priority) {
    return SlaPolicyModel.findOne({ priority, isActive: true }).lean();
  }

  async upsertMany(policies: SlaPolicyInput[]) {
    await SlaPolicyModel.bulkWrite(
      policies.map((p) => ({
        updateOne: {
          filter: { priority: p.priority },
          update: { $set: { ...p, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
          upsert: true,
        },
      })),
    );
  }
}

/** Used when a priority has no active policy, so ticket creation never blocks. */
export const DEFAULT_SLA_POLICIES: Record<Priority, { firstResponseMinutes: number; resolutionMinutes: number; businessHoursOnly: boolean }> = {
  URGENT: { firstResponseMinutes: 30, resolutionMinutes: 240, businessHoursOnly: false },
  HIGH: { firstResponseMinutes: 120, resolutionMinutes: 480, businessHoursOnly: false },
  MEDIUM: { firstResponseMinutes: 480, resolutionMinutes: 1440, businessHoursOnly: true },
  LOW: { firstResponseMinutes: 1440, resolutionMinutes: 4320, businessHoursOnly: true },
};
