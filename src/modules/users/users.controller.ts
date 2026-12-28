import type { Request, Response } from 'express';
import { created, noContent, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import { env } from '#config/env.js';
import type { UsersService } from './users.service.js';
import type { AgentListQuery, AvailabilityDto, CreateAgentDto, UpdateAgentDto } from './users.schema.js';

type IdParams = { id: string };

export class UsersController {
  constructor(private readonly service: UsersService) {}

  list = async (req: Request, res: Response) => {
    const r = await this.service.list(input<AgentListQuery>(req, 'query'));
    ok(res, r.data, r.meta);
  };

  get = async (req: Request, res: Response) => {
    ok(res, await this.service.get(input<IdParams>(req, 'params').id));
  };

  create = async (req: Request, res: Response) => {
    const r = await this.service.create(input<CreateAgentDto>(req, 'body'));
    created(res, r, `${env.API_PREFIX}/admin/agents/${r.agent.id}`);
  };

  update = async (req: Request, res: Response) => {
    ok(res, await this.service.update(input<IdParams>(req, 'params').id, input<UpdateAgentDto>(req, 'body'), req.user!.id));
  };

  deactivate = async (req: Request, res: Response) => {
    await this.service.deactivate(input<IdParams>(req, 'params').id, req.user!.id);
    noContent(res);
  };

  resetPassword = async (req: Request, res: Response) => {
    ok(res, await this.service.resetPassword(input<IdParams>(req, 'params').id));
  };

  setMyAvailability = async (req: Request, res: Response) => {
    ok(res, await this.service.setAvailability(req.user!.id, input<AvailabilityDto>(req, 'body')));
  };
}
