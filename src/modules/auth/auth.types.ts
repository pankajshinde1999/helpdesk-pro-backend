import type { Availability, Role } from '#shared/types/roles.js';

export interface AuthUserRecord {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  isActive: boolean;
}

export interface UserClaims {
  roles: Role[];
  permissions: string[];
  teamIds: string[];
}

export interface StoredRefreshToken {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface SessionMeta {
  ip?: string;
  userAgent?: string;
}

/** Public profile returned by /auth/me and inside login responses. */
export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  roles: Role[];
  permissions: string[];
  teamIds: string[];
  availability: Availability;
  organization?: string;
  leadOfTeamIds: string[];
  teams: { id: string; name: string }[];
}

export interface IAuthRepository {
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  findById(id: string): Promise<AuthUserRecord | null>;
  createUser(data: { fullName: string; email: string; phone?: string; organization?: string; passwordHash: string }, role: Role): Promise<string>;
  getClaims(userId: string): Promise<UserClaims>;
  getProfile(userId: string): Promise<UserProfile | null>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  touchLastLogin(userId: string): Promise<void>;
  saveRefreshToken(t: { userId: string; tokenHash: string; expiresAt: Date } & SessionMeta): Promise<void>;
  findRefreshToken(tokenHash: string): Promise<StoredRefreshToken | null>;
  revokeRefreshToken(id: string): Promise<void>;
  revokeByHash(tokenHash: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
}
