import { Router } from 'express';
import { authenticate } from '#shared/middleware/authenticate.js';
import { requireRoles } from '#shared/middleware/authorize.js';
import { validate } from '#shared/middleware/validate.js';
import { attachmentsUpload } from '#shared/upload/attachments.js';
import type { MessageController } from '#modules/messages/message.controller.js';
import { listMessagesQuerySchema, markReadSchema, postMessageSchema } from '#modules/messages/message.schema.js';
import type { TicketController } from './ticket.controller.js';
import { assignSchema, createTicketSchema, csatSchema, prioritySchema, statusSchema, tagsSchema, ticketListQuerySchema, ticketNoParam } from './ticket.schema.js';

const staff = requireRoles('AGENT', 'ADMIN');
const p = { params: ticketNoParam };

/** /tickets — visibility is enforced per ticket in the service (BR-09). */
export const ticketRoutes = (c: TicketController, m: MessageController) =>
  Router()
    .use(authenticate)
    .get('/', validate({ query: ticketListQuerySchema }), c.list)
    .get('/counts', staff, c.counts)
    .post('/', attachmentsUpload, validate({ body: createTicketSchema }), c.create)
    .get('/:ticketNo', validate(p), c.get)
    .patch('/:ticketNo/status', staff, validate({ ...p, body: statusSchema }), c.status)
    .patch('/:ticketNo/priority', staff, validate({ ...p, body: prioritySchema }), c.priority)
    .patch('/:ticketNo/assign', staff, validate({ ...p, body: assignSchema }), c.assign)
    .patch('/:ticketNo/tags', staff, validate({ ...p, body: tagsSchema }), c.tags)
    .post('/:ticketNo/reopen', requireRoles('CUSTOMER'), validate(p), c.reopen)
    .post('/:ticketNo/csat', requireRoles('CUSTOMER'), validate({ ...p, body: csatSchema }), c.csat)
    // Messages (nested resource)
    .get('/:ticketNo/messages', validate({ ...p, query: listMessagesQuerySchema }), m.list)
    .post('/:ticketNo/messages', attachmentsUpload, validate({ ...p, body: postMessageSchema }), m.create)
    .post('/:ticketNo/messages/read', validate({ ...p, body: markReadSchema }), m.markRead);
