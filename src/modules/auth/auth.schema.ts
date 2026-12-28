import { z } from 'zod';

export const passwordRule = z
  .string()
  .min(8)
  .max(64)
  .regex(/[A-Z]/, 'Must contain an uppercase letter')
  .regex(/[a-z]/, 'Must contain a lowercase letter')
  .regex(/\d/, 'Must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Must contain a special character');

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1).max(128),
});

/** Only customers self-register; agents are created by an admin. */
export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    email: z.email().trim().toLowerCase(),
    phone: z
      .string()
      .regex(/^[6-9]\d{9}$/, 'Invalid mobile number')
      .optional(),
    organization: z.string().trim().max(100).optional(),
    password: passwordRule,
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: passwordRule,
  })
  .strict()
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'New password must differ from the current one',
  });

export type LoginDto = z.infer<typeof loginSchema>;
export type RegisterDto = z.infer<typeof registerSchema>;
export type ChangePasswordDto = z.infer<typeof changePasswordSchema>;
