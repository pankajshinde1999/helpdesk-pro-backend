import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';

export const listMessagesQuerySchema = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const postMessageSchema = z
  .object({
    type: z.enum(['PUBLIC_REPLY', 'INTERNAL_NOTE']).default('PUBLIC_REPLY'),
    body: z.string().trim().min(1).max(20000),
    /** "Send & Pending" / "Send & Resolve" (staff only). */
    setStatus: z.enum(['OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED']).optional(),
  })
  .strict();

export const markReadSchema = z.object({ upToMessageId: objectId }).strict();
export const storedNameParam = z.object({ storedName: z.string().regex(/^[a-f0-9]{32}\.[a-z0-9]{1,5}$/, 'Invalid attachment') });

export type ListMessagesQuery = z.infer<typeof listMessagesQuerySchema>;
export type PostMessageDto = z.infer<typeof postMessageSchema>;
export type MarkReadDto = z.infer<typeof markReadSchema>;
