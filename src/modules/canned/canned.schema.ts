import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';

export const cannedListSchema = z.object({
  teamId: objectId.optional(),
  q: z.string().trim().max(100).optional(),
});

export const createCannedSchema = z
  .object({
    title: z.string().trim().min(2).max(100),
    body: z.string().trim().min(2).max(5000),
    teamId: objectId.nullable().default(null),
  })
  .strict();

export const updateCannedSchema = createCannedSchema.partial().strict();
export const renderCannedSchema = z.object({ ticketNo: z.string().trim().toUpperCase().regex(/^HD-\d{6}$/) }).strict();

export type CannedListQuery = z.infer<typeof cannedListSchema>;
export type CreateCannedDto = z.infer<typeof createCannedSchema>;
export type UpdateCannedDto = z.infer<typeof updateCannedSchema>;
export type RenderCannedDto = z.infer<typeof renderCannedSchema>;
