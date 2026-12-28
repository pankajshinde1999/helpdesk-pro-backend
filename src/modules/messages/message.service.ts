import { BusinessRuleError, ForbiddenError, NotFoundError } from '#shared/errors/app-error.js';
import { logger } from '#shared/logger/logger.js';
import { toObjectId } from '#shared/validation/common.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import type { TicketRepository } from '#modules/tickets/ticket.repository.js';
import { normalizeSla, preview, type TicketService } from '#modules/tickets/ticket.service.js';
import { canView, isAdmin, isStaff, type Viewer } from '#modules/tickets/ticket.policy.js';
import { statusAfterAgentReply, statusAfterCustomerReply } from '#modules/tickets/ticket.state.js';
import type { TicketDoc } from '#modules/tickets/ticket.model.js';
import type { TicketStatus } from '#shared/types/roles.js';
import * as sla from '#modules/sla/sla.calculator.js';
import type { RealtimeGateway } from '#realtime/realtime.gateway.js';
import type { NotificationService } from '#modules/notifications/notification.service.js';
import type { MessageDoc, StoredAttachment } from './message.model.js';
import type { MessageRepository } from './message.repository.js';
import type { ListMessagesQuery, MarkReadDto, PostMessageDto } from './message.schema.js';
import type { MessageDto } from './message.types.js';

export class MessageService {
  constructor(
    private readonly messages: MessageRepository,
    private readonly ticketRepo: TicketRepository,
    private readonly tickets: TicketService,
    private readonly users: UsersRepository,
    private readonly gateway: RealtimeGateway,
    private readonly notifications: NotificationService,
  ) {}

  async list(v: Viewer, ticketNo: string, q: ListMessagesQuery) {
    const t = await this.tickets.getVisibleDoc(v, ticketNo);
    const rows = await this.messages.listForTicket(t._id, {
      before: q.before ? new Date(q.before) : undefined,
      limit: q.limit,
      includeInternal: isStaff(v), // BR-09: customers never receive internal notes
    });
    return this.toDtos(rows, t, v);
  }

  async create(v: Viewer, ticketNo: string, dto: PostMessageDto, attachments: StoredAttachment[]): Promise<MessageDto> {
    const t = await this.tickets.getVisibleDoc(v, ticketNo);
    const staff = isStaff(v);
    if (t.status === 'CLOSED') throw new BusinessRuleError('This ticket is closed. Please open a new ticket.'); // BR-11
    if (!staff && dto.type === 'INTERNAL_NOTE') throw new ForbiddenError('Customers cannot write internal notes');
    if (!staff && dto.setStatus) throw new ForbiddenError('Customers cannot change the status');

    const now = new Date();
    const msg = await this.messages.create({
      ticketId: t._id,
      authorId: toObjectId(v.id),
      authorRole: isAdmin(v) ? 'ADMIN' : staff ? 'AGENT' : 'CUSTOMER',
      type: dto.type,
      body: dto.body,
      attachments,
    });

    let current: TicketDoc = t;
    if (dto.type === 'PUBLIC_REPLY') {
      let nextSla = normalizeSla(t.sla);
      let nextStatus: TicketStatus = t.status;
      if (staff) {
        nextSla = sla.markFirstResponse(nextSla, now); // BR-02 (internal notes never count)
        nextStatus = statusAfterAgentReply(t.status);
      }
      current =
        (await this.ticketRepo.update(
          t._id,
          {
            sla: nextSla,
            status: nextStatus,
            lastMessageAt: now,
            lastMessagePreview: preview(dto.body),
            lastMessageBy: staff ? 'AGENT' : 'CUSTOMER',
          },
          { messageCount: 1 },
        )) ?? t;
      if (nextStatus !== t.status) this.gateway.ticketUpdated(this.tickets.ref(current), { status: nextStatus }, v.id);

      // BR-04: a customer reply on PENDING / RESOLVED reopens the ticket.
      if (!staff) {
        const reopened = statusAfterCustomerReply(current.status);
        if (reopened !== current.status) {
          current = await this.tickets.applyStatus(
            'system',
            current,
            reopened,
            current.status === 'RESOLVED' ? 'Customer replied — ticket reopened' : 'Customer replied — ticket moved back to OPEN',
          );
        }
      }
    }
    await this.tickets.markRead(current, v.id, now); // the author has read everything up to their own message

    // "Send & Pending" / "Send & Resolve"
    if (staff && dto.setStatus && dto.setStatus !== current.status) {
      current = await this.tickets.applyStatus(v, current, dto.setStatus);
    }

    const [out] = await this.toDtos([msg], current, v);
    this.gateway.messageCreated(this.tickets.ref(current), { id: out!.id, type: out!.type }, out);
    if (dto.type === 'PUBLIC_REPLY') {
      const ref = this.tickets.ref(current);
      if (staff) {
        this.notifications.notify([current.customerId], { type: 'AGENT_REPLY', title: `New reply on ${current.ticketNo}`, body: preview(dto.body), ticket: ref });
      } else if (current.assigneeId) {
        this.notifications.notify([current.assigneeId], { type: 'CUSTOMER_REPLY', title: `${v.fullName} replied on ${current.ticketNo}`, body: preview(dto.body), ticket: ref });
      }
    }
    logger.info({ ticketNo, messageId: out!.id, type: dto.type, files: attachments.length }, 'message.created');
    return out!;
  }

