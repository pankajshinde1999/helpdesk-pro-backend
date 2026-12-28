import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';
import { CATEGORIES, PRIORITIES, TICKET_STATUSES } from '#shared/types/roles.js';

export const ticketNoParam = z.object({ ticketNo: z.string().trim().toUpperCase().regex(/^HD-\d{6}$/, 'Invalid ticket number') });

/** Multipart sends tags as "a,b" or repeated fields; JSON sends an array. */
const tagList = z.preprocess(
  (v) => (typeof v === 'string' ? v.split(',') : v),
  z
    .array(z.string().trim().toLowerCase().min(1).max(30))
    .max(10)
    .transform((t) => [...new Set(t.filter(Boolean))]),
);

const csvOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(z.enum(values)).min(1));

export const INBOX_VIEWS = ['mine', 'unassigned', 'team', 'breached', 'pending', 'all'] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

export const createTicketSchema = z
  .object({
    subject: z.string().trim().min(5).max(200),
    description: z.string().trim().min(10).max(10000),
    category: z.enum(CATEGORIES),
    priority: z.enum(PRIORITIES).default('MEDIUM'),
    customerId: objectId.optional(), // staff only; ignored for customers
    tags: tagList.optional(),
  })
  .strict();

export const ticketListQuerySchema = z.object({
  view: z.enum(INBOX_VIEWS).optional(),
  status: csvOf(TICKET_STATUSES).optional(),
  priority: csvOf(PRIORITIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  teamId: objectId.optional(),
  assignee: z.union([z.enum(['me', 'unassigned']), objectId]).optional(),
  tag: z.string().trim().toLowerCase().max(30).optional(),
  breached: z.stringbool().optional(),
  q: z.string().trim().max(100).optional(),
  from: z.iso.datetime({ offset: true }).or(z.iso.date()).optional(),
  to: z.iso.datetime({ offset: true }).or(z.iso.date()).optional(),
  sort: z.enum(['-lastMessageAt', 'lastMessageAt', '-createdAt', 'createdAt', 'sla.resolutionDueAt', '-sla.resolutionDueAt', '-updatedAt']).default('-lastMessageAt'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const statusSchema = z
  .object({
    status: z.enum(['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED']), // CLOSED only by the job; NEW never set manually
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const prioritySchema = z.object({ priority: z.enum(PRIORITIES) }).strict();

export const assignSchema = z
  .object({
    assigneeId: objectId.nullable(),
    teamId: objectId.optional(),
  })
  .strict();

export const csatSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000).optional(),
  })
  .strict();
export type CsatDto = z.infer<typeof csatSchema>;

export const tagsSchema = z.object({ tags: tagList }).strict();

export type CreateTicketDto = z.infer<typeof createTicketSchema>;
export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;
export type StatusDto = z.infer<typeof statusSchema>;
export type PriorityDto = z.infer<typeof prioritySchema>;
export type AssignDto = z.infer<typeof assignSchema>;
export type TagsDto = z.infer<typeof tagsSchema>;
