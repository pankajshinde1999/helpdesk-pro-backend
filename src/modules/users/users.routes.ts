import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { UsersController } from './users.controller.js';
import { agentListQuerySchema, availabilitySchema, createAgentSchema, updateAgentSchema } from './users.schema.js';

/** /admin/agents — ADMIN only */
export const agentAdminRoutes = (c: UsersController) =>
  Router()
    .use(authenticate, requireRoles('ADMIN'))
    .get('/', validate({ query: agentListQuerySchema }), c.list)
    .post('/', validate({ body: createAgentSchema }), c.create)
    .get('/:id', validate({ params: idParam }), c.get)
    .patch('/:id', validate({ params: idParam, body: updateAgentSchema }), c.update)
    .delete('/:id', validate({ params: idParam }), c.deactivate)
    .post('/:id/reset-password', validate({ params: idParam }), c.resetPassword);

/** /me — the signed-in staff member */
export const meRoutes = (c: UsersController) =>
  Router()
    .use(authenticate)
    .patch('/availability', requireRoles('AGENT', 'ADMIN'), validate({ body: availabilitySchema }), c.setMyAvailability);
