import { UserModel } from '#modules/users/user.model.js';
import { TeamModel } from '#modules/teams/team.model.js';
import { toObjectId } from '#shared/validation/common.js';
import type { Role } from '#shared/types/roles.js';
import { RefreshTokenModel } from './refresh-token.model.js';
import type { AuthUserRecord, IAuthRepository, SessionMeta, StoredRefreshToken, UserClaims, UserProfile } from './auth.types.js';

/** Roles → permissions. Embedded into the access token so no DB lookup is needed per request. */
const ROLE_PERMISSIONS: Record<Role, string[]> = {
  ADMIN: ['team:manage', 'agent:manage', 'sla:manage', 'ticket:read:all', 'report:read:all', 'kb:manage', 'canned:manage:global'],
  AGENT: ['ticket:read:team', 'ticket:reply', 'ticket:note', 'kb:draft', 'canned:manage:team'],
  CUSTOMER: ['ticket:create:own', 'ticket:read:own'],
};

const toRecord = (u: { _id: unknown; fullName: string; email: string; passwordHash: string; isActive: boolean }): AuthUserRecord => ({
  id: String(u._id),
  fullName: u.fullName,
  email: u.email,
  passwordHash: u.passwordHash,
  isActive: u.isActive,
});

export class AuthRepository implements IAuthRepository {
  async findByEmail(email: string) {
    const u = await UserModel.findOne({ email }).select('+passwordHash fullName email isActive').lean();
    return u ? toRecord(u) : null;
  }

  async findById(id: string) {
    const u = await UserModel.findById(id).select('+passwordHash fullName email isActive').lean();
    return u ? toRecord(u) : null;
  }

  async createUser(
    data: { fullName: string; email: string; phone?: string; organization?: string; passwordHash: string },
    role: Role,
  ) {
    const doc = await UserModel.create({ ...data, roles: [role], teamIds: [], availability: 'OFFLINE', isActive: true });
    return String(doc._id);
  }

  async getClaims(userId: string): Promise<UserClaims> {
    const u = await UserModel.findById(userId).select('roles teamIds').lean();
    const roles = (u?.roles ?? []) as Role[];
    return {
      roles,
      permissions: [...new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []))],
      teamIds: (u?.teamIds ?? []).map(String),
    };
  }

  async getProfile(userId: string): Promise<UserProfile | null> {
    const u = await UserModel.findById(userId).lean();
    if (!u) return null;
    const [ledTeams, teams] = await Promise.all([
      TeamModel.find({ leadId: u._id, isActive: true }).select('_id').lean(),
      TeamModel.find({ _id: { $in: u.teamIds }, isActive: true }).select('_id name').sort({ name: 1 }).lean(),
    ]);
    return {
      id: String(u._id),
      fullName: u.fullName,
      email: u.email,
      roles: u.roles,
      permissions: [...new Set(u.roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []))],
      teamIds: u.teamIds.map(String),
      availability: u.availability,
      organization: u.organization,
      leadOfTeamIds: ledTeams.map((t) => String(t._id)),
      teams: teams.map((t) => ({ id: String(t._id), name: t.name })),
    };
  }

  async updatePassword(userId: string, passwordHash: string) {
    await UserModel.updateOne({ _id: toObjectId(userId) }, { $set: { passwordHash } });
  }

  async touchLastLogin(userId: string) {
    await UserModel.updateOne({ _id: toObjectId(userId) }, { $set: { lastLoginAt: new Date() } });
  }

  async saveRefreshToken(t: { userId: string; tokenHash: string; expiresAt: Date } & SessionMeta) {
    await RefreshTokenModel.create({
      userId: toObjectId(t.userId),
      tokenHash: t.tokenHash,
      expiresAt: t.expiresAt,
      ip: t.ip,
      userAgent: t.userAgent?.slice(0, 255),
    });
  }

  async findRefreshToken(tokenHash: string): Promise<StoredRefreshToken | null> {
    const t = await RefreshTokenModel.findOne({ tokenHash }).lean();
    return t ? { id: String(t._id), userId: String(t.userId), expiresAt: t.expiresAt, revokedAt: t.revokedAt } : null;
  }

  async revokeRefreshToken(id: string) {
    await RefreshTokenModel.updateOne({ _id: toObjectId(id), revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  async revokeByHash(tokenHash: string) {
    await RefreshTokenModel.updateOne({ tokenHash, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  async revokeAllForUser(userId: string) {
    await RefreshTokenModel.updateMany({ userId: toObjectId(userId), revokedAt: null }, { $set: { revokedAt: new Date() } });
  }
}
