import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import type { ReportsController } from './reports.controller.js';
import { csatTrendSchema, heatmapSchema, rangeSchema, teamOnlySchema } from './reports.schema.js';

/** /reports — staff; team scope enforced in the service. */
export const reportsRoutes = (c: ReportsController) =>
  Router()
    .use(authenticate, requireRoles('AGENT', 'ADMIN'))
    .get('/me', c.me)
    .get('/overview', validate({ query: teamOnlySchema }), c.overview)
    .get('/sla', validate({ query: rangeSchema }), c.sla)
    .get('/agents', validate({ query: rangeSchema }), c.agents)
    .get('/heatmap', validate({ query: heatmapSchema }), c.heatmap)
    .get('/csat', validate({ query: csatTrendSchema }), c.csat)
    .get('/export.csv', validate({ query: rangeSchema }), c.exportCsv);
