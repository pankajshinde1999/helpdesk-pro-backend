import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import type { SlaController } from './sla.controller.js';
import { upsertSlaPoliciesSchema } from './sla.schema.js';

/** /admin/sla-policies — ADMIN only */
export const slaAdminRoutes = (c: SlaController) =>
  Router()
    .use(authenticate, requireRoles('ADMIN'))
    .get('/', c.list)
    .put('/', validate({ body: upsertSlaPoliciesSchema }), c.upsert);
