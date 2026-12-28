import { z } from 'zod';
import { CATEGORIES } from '#shared/types/roles.js';
import { KB_STATUSES } from './kb.model.js';

const slugRule = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase words separated by dashes').max(80);
const tags = z.array(z.string().trim().toLowerCase().min(1).max(30)).max(10).transform((t) => [...new Set(t)]);

export const slugParam = z.object({ slug: slugRule });

export const publicListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.enum(CATEGORIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const suggestSchema = z.object({ subject: z.string().trim().min(3).max(200) });
export const feedbackSchema = z.object({ helpful: z.boolean() }).strict();

export const adminListSchema = publicListSchema.extend({ status: z.enum(KB_STATUSES).optional(), limit: z.coerce.number().int().min(1).max(100).default(20) });

export const createArticleSchema = z
  .object({
    title: z.string().trim().min(5).max(200),
    slug: slugRule.optional(),
    category: z.enum(CATEGORIES),
    tags: tags.default([]),
    body: z.string().trim().min(20).max(50000),
    status: z.enum(KB_STATUSES).default('DRAFT'),
  })
  .strict();

export const updateArticleSchema = createArticleSchema.partial().strict();

export type PublicListQuery = z.infer<typeof publicListSchema>;
export type AdminListQuery = z.infer<typeof adminListSchema>;
export type CreateArticleDto = z.infer<typeof createArticleSchema>;
export type UpdateArticleDto = z.infer<typeof updateArticleSchema>;
