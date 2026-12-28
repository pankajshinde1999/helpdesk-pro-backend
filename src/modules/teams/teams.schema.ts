import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';
import { ASSIGNMENT_STRATEGIES, CATEGORIES } from '#shared/types/roles.js';

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(60)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes');

const base = {
  name: z.string().trim().min(2).max(80),
  slug: slug.optional(),
  description: z.string().trim().max(500).optional(),
  categories: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length),
  assignmentStrategy: z.enum(ASSIGNMENT_STRATEGIES),
  leadId: objectId.nullable(),
  memberIds: z.array(objectId).max(200),
};

export const createTeamSchema = z
  .object({
    ...base,
    categories: base.categories.default([]),
    assignmentStrategy: base.assignmentStrategy.default('ROUND_ROBIN'),
    leadId: base.leadId.default(null),
    memberIds: base.memberIds.default([]),
  })
  .strict();

export const updateTeamSchema = z
  .object({
    name: base.name.optional(),
    slug: base.slug,
    description: base.description,
    categories: base.categories.optional(),
    assignmentStrategy: base.assignmentStrategy.optional(),
    leadId: base.leadId.optional(),
    memberIds: base.memberIds.optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const teamListQuerySchema = z.object({
  includeInactive: z.stringbool().default(false),
});

export type CreateTeamDto = z.infer<typeof createTeamSchema>;
export type UpdateTeamDto = z.infer<typeof updateTeamSchema>;
export type TeamListQuery = z.infer<typeof teamListQuerySchema>;
