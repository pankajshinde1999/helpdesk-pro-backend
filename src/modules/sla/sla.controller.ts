import type { Request, Response } from 'express';
import { ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { SlaService } from './sla.service.js';
import type { UpsertSlaPoliciesDto } from './sla.schema.js';

export class SlaController {
  constructor(private readonly service: SlaService) {}

  list = async (_req: Request, res: Response) => {
    ok(res, await this.service.list());
  };

  upsert = async (req: Request, res: Response) => {
    ok(res, await this.service.upsert(input<UpsertSlaPoliciesDto>(req, 'body'), req.user!.id));
  };
}
