import jwt, { type SignOptions } from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '#config/env.js';
import type { Role } from '#shared/types/roles.js';

/** HelpDesk Pro includes `name` and `teamIds` so sockets can authorise without a DB lookup. */
export interface AccessPayload {
  sub: string;
  email: string;
  name: string;
  roles: Role[];
  teamIds: string[];
  permissions: string[];
}

export const signAccessToken = (p: AccessPayload) =>
  jwt.sign(p, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
    issuer: env.APP_NAME,
  });

export const verifyAccessToken = (token: string) =>
  jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: env.APP_NAME }) as AccessPayload & jwt.JwtPayload;

/** Refresh tokens are opaque random strings; only their SHA-256 hash is stored in the DB. */
export const newRefreshToken = () => crypto.randomBytes(48).toString('base64url');
export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
