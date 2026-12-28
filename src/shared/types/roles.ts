export const ROLES = ['ADMIN', 'AGENT', 'CUSTOMER'] as const;
export type Role = (typeof ROLES)[number];

export const AVAILABILITY = ['ONLINE', 'AWAY', 'OFFLINE'] as const;
export type Availability = (typeof AVAILABILITY)[number];

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const CATEGORIES = ['BILLING', 'TECHNICAL', 'ACCOUNT', 'FEATURE_REQUEST', 'OTHER'] as const;
export type Category = (typeof CATEGORIES)[number];

export const ASSIGNMENT_STRATEGIES = ['ROUND_ROBIN', 'LEAST_LOADED', 'MANUAL'] as const;
export type AssignmentStrategy = (typeof ASSIGNMENT_STRATEGIES)[number];

export const TICKET_STATUSES = ['NEW', 'OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED', 'CLOSED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** Statuses in which a ticket is still being worked. */
export const ACTIVE_STATUSES: TicketStatus[] = ['NEW', 'OPEN', 'PENDING', 'ON_HOLD'];

export const MESSAGE_TYPES = ['PUBLIC_REPLY', 'INTERNAL_NOTE', 'SYSTEM'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];
