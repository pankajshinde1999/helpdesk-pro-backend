// db/02-collections.js
db = db.getSiblingDB('helpdesk_db');

const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
const STATUSES = ['NEW', 'OPEN', 'PENDING', 'ON_HOLD', 'RESOLVED', 'CLOSED'];

db.createCollection('users', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['fullName', 'email', 'passwordHash', 'roles', 'isActive', 'createdAt'],
  properties: {
    fullName: { bsonType: 'string', minLength: 2, maxLength: 100 },
    email: { bsonType: 'string' },
    passwordHash: { bsonType: 'string' },
    roles: { bsonType: 'array', minItems: 1, items: { enum: ['ADMIN', 'AGENT', 'CUSTOMER'] } },
    teamIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
    availability: { enum: ['ONLINE', 'AWAY', 'OFFLINE'] },
    maxOpenTickets: { bsonType: 'int', minimum: 1, maximum: 200 },
    organization: { bsonType: 'string' },
    isActive: { bsonType: 'bool' },
  },
} } });

db.createCollection('refresh_tokens');

db.createCollection('teams', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['name', 'slug', 'categories', 'isActive'],
  properties: {
    name: { bsonType: 'string' }, slug: { bsonType: 'string' },
    leadId: { bsonType: ['objectId', 'null'] },
    categories: { bsonType: 'array', items: { bsonType: 'string' } },   // ticket categories routed to this team
    assignmentStrategy: { enum: ['ROUND_ROBIN', 'LEAST_LOADED', 'MANUAL'] },
    lastAssignedIndex: { bsonType: 'int' },
    isActive: { bsonType: 'bool' },
  },
} } });

db.createCollection('sla_policies', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['priority', 'firstResponseMinutes', 'resolutionMinutes', 'businessHoursOnly', 'isActive'],
  properties: {
    priority: { enum: PRIORITIES },
    firstResponseMinutes: { bsonType: 'int', minimum: 5 },
    resolutionMinutes: { bsonType: 'int', minimum: 15 },
    businessHoursOnly: { bsonType: 'bool' },
    isActive: { bsonType: 'bool' },
  },
} } });

db.createCollection('tickets', { validator: { $jsonSchema: {
  bsonType: 'object',
  required: ['ticketNo', 'subject', 'description', 'customerId', 'category', 'priority', 'status', 'channel', 'sla', 'createdAt'],
  properties: {
    ticketNo: { bsonType: 'string', pattern: '^HD-[0-9]{6}$' },
    subject: { bsonType: 'string', minLength: 5, maxLength: 200 },
    description: { bsonType: 'string', minLength: 10, maxLength: 10000 },
    customerId: { bsonType: 'objectId' },
    category: { enum: ['BILLING', 'TECHNICAL', 'ACCOUNT', 'FEATURE_REQUEST', 'OTHER'] },
    priority: { enum: PRIORITIES },
    status: { enum: STATUSES },
    channel: { enum: ['WEB', 'EMAIL', 'CHAT'] },
    teamId: { bsonType: ['objectId', 'null'] },
    assigneeId: { bsonType: ['objectId', 'null'] },
    tags: { bsonType: 'array', maxItems: 10, items: { bsonType: 'string' } },
    sla: { bsonType: 'object', required: ['firstResponseDueAt', 'resolutionDueAt'], properties: {
      firstResponseDueAt: { bsonType: 'date' }, resolutionDueAt: { bsonType: 'date' },
      firstRespondedAt: { bsonType: ['date', 'null'] }, resolvedAt: { bsonType: ['date', 'null'] },
      firstResponseBreached: { bsonType: 'bool' }, resolutionBreached: { bsonType: 'bool' },
      pausedAt: { bsonType: ['date', 'null'] }, pausedMinutes: { bsonType: 'int', minimum: 0 },
    } },
    satisfaction: { bsonType: ['object', 'null'], properties: { rating: { bsonType: 'int', minimum: 1, maximum: 5 } } },
    messageCount: { bsonType: 'int', minimum: 0 },
  },
} } });

db.createCollection('ticket_messages', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['ticketId', 'type', 'body', 'createdAt'],
  properties: {
    ticketId: { bsonType: 'objectId' },
    authorId: { bsonType: ['objectId', 'null'] },             // null for SYSTEM messages
    authorRole: { enum: ['ADMIN', 'AGENT', 'CUSTOMER', 'SYSTEM'] },
    type: { enum: ['PUBLIC_REPLY', 'INTERNAL_NOTE', 'SYSTEM'] },
    body: { bsonType: 'string', minLength: 1, maxLength: 20000 },
    attachments: { bsonType: 'array', maxItems: 5, items: { bsonType: 'object', required: ['storedName', 'mimeType', 'sizeBytes'],
      properties: { sizeBytes: { bsonType: 'int', maximum: 5242880 } } } },
  },
} } });

db.createCollection('canned_responses');
db.createCollection('kb_articles', { validator: { $jsonSchema: {
  bsonType: 'object', required: ['title', 'slug', 'body', 'status', 'createdAt'],
  properties: { status: { enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'] }, title: { bsonType: 'string', minLength: 5 } },
} } });
db.createCollection('notifications');
db.createCollection('counters');

// CAPPED collection: max 5 MB or 5000 documents, whichever is reached first. Insertion order is preserved.
db.createCollection('activity_feed', { capped: true, size: 5 * 1024 * 1024, max: 5000 });
