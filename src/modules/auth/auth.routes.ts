import { Router } from 'express';
import { validate } from '#shared/middleware/validate.js';
import { authenticate } from '#shared/middleware/authenticate.js';
import { authLimiter } from '#shared/middleware/rate-limit.js';
import { changePasswordSchema, loginSchema, registerSchema } from './auth.schema.js';
import type { AuthController } from './auth.controller.js';

export const authRoutes = (c: AuthController) =>
  Router()
    .post('/register', authLimiter, validate({ body: registerSchema }), c.register)
    .post('/login', authLimiter, validate({ body: loginSchema }), c.login)
    .post('/refresh', c.refresh)
    .post('/logout', c.logout)
    .get('/me', authenticate, c.me)
    .post('/change-password', authenticate, authLimiter, validate({ body: changePasswordSchema }), c.changePassword);
