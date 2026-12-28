import type { RequestHandler } from 'express';
import { verifyAccessToken } from '#shared/security/jwt.js';
import { UnauthorizedError } from '#shared/errors/app-error.js';

export const authenticate: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new UnauthorizedError());
  try {
    const p = verifyAccessToken(header.slice(7));
    req.user = {
      id: p.sub,
      email: p.email,
      fullName: p.name,
      roles: p.roles,
      teamIds: p.teamIds ?? [],
      permissions: p.permissions ?? [],
    };
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired token'));
  }
};
