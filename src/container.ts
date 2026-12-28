import type { Server as HttpServer } from 'node:http';
import mongoose from 'mongoose';
import { connectMongo, pingMongo } from '#db/mongo.js';
import { AuthRepository } from '#modules/auth/auth.repository.js';
import { AuthService } from '#modules/auth/auth.service.js';
import { AuthController } from '#modules/auth/auth.controller.js';
import { UsersRepository } from '#modules/users/users.repository.js';
import { UsersService } from '#modules/users/users.service.js';
import { UsersController } from '#modules/users/users.controller.js';
import { TeamsRepository } from '#modules/teams/teams.repository.js';
import { TeamsService } from '#modules/teams/teams.service.js';
import { TeamsController } from '#modules/teams/teams.controller.js';
import { SlaRepository } from '#modules/sla/sla.repository.js';
import { SlaService } from '#modules/sla/sla.service.js';
import { SlaController } from '#modules/sla/sla.controller.js';
import { businessCalendar } from '#config/business-hours.js';
import { SocketGateway } from '#realtime/realtime.gateway.js';
import { PresenceService } from '#realtime/presence.service.js';
import { createSocketServer } from '#realtime/socket.server.js';
import { NotificationRepository } from '#modules/notifications/notification.repository.js';
import { NotificationService } from '#modules/notifications/notification.service.js';
import { NotificationController } from '#modules/notifications/notification.controller.js';
import { CannedRepository } from '#modules/canned/canned.repository.js';
import { CannedService } from '#modules/canned/canned.service.js';
import { CannedController } from '#modules/canned/canned.controller.js';
import { KbRepository } from '#modules/kb/kb.repository.js';
import { KbService } from '#modules/kb/kb.service.js';
import { KbController } from '#modules/kb/kb.controller.js';
import { ReportsRepository } from '#modules/reports/reports.repository.js';
import { ReportsService } from '#modules/reports/reports.service.js';
import { ReportsController } from '#modules/reports/reports.controller.js';
import { SlaScanJob } from './jobs/sla-scan.job.js';
import { AutoCloseJob } from './jobs/auto-close.job.js';
import { startScheduler } from './jobs/scheduler.js';
import { ActivityService } from '#modules/activity/activity.service.js';
import { AssignmentRepository } from '#modules/assignment/assignment.repository.js';
import { AssignmentService } from '#modules/assignment/assignment.service.js';
import { TicketRepository } from '#modules/tickets/ticket.repository.js';
import { TicketService } from '#modules/tickets/ticket.service.js';
import { TicketController } from '#modules/tickets/ticket.controller.js';
import { MessageRepository } from '#modules/messages/message.repository.js';
import { MessageService } from '#modules/messages/message.service.js';
import { MessageController } from '#modules/messages/message.controller.js';
import { DirectoryService } from '#modules/directory/directory.service.js';
import { DirectoryController } from '#modules/directory/directory.controller.js';

/** Composition root — the only place that knows concrete classes. */
export async function buildContainer() {
  await connectMongo();

  // Repositories
  const authRepo = new AuthRepository();
  const usersRepo = new UsersRepository();
  const teamsRepo = new TeamsRepository();
  const slaRepo = new SlaRepository();
  const ticketRepo = new TicketRepository();
  const messageRepo = new MessageRepository();

  // Real-time: services depend on the RealtimeGateway port; the Socket.IO server attaches in startRealtime()
  const gateway = new SocketGateway();
  const presence = new PresenceService(usersRepo, gateway);
  const notifications = new NotificationService(new NotificationRepository(), gateway);

  // Services
  const authService = new AuthService(authRepo);
  const usersService = new UsersService(usersRepo, teamsRepo, authRepo, presence);
  const teamsService = new TeamsService(teamsRepo, usersRepo);
  const slaService = new SlaService(slaRepo);
  const activity = new ActivityService(teamsRepo);
  activity.onRecord((entry) => gateway.activity(entry));
  const kbService = new KbService(new KbRepository(), usersRepo);
  const assignment = new AssignmentService(new AssignmentRepository());
  const ticketService = new TicketService(ticketRepo, messageRepo, usersRepo, teamsRepo, slaRepo, assignment, activity, gateway, businessCalendar, notifications, (subject) =>
    kbService.suggest(subject),
  );
  const messageService = new MessageService(messageRepo, ticketRepo, ticketService, usersRepo, gateway, notifications);

  // Background jobs
  const slaScan = new SlaScanJob(ticketRepo, ticketService, teamsRepo, usersRepo, notifications, activity, gateway);
  const autoClose = new AutoCloseJob(ticketRepo, ticketService, notifications);
  let stopJobs: () => void = () => undefined;
  let closeSockets: () => Promise<void> = async () => undefined;

  return {
    authController: new AuthController(authService, 'CUSTOMER'),
    usersController: new UsersController(usersService),
    teamsController: new TeamsController(teamsService),
    slaController: new SlaController(slaService),
    ticketController: new TicketController(ticketService),
    messageController: new MessageController(messageService),
    directoryController: new DirectoryController(new DirectoryService(usersRepo, teamsRepo)),
    notificationController: new NotificationController(notifications),
    cannedController: new CannedController(new CannedService(new CannedRepository(), teamsRepo, usersRepo, ticketService)),
    kbController: new KbController(kbService),
    reportsController: new ReportsController(new ReportsService(new ReportsRepository(), teamsRepo, usersRepo)),
    activity,
    healthCheck: pingMongo,
    socketCount: () => gateway.connectedCount(),
    /** Attaches Socket.IO to the HTTP server and starts the scheduler (called by server.ts). */
    startRealtime(http: HttpServer) {
      const io = createSocketServer(http, { gateway, presence, tickets: ticketRepo });
      closeSockets = () => new Promise<void>((resolve) => void io.close(() => resolve()));
      stopJobs = startScheduler({ slaScan, autoClose }).stop;
    },
    async dispose() {
      stopJobs();
      presence.dispose();
      await closeSockets();
      await mongoose.disconnect();
    },
  };
}
export type Container = Awaited<ReturnType<typeof buildContainer>>;
