import 'express';
import type { Role } from './roles.js';

declare global {
  namespace Express {
    interface AuthUser {
      id: string;
      email: string;
      fullName: string;
      roles: Role[];
      teamIds: string[];
      permissions: string[];
    }
    interface Request {
      user?: AuthUser;
      validated?: { body?: unknown; params?: unknown; query?: unknown };
    }
  }
}
export {};
