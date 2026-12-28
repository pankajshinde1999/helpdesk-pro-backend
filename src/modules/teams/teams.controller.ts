import type { Request, Response } from 'express';
import { created, noContent, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import { env } from '#config/env.js';
import type { TeamsService } from './teams.service.js';
import type { CreateTeamDto, TeamListQuery, UpdateTeamDto } from './teams.schema.js';

type IdParams = { id: string };

export class TeamsController {
  constructor(private readonly service: TeamsService) {}

  list = async (req: Request, res: Response) => {
    ok(res, await this.service.list(input<TeamListQuery>(req, 'query')));
  };

  get = async (req: Request, res: Response) => {
    ok(res, await this.service.get(input<IdParams>(req, 'params').id));
  };

  create = async (req: Request, res: Response) => {
    const team = await this.service.create(input<CreateTeamDto>(req, 'body'));
    created(res, team, `${env.API_PREFIX}/admin/teams/${team.id}`);
  };

  update = async (req: Request, res: Response) => {
    ok(res, await this.service.update(input<IdParams>(req, 'params').id, input<UpdateTeamDto>(req, 'body')));
  };

  deactivate = async (req: Request, res: Response) => {
    await this.service.deactivate(input<IdParams>(req, 'params').id);
    noContent(res);
  };
}
