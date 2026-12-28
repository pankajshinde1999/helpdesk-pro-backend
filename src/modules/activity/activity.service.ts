import { ForbiddenError } from '#shared/errors/app-error.js';
import { logger } from '#shared/logger/logger.js';
import { toObjectId } from '#shared/validation/common.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import { isAdmin, type Viewer } from '#modules/tickets/ticket.policy.js';
import { ActivityModel, type ActivityDoc } from './activity.model.js';

export interface ActivityDto {
  id: string;
  type: ActivityDoc['type'];
  ticketNo: string | null;
  teamId: string | null;
  actor: string;
  detail: string | null;
  at: string;
}

export const toActivityDto = (a: ActivityDoc): ActivityDto => ({
  id: String(a._id),
  type: a.type,
  ticketNo: a.ticketNo ?? null,
  teamId: a.teamId ? String(a.teamId) : null,
  actor: a.actor,
  detail: a.detail ?? null,
  at: new Date(a.at).toISOString(),
});

type Listener = (a: ActivityDto) => void;

/**
 * Writes to the capped activity feed. Capped collections cannot be written inside
 * multi-document transactions, so this runs after commit and never fails the caller.
 * A listener (the realtime gateway) pushes each entry to dashboards.
 */
export class ActivityService {
  private listener: Listener = () => undefined;

  constructor(private readonly teams?: TeamsRepository) {}

  onRecord(listener: Listener) {
    this.listener = listener;
  }

  record(entry: Omit<ActivityDoc, '_id' | 'at'>) {
    ActivityModel.create({ ...entry, at: new Date() })
      .then((doc) => this.listener(toActivityDto(doc.toObject())))
      .catch((err) => logger.warn({ err }, 'activity.write_failed'));
  }

  /** Newest first. Admins: everything; team leads: their teams only. */
  async latest(v: Viewer, limit: number): Promise<ActivityDto[]> {
    let filter = {};
    if (!isAdmin(v)) {
      const led = this.teams ? await this.teams.findLedBy(v.id) : [];
      if (!led.length) throw new ForbiddenError('Only admins and team leads can see the activity feed');
      filter = { teamId: { $in: led.map((t) => toObjectId(String(t._id))) } };
    }
    // Capped collections keep insertion order: $natural -1 = newest first, no index needed.
    const rows = await ActivityModel.find(filter).sort({ $natural: -1 }).limit(limit).lean();
    return rows.map(toActivityDto);
  }
}
