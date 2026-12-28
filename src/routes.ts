import { Router } from 'express';
import type { Container } from './container.js';
import { authRoutes } from '#modules/auth/auth.routes.js';
import { agentAdminRoutes, meRoutes } from '#modules/users/users.routes.js';
import { teamAdminRoutes } from '#modules/teams/teams.routes.js';
import { slaAdminRoutes } from '#modules/sla/sla.routes.js';
import { ticketRoutes } from '#modules/tickets/ticket.routes.js';
import { attachmentRoutes } from '#modules/messages/attachment.routes.js';
import { directoryRoutes } from '#modules/directory/directory.routes.js';
import { notificationRoutes } from '#modules/notifications/notification.routes.js';
import { cannedRoutes } from '#modules/canned/canned.routes.js';
import { kbAdminRoutes, kbPublicRoutes } from '#modules/kb/kb.routes.js';
import { reportsRoutes } from '#modules/reports/reports.routes.js';
import { activityRoutes } from '#modules/activity/activity.routes.js';

export function buildRouter(c: Container) {
  const r = Router();
  r.use('/auth', authRoutes(c.authController));
  r.use('/me', meRoutes(c.usersController));
  r.use('/admin/teams', teamAdminRoutes(c.teamsController));
  r.use('/admin/agents', agentAdminRoutes(c.usersController));
  r.use('/admin/sla-policies', slaAdminRoutes(c.slaController));
  r.use('/tickets', ticketRoutes(c.ticketController, c.messageController));
  r.use('/attachments', attachmentRoutes(c.messageController));
  r.use('/directory', directoryRoutes(c.directoryController));
  r.use('/notifications', notificationRoutes(c.notificationController));
  r.use('/canned', cannedRoutes(c.cannedController));
  r.use('/kb', kbPublicRoutes(c.kbController));
  r.use('/admin/kb', kbAdminRoutes(c.kbController));
  r.use('/activity', activityRoutes(c.activity));
  r.use('/reports', reportsRoutes(c.reportsController));
  return r;
}
