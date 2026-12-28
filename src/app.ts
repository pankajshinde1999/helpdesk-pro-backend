import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import crypto from 'node:crypto';
import swaggerUi from 'swagger-ui-express';
import { readFileSync } from 'node:fs';
import YAML from 'yaml';
import { env, isProd } from '#config/env.js';
import { logger } from '#shared/logger/logger.js';
import { apiLimiter } from '#shared/middleware/rate-limit.js';
import { notFound } from '#shared/middleware/not-found.js';
import { errorHandler } from '#shared/middleware/error-handler.js';
import { buildRouter } from './routes.js';
import type { Container } from './container.js';

export function createApp(container: Container) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Nginx

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = (req.headers['x-request-id'] as string | undefined) ?? crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());
  app.use(env.API_PREFIX, apiLimiter);

  app.get(`${env.API_PREFIX}/health`, async (_req, res) => {
    const db = await container.healthCheck();
    res.status(db ? 200 : 503).json({
      success: db,
      data: { status: db ? 'ok' : 'degraded', db: db ? 'up' : 'down', sockets: container.socketCount(), uptime: Math.round(process.uptime()) },
    });
  });

  if (!isProd) {
    const spec = YAML.parse(readFileSync(new URL('./docs/openapi.yaml', import.meta.url), 'utf8'));
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec));
  }

  app.use(env.API_PREFIX, buildRouter(container));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
