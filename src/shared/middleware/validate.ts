import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';
import { ValidationError } from '#shared/errors/app-error.js';

interface Schemas {
  body?: ZodType;
  params?: ZodType;
  query?: ZodType;
}

/** Express 5 makes `req.query` read-only, so validated values go into `req.validated`. */
export const validate =
  (schemas: Schemas): RequestHandler =>
  (req, _res, next) => {
    const out: Record<string, unknown> = {};
    const errors: { field: string; message: string }[] = [];

    for (const key of ['body', 'params', 'query'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key] ?? {});
      if (result.success) out[key] = result.data;
      else errors.push(...result.error.issues.map((i) => ({ field: i.path.join('.') || key, message: i.message })));
    }

    if (errors.length) return next(new ValidationError(errors));
    req.validated = out;
    next();
  };

/** Typed helper for controllers */
export const input = <T>(req: Express.Request, key: 'body' | 'params' | 'query') => req.validated?.[key] as T;
