import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { validate } from '#shared/middleware/validate.js';
import { idParam } from '#shared/validation/common.js';
import type { NotificationController } from './notification.controller.js';
import { notificationListSchema } from './notification.schema.js';

/** /notifications — always the caller's own. */
export const notificationRoutes = (c: NotificationController) =>
  Router()
    .use(authenticate)
    .get('/', validate({ query: notificationListSchema }), c.list)
    .post('/read-all', c.markAllRead)
    .patch('/:id/read', validate({ params: idParam }), c.markRead);
