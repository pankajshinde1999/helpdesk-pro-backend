// db/03-indexes.js
db = db.getSiblingDB('helpdesk_db');

db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ teamIds: 1, availability: 1 }); // roles is also an array: MongoDB cannot index two arrays together
db.refresh_tokens.createIndex({ tokenHash: 1 }, { unique: true });
db.refresh_tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

db.teams.createIndex({ slug: 1 }, { unique: true });
db.teams.createIndex({ categories: 1 });
db.sla_policies.createIndex({ priority: 1 }, { unique: true });

// Tickets — designed around the agent inbox queries
db.tickets.createIndex({ ticketNo: 1 }, { unique: true });
db.tickets.createIndex({ assigneeId: 1, status: 1, lastMessageAt: -1 });           // "My open tickets"
db.tickets.createIndex({ teamId: 1, status: 1, priority: 1, createdAt: 1 });        // team queue
db.tickets.createIndex({ customerId: 1, createdAt: -1 });                            // customer portal
db.tickets.createIndex({ status: 1, updatedAt: -1 });
db.tickets.createIndex({ tags: 1 });
db.tickets.createIndex({ subject: 'text', description: 'text', tags: 'text' }, { name: 'ticket_text', weights: { subject: 5, tags: 3, description: 1 } });
// Partial indexes used by the SLA scanner: only tickets that can still breach are indexed
db.tickets.createIndex(
  { 'sla.firstResponseDueAt': 1 },
  { name: 'sla_first_response_scan', partialFilterExpression: { 'sla.firstRespondedAt': null, 'sla.firstResponseBreached': false } },
);
db.tickets.createIndex(
  { 'sla.resolutionDueAt': 1 },
  { name: 'sla_resolution_scan', partialFilterExpression: { 'sla.resolvedAt': null, 'sla.resolutionBreached': false } },
);

db.ticket_messages.createIndex({ ticketId: 1, createdAt: 1 });
db.ticket_messages.createIndex({ authorId: 1, createdAt: -1 });

db.canned_responses.createIndex({ teamId: 1, title: 1 });
db.kb_articles.createIndex({ slug: 1 }, { unique: true });
db.kb_articles.createIndex({ title: 'text', body: 'text', tags: 'text' }, { weights: { title: 10, tags: 5, body: 1 } });
db.kb_articles.createIndex({ status: 1, category: 1 });

db.notifications.createIndex({ userId: 1, isRead: 1, createdAt: -1 });
db.notifications.createIndex({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });
