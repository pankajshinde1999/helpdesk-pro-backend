import type { Request, Response } from 'express';
import { created, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import { discardUploads, storedPath, toStoredAttachments } from '#shared/upload/attachments.js';
import type { MessageService } from './message.service.js';
import type { ListMessagesQuery, MarkReadDto, PostMessageDto } from './message.schema.js';

const no = (req: Request) => input<{ ticketNo: string }>(req, 'params').ticketNo;

export class MessageController {
  constructor(private readonly service: MessageService) {}

  list = async (req: Request, res: Response) => {
    ok(res, await this.service.list(req.user!, no(req), input<ListMessagesQuery>(req, 'query')));
  };

  create = async (req: Request, res: Response) => {
    const files = req.files as Express.Multer.File[] | undefined;
    try {
      created(res, await this.service.create(req.user!, no(req), input<PostMessageDto>(req, 'body'), toStoredAttachments(files)));
    } catch (err) {
      await discardUploads(files);
      throw err;
    }
  };

  markRead = async (req: Request, res: Response) => {
    ok(res, await this.service.markRead(req.user!, no(req), input<MarkReadDto>(req, 'body')));
  };

  /** GET /attachments/:storedName — always served as a download, never rendered inline. */
  download = async (req: Request, res: Response) => {
    const a = await this.service.resolveAttachment(req.user!, input<{ storedName: string }>(req, 'params').storedName);
    res.setHeader('Content-Type', a.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(storedPath(a.storedName), a.originalName);
  };
}
