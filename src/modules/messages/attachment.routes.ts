import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { validate } from '#shared/middleware/validate.js';
import type { MessageController } from './message.controller.js';
import { storedNameParam } from './message.schema.js';

export const attachmentRoutes = (c: MessageController) =>
  Router().use(authenticate).get('/:storedName', validate({ params: storedNameParam }), c.download);
