import type { Request, Response } from 'express';
import { created, noContent, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { CannedService } from './canned.service.js';
import type { CannedListQuery, CreateCannedDto, RenderCannedDto, UpdateCannedDto } from './canned.schema.js';

const id = (req: Request) => input<{ id: string }>(req, 'params').id;

export class CannedController {
  constructor(private readonly service: CannedService) {}

  list = async (req: Request, res: Response) => {
    ok(res, await this.service.list(req.user!, input<CannedListQuery>(req, 'query')));
  };

  create = async (req: Request, res: Response) => {
    created(res, await this.service.create(req.user!, input<CreateCannedDto>(req, 'body')));
  };

  update = async (req: Request, res: Response) => {
    ok(res, await this.service.update(req.user!, id(req), input<UpdateCannedDto>(req, 'body')));
  };

  remove = async (req: Request, res: Response) => {
    await this.service.remove(req.user!, id(req));
    noContent(res);
  };

  render = async (req: Request, res: Response) => {
    ok(res, await this.service.render(req.user!, id(req), input<RenderCannedDto>(req, 'body')));
  };
}
