import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';

export const hashPassword = (plain: string) => bcrypt.hash(plain, 12);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/** Temporary password that satisfies the password policy (upper, lower, digit, special). */
export function generateTempPassword(): string {
  const body = crypto.randomBytes(9).toString('base64url').replace(/[-_]/g, 'x');
  return `Hd${body}9!`;
}
