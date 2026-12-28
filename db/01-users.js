// db/01-users.js
db = db.getSiblingDB('helpdesk_db');
db.createUser({
  user: 'helpdesk_app', pwd: 'ChangeMe_123',
  roles: [{ role: 'readWrite', db: 'helpdesk_db' }],
});
// Change streams need the 'changeStream' + 'find' actions, which readWrite already includes for this DB.
