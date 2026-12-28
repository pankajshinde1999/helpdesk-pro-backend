import { z } from 'zod';

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  sort: z.string().trim().max(50).optional(), // "-createdAt" = desc
  search: z.string().trim().max(100).optional(),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export const buildMeta = (q: Pick<PageQuery, 'page' | 'limit'>, total: number): PageMeta => ({
  page: q.page,
  limit: q.limit,
  total,
  totalPages: Math.ceil(total / q.limit),
});

/** Converts "-createdAt" into a Mongo sort object, only if the field is whitelisted. */
export function parseSort(
  sort: string | undefined,
  allowed: Record<string, string>,
  fallback: string,
): Record<string, 1 | -1> {
  const desc = sort?.startsWith('-') ?? true;
  const key = sort?.replace(/^-/, '') ?? '';
  const field = allowed[key] ?? fallback;
  return { [field]: desc ? -1 : 1 };
}

/** Escapes user input for use inside a RegExp (prefix/contains search). */
export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
