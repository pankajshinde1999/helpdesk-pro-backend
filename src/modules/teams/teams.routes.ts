import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { TeamsController } from './teams.controller.js';
import { createTeamSchema, teamListQuerySchema, updateTeamSchema } from './teams.schema.js';

/** /admin/teams — ADMIN only */
export const teamAdminRoutes = (c: TeamsController) =>
  Router()
    .use(authenticate, requireRoles('ADMIN'))
    .get('/', validate({ query: teamListQuerySchema }), c.list)
    .post('/', validate({ body: createTeamSchema }), c.create)
    .get('/:id', validate({ params: idParam }), c.get)
    .patch('/:id', validate({ params: idParam, body: updateTeamSchema }), c.update)
    .delete('/:id', validate({ params: idParam }), c.deactivate);
