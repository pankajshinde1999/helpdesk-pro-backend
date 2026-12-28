import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { KbController } from './kb.controller.js';
import { adminListSchema, createArticleSchema, feedbackSchema, publicListSchema, slugParam, suggestSchema, updateArticleSchema } from './kb.schema.js';

/** "Was this helpful?" is public, so it is rate-limited per IP. */
const feedbackLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });

/** /kb — public help centre (PUBLISHED only); /kb/suggest needs a signed-in user. */
export const kbPublicRoutes = (c: KbController) =>
  Router()
    .get('/', validate({ query: publicListSchema }), c.publicList)
    .get('/suggest', authenticate, validate({ query: suggestSchema }), c.suggest)
    .get('/:slug', validate({ params: slugParam }), c.publicGet)
    .post('/:slug/feedback', feedbackLimiter, validate({ params: slugParam, body: feedbackSchema }), c.feedback);

/** /admin/kb — agents edit drafts; admins publish / archive / delete (enforced in the service). */
export const kbAdminRoutes = (c: KbController) =>
  Router()
    .use(authenticate, requireRoles('AGENT', 'ADMIN'))
    .get('/', validate({ query: adminListSchema }), c.adminList)
    .post('/', validate({ body: createArticleSchema }), c.create)
    .get('/:id', validate({ params: idParam }), c.adminGet)
    .patch('/:id', validate({ params: idParam, body: updateArticleSchema }), c.update)
    .delete('/:id', validate({ params: idParam }), c.remove);
