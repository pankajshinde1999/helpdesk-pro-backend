import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';

const day = z.iso.date().or(z.iso.datetime({ offset: true }));

export const rangeSchema = z
  .object({
    from: day.optional(),
    to: day.optional(),
    teamId: objectId.optional(),
  })
  .transform((q) => {
    const to = q.to ? endOfDay(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 30 * 86_400_000);
    return { from, to, teamId: q.teamId };
  })
  .refine((q) => q.from <= q.to, { message: '"from" must be before "to"', path: ['from'] })
  .refine((q) => q.to.getTime() - q.from.getTime() <= 366 * 86_400_000, { message: 'Range is limited to one year', path: ['from'] });

export const heatmapSchema = z.object({ weeks: z.coerce.number().int().min(1).max(26).default(4), teamId: objectId.optional() });
export const csatTrendSchema = z.object({ months: z.coerce.number().int().min(1).max(24).default(6), teamId: objectId.optional() });
export const teamOnlySchema = z.object({ teamId: objectId.optional() });

function endOfDay(v: string) {
  const d = new Date(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) d.setUTCHours(23, 59, 59, 999);
  return d;
}

export type RangeQuery = z.infer<typeof rangeSchema>;
export type HeatmapQuery = z.infer<typeof heatmapSchema>;
export type CsatTrendQuery = z.infer<typeof csatTrendSchema>;
