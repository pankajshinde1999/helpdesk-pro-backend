import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { CannedController } from './canned.controller.js';
import { cannedListSchema, createCannedSchema, renderCannedSchema, updateCannedSchema } from './canned.schema.js';

/** /canned — staff only; scope rules in the service. */
export const cannedRoutes = (c: CannedController) =>
  Router()
    .use(authenticate, requireRoles('AGENT', 'ADMIN'))
    .get('/', validate({ query: cannedListSchema }), c.list)
    .post('/', validate({ body: createCannedSchema }), c.create)
    .patch('/:id', validate({ params: idParam, body: updateCannedSchema }), c.update)
    .delete('/:id', validate({ params: idParam }), c.remove)
    .post('/:id/render', validate({ params: idParam, body: renderCannedSchema }), c.render);
