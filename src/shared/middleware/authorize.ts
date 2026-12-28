import type { RequestHandler } from 'express';
import { ForbiddenError, UnauthorizedError } from '#shared/errors/app-error.js';
import type { Role } from '#shared/types/roles.js';

/** Role-based: allow if the user has ANY of the roles. */
export const requireRoles =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!roles.some((r) => req.user!.roles.includes(r))) return next(new ForbiddenError());
    next();
  };

/** Permission-based: allow if the user has ALL listed permissions. */
export const requirePermissions =
  (...perms: string[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    if (!perms.every((p) => req.user!.permissions.includes(p))) return next(new ForbiddenError());
    next();
  };
