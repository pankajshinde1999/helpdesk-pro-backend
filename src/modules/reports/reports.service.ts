import { Readable } from 'node:stream';
import { ForbiddenError } from '#shared/errors/app-error.js';
import { toObjectId } from '#shared/validation/common.js';
import type { TeamsRepository } from '#modules/teams/teams.repository.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TicketDoc } from '#modules/tickets/ticket.model.js';
import { isAdmin, type Viewer } from '#modules/tickets/ticket.policy.js';
import type { ReportsRepository, TeamScope } from './reports.repository.js';
import type { CsatTrendQuery, HeatmapQuery, RangeQuery } from './reports.schema.js';

const round = (n: number | null | undefined, d = 1) => (n === null || n === undefined ? null : Math.round(n * 10 ** d) / 10 ** d);
const pct = (met: number, total: number) => (total ? round((met / total) * 100) : null);
const BACKLOG_LABELS: Record<string, string> = { '0': '< 1 day', '1': '1–3 days', '3': '3–7 days', '7': '1–4 weeks', '30': '> 30 days', older: '> 30 days' };

/** Spreadsheet formula injection guard + RFC 4180 quoting. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Reports. Scope (authorization matrix): admins → all teams (optionally one), team leads → the teams
 * they lead, other agents → only their own stats (`/reports/me`).
 */
export class ReportsService {
  constructor(
    private readonly repo: ReportsRepository,
    private readonly teams: TeamsRepository,
    private readonly users: UsersRepository,
  ) {}

  async overview(v: Viewer, teamId?: string) {
    const scope = await this.scope(v, teamId);
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const r = await this.repo.overview(scope, startOfDay, new Date(now.getTime() - 30 * 86_400_000));
    const byStatus = Object.fromEntries(r.byStatus.map((x) => [x._id, x.n]));
    const open = ['NEW', 'OPEN', 'PENDING', 'ON_HOLD'].reduce((s, k) => s + (byStatus[k] ?? 0), 0);
    const backlog = new Map<string, number>();
    for (const b of r.backlog) {
      const label = BACKLOG_LABELS[String(b._id)] ?? '> 30 days';
      backlog.set(label, (backlog.get(label) ?? 0) + b.n);
    }
    return {
      open,
      unassigned: r.unassigned[0]?.n ?? 0,
      breached: r.breached[0]?.n ?? 0,
      avgFirstResponseMinutesToday: round(r.frt[0]?.avg),
      firstResponsesToday: r.frt[0]?.n ?? 0,
      csat30d: { average: round(r.csat[0]?.avg, 2), count: r.csat[0]?.n ?? 0 },
      byStatus,
      byPriority: Object.fromEntries(r.byPriority.map((x) => [x._id, x.n])),
      backlog: [...backlog.entries()].map(([label, count]) => ({ label, count })),
    };
  }

  async sla(v: Viewer, q: RangeQuery) {
    const { fr, res } = await this.repo.sla(await this.scope(v, q.teamId), q.from, q.to);
    return {
      from: q.from.toISOString(),
      to: q.to.toISOString(),
      firstResponse: { ...fr, compliancePct: pct(fr.met, fr.total) },
      resolution: { ...res, compliancePct: pct(res.met, res.total) },
    };
  }

  async agents(v: Viewer, q: RangeQuery) {
    const rows = await this.repo.agents(await this.scope(v, q.teamId), q.from, q.to);
    const people = await this.users.findManyByIds(rows.map((r) => String(r._id)));
    const names = new Map(people.map((p) => [String(p._id), p]));
    return rows.map((r) => ({
      agent: { id: String(r._id), fullName: names.get(String(r._id))?.fullName ?? 'Unknown', availability: names.get(String(r._id))?.availability ?? 'OFFLINE' },
      resolved: r.resolved,
      open: r.open,
      avgFirstResponseMinutes: round(r.avgFrt),
      csat: round(r.csat, 2),
      csatCount: r.csatCount,
    }));
  }

