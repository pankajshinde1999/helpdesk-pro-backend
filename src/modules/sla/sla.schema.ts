import { z } from 'zod';
import { PRIORITIES } from '#shared/types/roles.js';

export const slaPolicyInputSchema = z
  .object({
    priority: z.enum(PRIORITIES),
    firstResponseMinutes: z.number().int().min(5).max(525_600),
    resolutionMinutes: z.number().int().min(15).max(525_600),
    businessHoursOnly: z.boolean(),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((p) => p.resolutionMinutes >= p.firstResponseMinutes, {
    path: ['resolutionMinutes'],
    message: 'Resolution time must be ≥ first response time',
  });

export const upsertSlaPoliciesSchema = z
  .object({ policies: z.array(slaPolicyInputSchema).min(1).max(PRIORITIES.length) })
  .strict()
  .refine((v) => new Set(v.policies.map((p) => p.priority)).size === v.policies.length, {
    path: ['policies'],
    message: 'Each priority may appear only once',
  });

export type SlaPolicyInput = z.infer<typeof slaPolicyInputSchema>;
export type UpsertSlaPoliciesDto = z.infer<typeof upsertSlaPoliciesSchema>;