  async markRead(v: Viewer, ticketNo: string, dto: MarkReadDto) {
    const t = await this.tickets.getVisibleDoc(v, ticketNo);
    const m = await this.messages.findById(dto.upToMessageId);
    if (!m || String(m.ticketId) !== String(t._id)) throw new NotFoundError('Message');
    if (!isStaff(v) && m.type === 'INTERNAL_NOTE') throw new NotFoundError('Message');
    const now = new Date();
    await Promise.all([this.messages.markReadUpTo(t._id, m.createdAt, v.id, now), this.tickets.markRead(t, v.id, now)]);
    const e = { messageId: String(m._id), userId: v.id };
    this.gateway.messageRead(this.tickets.ref(t), e);
    return { ticketId: String(t._id), ...e };
  }

  /** Authorises an attachment download: ticket participants only; notes' files are staff-only. */
  async resolveAttachment(v: Viewer, storedName: string) {
    const m = await this.messages.findByStoredName(storedName);
    if (!m) throw new NotFoundError('Attachment');
    const t = await this.ticketRepo.findById(String(m.ticketId));
    if (!t || !canView(v, t) || (m.type === 'INTERNAL_NOTE' && !isStaff(v))) throw new NotFoundError('Attachment');
    const a = m.attachments.find((x) => x.storedName === storedName)!;
    return { storedName: a.storedName, originalName: a.originalName || a.storedName, mimeType: a.mimeType };
  }

  private async toDtos(rows: MessageDoc[], t: TicketDoc, v: Viewer): Promise<MessageDto[]> {
    const staff = isStaff(v);
    const visible = staff ? rows : rows.filter((m) => m.type !== 'INTERNAL_NOTE');
    const people = await this.users.findManyByIds(visible.filter((m) => m.authorId).map((m) => String(m.authorId)));
    const names = new Map(people.map((p) => [String(p._id), p.fullName]));
    return visible.map((m) => ({
      id: String(m._id),
      ticketId: String(t._id),
      ticketNo: t.ticketNo,
      type: m.type,
      body: m.body,
      author:
        m.authorId && m.authorRole !== 'SYSTEM'
          ? { id: String(m.authorId), fullName: names.get(String(m.authorId)) ?? 'Unknown user', role: m.authorRole }
          : null,
      attachments: (m.attachments ?? []).map((a) => ({
        name: a.originalName || a.storedName,
        url: `/attachments/${a.storedName}`,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
      })),
      createdAt: new Date(m.createdAt).toISOString(),
      ...(staff && { readBy: (m.readBy ?? []).map((r) => ({ userId: String(r.userId), at: new Date(r.at).toISOString() })) }),
    }));
  }
}