  async heatmap(v: Viewer, q: HeatmapQuery) {
    const since = new Date(Date.now() - q.weeks * 7 * 86_400_000);
    const rows = await this.repo.heatmap(await this.scope(v, q.teamId), since);
    // Matrix [Mon..Sun][0..23]; Mongo $dayOfWeek is 1 = Sunday.
    const matrix = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const r of rows) matrix[(r._id.d + 5) % 7]![r._id.h] = r.n;
    return { weeks: q.weeks, days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], matrix, max: Math.max(0, ...matrix.flat()) };
  }

  async csatTrend(v: Viewer, q: CsatTrendQuery) {
    const since = new Date();
    since.setMonth(since.getMonth() - q.months + 1, 1);
    since.setHours(0, 0, 0, 0);
    const rows = await this.repo.csatTrend(await this.scope(v, q.teamId), since);
    const byMonth = new Map(rows.map((r) => [r._id, r]));
    const out: { month: string; average: number | null; count: number }[] = [];
    for (let i = 0; i < q.months; i++) {
      const d = new Date(since.getFullYear(), since.getMonth() + i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const r = byMonth.get(key);
      out.push({ month: key, average: round(r?.avg, 2), count: r?.n ?? 0 });
    }
    return out;
  }

  /** Any agent: their own numbers for the last 30 days. */
  async me(v: Viewer) {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * 86_400_000);
    const [row] = await this.repo.agents(null, from, to, toObjectId(v.id));
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      resolved: row?.resolved ?? 0,
      open: row?.open ?? 0,
      avgFirstResponseMinutes: round(row?.avgFrt),
      csat: round(row?.csat, 2),
      csatCount: row?.csatCount ?? 0,
    };
  }

  async exportCsv(v: Viewer, q: RangeQuery): Promise<Readable> {
    const scope = await this.scope(v, q.teamId);
    const [teams, header] = [await this.teams.list(true), ['ticketNo', 'subject', 'status', 'priority', 'category', 'team', 'assignee', 'customer', 'createdAt', 'firstRespondedAt', 'resolvedAt', 'firstResponseBreached', 'resolutionBreached', 'csat']];
    const teamNames = new Map(teams.map((t) => [String(t._id), t.name]));
    const cursor = this.repo.exportCursor(scope, q.from, q.to);
    const users = this.users;
    const nameCache = new Map<string, string>();
    async function nameOf(id: unknown) {
      if (!id) return '';
      const key = String(id);
      if (!nameCache.has(key)) nameCache.set(key, (await users.findManyByIds([key]))[0]?.fullName ?? '');
      return nameCache.get(key)!;
    }
    async function* rows() {
      yield '\uFEFF' + header.join(',') + '\r\n'; // BOM: Excel opens UTF-8 correctly
      for await (const t of cursor as AsyncIterable<TicketDoc>) {
        yield [
          t.ticketNo,
          t.subject,
          t.status,
          t.priority,
          t.category,
          t.teamId ? (teamNames.get(String(t.teamId)) ?? '') : '',
          await nameOf(t.assigneeId),
          await nameOf(t.customerId),
          t.createdAt,
          t.sla?.firstRespondedAt ?? '',
          t.sla?.resolvedAt ?? '',
          t.sla?.firstResponseBreached ?? false,
          t.sla?.resolutionBreached ?? false,
          t.satisfaction?.rating ?? '',
        ]
          .map(csvCell)
          .join(',') + '\r\n';
      }
    }
    return Readable.from(rows());
  }

  /** Admin: all (or one team). Lead: teams they lead (or one of them). Others: forbidden. */
  private async scope(v: Viewer, teamId?: string): Promise<TeamScope> {
    if (isAdmin(v)) return teamId ? [toObjectId(teamId)] : null;
    const led = (await this.teams.findLedBy(v.id)).map((t) => String(t._id));
    if (!led.length) throw new ForbiddenError('Team reports are available to team leads and admins');
    if (teamId && !led.includes(teamId)) throw new ForbiddenError('You can only see reports for teams you lead');
    return (teamId ? [teamId] : led).map(toObjectId);
  }
}
