import { env } from '#config/env.js';
import { logger } from '#shared/logger/logger.js';
import type { TicketRepository } from '#modules/tickets/ticket.repository.js';
import type { TicketService } from '#modules/tickets/ticket.service.js';
import type { NotificationService } from '#modules/notifications/notification.service.js';

/** Hourly: RESOLVED tickets with no reply for AUTO_CLOSE_HOURS become CLOSED (read-only, BR-11). */
export class AutoCloseJob {
  constructor(
    private readonly tickets: TicketRepository,
    private readonly ticketService: TicketService,
    private readonly notifications: NotificationService,
  ) {}

  async run(now = new Date()) {
    const before = new Date(now.getTime() - env.AUTO_CLOSE_HOURS * 3_600_000);
    const candidates = await this.tickets.findAutoCloseCandidates(before);
    let closed = 0;
    for (const t of candidates) {
      try {
        await this.ticketService.applyStatus('system', t, 'CLOSED', `Closed automatically after ${env.AUTO_CLOSE_HOURS} hours without a reply`);
        this.notifications.notify([t.customerId], {
          type: 'TICKET_CLOSED',
          title: `${t.ticketNo} was closed`,
          body: 'Open a new ticket if you still need help.',
          ticket: this.ticketService.ref(t),
        });
        closed++;
      } catch (err) {
        logger.warn({ err, ticketNo: t.ticketNo }, 'job.auto_close_failed');
      }
    }
    if (closed) logger.info({ closed }, 'job.auto_close');
    return { closed };
  }
}
