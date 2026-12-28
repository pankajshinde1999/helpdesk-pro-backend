/** Room name helpers (requirements §5.2). */
export const rooms = {
  user: (id: string) => `user:${id}`,
  team: (id: string) => `team:${id}`,
  ticket: (id: string) => `ticket:${id}`,
  /** Staff viewing the ticket — internal notes go here only (never joined by customers). */
  ticketAgents: (id: string) => `ticket:${id}:agents`,
  admins: 'admins',
} as const;
