import type { CookieOptions, Request, Response } from 'express';
import { env } from '#config/env.js';
import { created, noContent, ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import type { Role } from '#shared/types/roles.js';
import type { AuthService } from './auth.service.js';
import type { ChangePasswordDto, LoginDto, RegisterDto } from './auth.schema.js';

const COOKIE = 'refreshToken';
const cookieOpts = (expires?: Date): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'strict',
  path: `${env.API_PREFIX}/auth`,
  expires,
});
const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

export class AuthController {
  constructor(
    private readonly service: AuthService,
    private readonly defaultRole: Role = 'CUSTOMER',
  ) {}

  register = async (req: Request, res: Response) => {
    created(res, await this.service.register(input<RegisterDto>(req, 'body'), this.defaultRole));
  };

  login = async (req: Request, res: Response) => {
    const r = await this.service.login(input<LoginDto>(req, 'body'), meta(req));
    res.cookie(COOKIE, r.refreshToken, cookieOpts(r.refreshExpiresAt));
    ok(res, { accessToken: r.accessToken, user: r.user });
  };

  refresh = async (req: Request, res: Response) => {
    const r = await this.service.refresh(req.cookies?.[COOKIE], meta(req));
    res.cookie(COOKIE, r.refreshToken, cookieOpts(r.refreshExpiresAt));
    ok(res, { accessToken: r.accessToken, user: r.user });
  };

  logout = async (req: Request, res: Response) => {
    await this.service.logout(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, cookieOpts());
    noContent(res);
  };

  me = async (req: Request, res: Response) => {
    ok(res, await this.service.me(req.user!.id));
  };

  changePassword = async (req: Request, res: Response) => {
    const r = await this.service.changePassword(req.user!.id, input<ChangePasswordDto>(req, 'body'), meta(req));
    res.cookie(COOKIE, r.refreshToken, cookieOpts(r.refreshExpiresAt));
    ok(res, { accessToken: r.accessToken, user: r.user });
  };
}
