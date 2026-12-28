import type { Request, Response } from 'express';
import { ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { DirectoryService } from './directory.service.js';
import type { CustomerSearchQuery } from './directory.schema.js';

export class DirectoryController {
  constructor(private readonly service: DirectoryService) {}

  teams = async (_req: Request, res: Response) => {
    ok(res, await this.service.teamsList());
  };

  teamAgents = async (req: Request, res: Response) => {
    ok(res, await this.service.teamAgents(input<{ id: string }>(req, 'params').id));
  };

  customers = async (req: Request, res: Response) => {
    ok(res, await this.service.customers(input<CustomerSearchQuery>(req, 'query')));
  };
}
