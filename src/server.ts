import { createServer } from 'node:http';
import { env } from '#config/env.js';
import { logger, startupLogger } from '#shared/logger/logger.js';
import { buildContainer } from './container.js';
import { createApp } from './app.js';

const container = await buildContainer(); // top-level await (ESM)
const app = createApp(container);

// One HTTP server for REST and Socket.IO.
const server = createServer(app);
container.startRealtime(server);
server.listen(env.PORT, () => startupLogger.info(`Server running on http://localhost:${env.PORT}`));

let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down gracefully');
  // dispose() closes sockets first (otherwise server.close waits for them), then Mongo.
  void container.dispose().finally(() => server.close(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => {
  logger.fatal({ err }, 'unhandledRejection');
  shutdown('unhandledRejection');
});
