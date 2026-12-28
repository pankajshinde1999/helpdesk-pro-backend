import type { Request, Response } from 'express';
import { ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { NotificationService } from './notification.service.js';
import type { NotificationListQuery } from './notification.schema.js';

export class NotificationController {
  constructor(private readonly service: NotificationService) {}

  list = async (req: Request, res: Response) => {
    const r = await this.service.list(req.user!.id, input<NotificationListQuery>(req, 'query'));
    ok(res, r.data, r.meta);
  };

  markRead = async (req: Request, res: Response) => {
    ok(res, await this.service.markRead(req.user!.id, input<{ id: string }>(req, 'params').id));
  };

  markAllRead = async (req: Request, res: Response) => {
    ok(res, await this.service.markAllRead(req.user!.id));
  };
}
