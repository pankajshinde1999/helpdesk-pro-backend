# HelpDesk Pro — Socket.IO events

Connect to the API origin with path `/socket.io` (`SOCKET_PATH`) and the **same access token** as REST:

```ts
io(API_ORIGIN, { path: '/socket.io', auth: { token: accessToken }, transports: ['websocket'] });
```

Handshake errors (`connect_error`): `UNAUTHORIZED` (missing/invalid token) · `TOKEN_EXPIRED` (refresh via REST, then reconnect).
Sockets only **push** events and carry ephemeral signals (typing, presence). Every mutation goes through REST.

## Rooms

| Room | Joined by | Used for |
|------|-----------|----------|
| `user:<id>` | every socket of the user (automatic) | notifications, "assigned to you", own-ticket updates (customers) |
| `team:<id>` | staff of the team (automatic) | new tickets, ticket updates, SLA events, presence |
| `admins` | admins (automatic) | everything staff-wide, `dashboard:refresh` |
| `ticket:<id>` | after `ticket:join` passes the visibility check | public messages, typing, status changes, read receipts |
| `ticket:<id>:agents` | staff after `ticket:join` | internal notes (customers never join it) |

## Client → server

| Event | Payload | Notes |
|-------|---------|-------|
| `ticket:join` (ack) | `ticketId` | ack `{ ok: true }` or `{ ok: false, error: 'NOT_FOUND' \| 'INVALID' }` (BR-09) |
| `ticket:leave` | `ticketId` | |
| `typing` | `{ ticketId, isTyping }` | Zod-validated; only relayed to a joined ticket; ≤ 10 per 5 s per socket (client throttles to 1 / 2 s) |
| `presence:set` | `'ONLINE' \| 'AWAY'` | staff only |

## Server → client

| Event | Payload | Sent to |
|-------|---------|---------|
| `ticket:created` | `TicketSummary` | `team:<id>`, `admins` |
| `ticket:updated` | `{ ticketId, ticketNo, changes: { status?, priority?, assigneeId?, teamId?, tags?, lastMessageAt? }, by }` | team, admins, `ticket:<id>`, `user:<customer>` |
| `ticket:assigned` | `TicketSummary` | `user:<assignee>` |
| `message:new` | `Message` | public → `ticket:<id>` (staff copy includes `readBy`); internal note → `ticket:<id>:agents` only |
| `message:read` | `{ ticketId, messageId, userId }` | `ticket:<id>` |
| `typing` | `{ ticketId, userId, name, isTyping, isAgent }` | `ticket:<id>` except the sender |
| `presence:changed` | `{ userId, availability }` | the user's teams, `admins`, the user |
| `sla:warning` / `sla:breached` | `{ ticketId, ticketNo, kind: 'FIRST_RESPONSE' \| 'RESOLUTION', dueAt }` | team, admins, `ticket:<id>:agents` |
| `notification:new` | `Notification` | `user:<id>` |
| `dashboard:refresh` | — | `admins`, at most once per 5 s |
| `activity:new` | `{ id, type, ticketNo, teamId, actor, detail, at }` | `admins`, `team:<id>` (live activity feed) |

## Presence

First staff socket → `ONLINE` (a manual `AWAY` is kept); last socket closed → `OFFLINE` after a 30 s grace period.
State is in memory (one API instance). Multi-instance presence (Mongo `presence` collection + `@socket.io/mongo-adapter`) is a stretch goal.

## Jobs (`RUN_JOBS=true` on one instance)

| Job | Schedule | Effect |
|-----|----------|--------|
| SLA scan | `SLA_SCAN_CRON` (every minute) | flags breaches once, `sla:breached` + SYSTEM message + notification; `sla:warning` once per target at `SLA_WARNING_PCT`; URGENT breach → team lead + admins (BR-06/07) |
| Auto-close | hourly (`:05`) | RESOLVED for `AUTO_CLOSE_HOURS` → CLOSED, customer notified |
