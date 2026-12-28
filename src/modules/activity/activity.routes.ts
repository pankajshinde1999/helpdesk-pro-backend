import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { input, validate } from '#shared/middleware/validate.js';
import { ok } from '#shared/http/response.js';
import type { ActivityService } from './activity.service.js';

const querySchema = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

/** GET /activity — admins and team leads (scope enforced in the service). */
export const activityRoutes = (service: ActivityService) =>
  Router()
    .use(authenticate, requireRoles('AGENT', 'ADMIN'))
    .get('/', validate({ query: querySchema }), async (req: Request, res: Response) => {
      ok(res, await service.latest(req.user!, input<{ limit: number }>(req, 'query').limit));
    });
