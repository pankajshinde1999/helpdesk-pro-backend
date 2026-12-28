import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { DirectoryController } from './directory.controller.js';
import { customerSearchSchema } from './directory.schema.js';

/** /directory — staff only */
export const directoryRoutes = (c: DirectoryController) =>
  Router()
    .use(authenticate, requireRoles('AGENT', 'ADMIN'))
    .get('/teams', c.teams)
    .get('/teams/:id/agents', validate({ params: idParam }), c.teamAgents)
    .get('/customers', validate({ query: customerSearchSchema }), c.customers);
