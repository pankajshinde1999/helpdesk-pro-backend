import type { Request, Response } from 'express';
import { created, noContent, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { KbService } from './kb.service.js';
import type { AdminListQuery, CreateArticleDto, PublicListQuery, UpdateArticleDto } from './kb.schema.js';

const slug = (req: Request) => input<{ slug: string }>(req, 'params').slug;
const id = (req: Request) => input<{ id: string }>(req, 'params').id;

export class KbController {
  constructor(private readonly service: KbService) {}

  publicList = async (req: Request, res: Response) => {
    const r = await this.service.publicList(input<PublicListQuery>(req, 'query'));
    ok(res, r.data, r.meta);
  };

  publicGet = async (req: Request, res: Response) => {
    ok(res, await this.service.publicGet(slug(req)));
  };

  feedback = async (req: Request, res: Response) => {
    ok(res, await this.service.feedback(slug(req), input<{ helpful: boolean }>(req, 'body').helpful));
  };

  suggest = async (req: Request, res: Response) => {
    ok(res, await this.service.suggest(input<{ subject: string }>(req, 'query').subject));
  };

  adminList = async (req: Request, res: Response) => {
    const r = await this.service.adminList(req.user!, input<AdminListQuery>(req, 'query'));
    ok(res, r.data, r.meta);
  };

  adminGet = async (req: Request, res: Response) => {
    ok(res, await this.service.adminGet(req.user!, id(req)));
  };

  create = async (req: Request, res: Response) => {
    created(res, await this.service.create(req.user!, input<CreateArticleDto>(req, 'body')));
  };

  update = async (req: Request, res: Response) => {
    ok(res, await this.service.update(req.user!, id(req), input<UpdateArticleDto>(req, 'body')));
  };

  remove = async (req: Request, res: Response) => {
    await this.service.remove(req.user!, id(req));
    noContent(res);
  };
}
