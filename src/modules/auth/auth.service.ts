import { BusinessRuleError, ConflictError, NotFoundError, UnauthorizedError } from '#shared/errors/app-error.js';
import { hashPassword, verifyPassword } from '#shared/security/password.js';
import { hashToken, newRefreshToken, signAccessToken } from '#shared/security/jwt.js';
import { logger } from '#shared/logger/logger.js';
import type { Role } from '#shared/types/roles.js';
import { env } from '#config/env.js';
import type { ChangePasswordDto, LoginDto, RegisterDto } from './auth.schema.js';
import type { AuthUserRecord, IAuthRepository, SessionMeta } from './auth.types.js';

export class AuthService {
  constructor(private readonly repo: IAuthRepository) {}

  async register(dto: RegisterDto, defaultRole: Role) {
    if (await this.repo.findByEmail(dto.email)) throw new ConflictError('Email already registered');
    const { password, ...rest } = dto;
    const id = await this.repo.createUser({ ...rest, passwordHash: await hashPassword(password) }, defaultRole);
    logger.info({ userId: id }, 'user.registered');
    return { id };
  }

  async login(dto: LoginDto, meta: SessionMeta) {
    const user = await this.repo.findByEmail(dto.email);
    // Same message for every failure → no user enumeration
    if (!user || !user.isActive || !(await verifyPassword(dto.password, user.passwordHash))) {
      throw new UnauthorizedError('Invalid email or password');
    }
    await this.repo.touchLastLogin(user.id);
    logger.info({ userId: user.id }, 'auth.login');
    return this.issueTokens(user, meta);
  }

  async refresh(rawToken: string | undefined, meta: SessionMeta) {
    if (!rawToken) throw new UnauthorizedError('No refresh token');
    const stored = await this.repo.findRefreshToken(hashToken(rawToken));
    if (!stored || stored.expiresAt < new Date()) throw new UnauthorizedError('Session expired');
    if (stored.revokedAt) {
      // Reuse of a rotated token = likely theft → revoke all sessions of this user
      await this.repo.revokeAllForUser(stored.userId);
      logger.warn({ userId: stored.userId }, 'auth.refresh_token_reuse');
      throw new UnauthorizedError('Session revoked');
    }
    await this.repo.revokeRefreshToken(stored.id);
    const user = await this.repo.findById(stored.userId);
    if (!user?.isActive) throw new UnauthorizedError();
    return this.issueTokens(user, meta);
  }

  logout(rawToken?: string) {
    return rawToken ? this.repo.revokeByHash(hashToken(rawToken)) : Promise.resolve();
  }

  async me(userId: string) {
    const profile = await this.repo.getProfile(userId);
    if (!profile) throw new NotFoundError('User');
    return profile;
  }

  /** Changes the password, revokes every session, then issues a fresh one for the caller. */
  async changePassword(userId: string, dto: ChangePasswordDto, meta: SessionMeta) {
    const user = await this.repo.findById(userId);
    if (!user?.isActive) throw new UnauthorizedError();
    if (!(await verifyPassword(dto.currentPassword, user.passwordHash))) {
      throw new BusinessRuleError('Current password is incorrect', [{ field: 'currentPassword', message: 'Incorrect password' }]);
    }
    await this.repo.updatePassword(userId, await hashPassword(dto.newPassword));
    await this.repo.revokeAllForUser(userId);
    logger.info({ userId }, 'auth.password_changed');
    return this.issueTokens(user, meta);
  }

  private async issueTokens(user: AuthUserRecord, meta: SessionMeta) {
    const { roles, permissions, teamIds } = await this.repo.getClaims(user.id);
    const accessToken = signAccessToken({ sub: user.id, email: user.email, name: user.fullName, roles, teamIds, permissions });
    const refreshToken = newRefreshToken();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 86_400_000);
    await this.repo.saveRefreshToken({ userId: user.id, tokenHash: hashToken(refreshToken), expiresAt, ...meta });
    const profile = await this.repo.getProfile(user.id);
    return { accessToken, refreshToken, refreshExpiresAt: expiresAt, user: profile! };
  }
}
