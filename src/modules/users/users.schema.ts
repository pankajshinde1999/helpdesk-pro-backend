import { z } from 'zod';
import { objectId } from '#shared/validation/common.js';

const staffRole = z.enum(['ADMIN', 'AGENT']);

export const agentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.string().trim().max(30).optional(),
  search: z.string().trim().max(100).optional(),
  teamId: objectId.optional(),
  availability: z.enum(['ONLINE', 'AWAY', 'OFFLINE']).optional(),
  isActive: z.stringbool().optional(),
});

export const createAgentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    email: z.email().trim().toLowerCase(),
    roles: z.array(staffRole).min(1).max(2).default(['AGENT']),
    teamIds: z.array(objectId).max(20).default([]),
    maxOpenTickets: z.number().int().min(1).max(200).default(20),
  })
  .strict();

export const updateAgentSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    roles: z.array(staffRole).min(1).max(2).optional(),
    teamIds: z.array(objectId).max(20).optional(),
    maxOpenTickets: z.number().int().min(1).max(200).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const availabilitySchema = z.object({ availability: z.enum(['ONLINE', 'AWAY']) }).strict();

export type AgentListQuery = z.infer<typeof agentListQuerySchema>;
export type CreateAgentDto = z.infer<typeof createAgentSchema>;
export type UpdateAgentDto = z.infer<typeof updateAgentSchema>;
export type AvailabilityDto = z.infer<typeof availabilitySchema>;
