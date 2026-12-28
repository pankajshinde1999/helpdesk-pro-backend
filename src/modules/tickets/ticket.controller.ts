import type { Request, Response } from 'express';
import { created, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import { discardUploads, toStoredAttachments } from '#shared/upload/attachments.js';
import { env } from '#config/env.js';
import type { TicketService } from './ticket.service.js';
import type { AssignDto, CreateTicketDto, CsatDto, PriorityDto, StatusDto, TagsDto, TicketListQuery } from './ticket.schema.js';

type NoParams = { ticketNo: string };
const no = (req: Request) => input<NoParams>(req, 'params').ticketNo;

export class TicketController {
  constructor(private readonly service: TicketService) {}

  list = async (req: Request, res: Response) => {
    const r = await this.service.list(req.user!, input<TicketListQuery>(req, 'query'));
    ok(res, r.data, r.meta);
  };

  counts = async (req: Request, res: Response) => {
    ok(res, await this.service.counts(req.user!));
  };

  get = async (req: Request, res: Response) => {
    ok(res, await this.service.get(req.user!, no(req)));
  };

  create = async (req: Request, res: Response) => {
    const files = req.files as Express.Multer.File[] | undefined;
    try {
      const t = await this.service.create(req.user!, input<CreateTicketDto>(req, 'body'), toStoredAttachments(files));
      created(res, t, `${env.API_PREFIX}/tickets/${t.ticketNo}`);
    } catch (err) {
      await discardUploads(files);
      throw err;
    }
  };

  status = async (req: Request, res: Response) => {
    ok(res, await this.service.changeStatus(req.user!, no(req), input<StatusDto>(req, 'body')));
  };

  priority = async (req: Request, res: Response) => {
    ok(res, await this.service.changePriority(req.user!, no(req), input<PriorityDto>(req, 'body')));
  };

  assign = async (req: Request, res: Response) => {
    ok(res, await this.service.assign(req.user!, no(req), input<AssignDto>(req, 'body')));
  };

  tags = async (req: Request, res: Response) => {
    ok(res, await this.service.setTags(req.user!, no(req), input<TagsDto>(req, 'body')));
  };

  csat = async (req: Request, res: Response) => {
    ok(res, await this.service.rate(req.user!, no(req), input<CsatDto>(req, 'body')));
  };

  reopen = async (req: Request, res: Response) => {
    ok(res, await this.service.reopen(req.user!, no(req)));
  };
}
