// Signed session cookie. The cookie value is `<expiry>.<signature>`; it cannot be forged without the
// server secret (SESSION_SECRET, or one derived from APP_PASSWORD so no new env var is required).
import { createHmac, timingSafeEqual, createHash } from 'node:crypto';

export const SESSION_COOKIE = 'prana-session';
export const SESSION_DAYS = 7;

function secret(): string | null {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.APP_PASSWORD) return createHash('sha256').update(`prana-session:${process.env.APP_PASSWORD}`).digest('hex');
  return null;
}
const sign = (payload: string, key: string) => createHmac('sha256', key).update(payload).digest('base64url');

export function createSession(): string {
  const key = secret(); if (!key) throw new Error('APP_PASSWORD is not set');
  const exp = String(Date.now() + SESSION_DAYS * 864e5);
  return `${exp}.${sign(exp, key)}`;
}

export function verifySession(value?: string | null): boolean {
  const key = secret(); if (!key || !value) return false;
  const dot = value.indexOf('.'); if (dot < 1) return false;
  const exp = value.slice(0, dot), sig = value.slice(dot + 1);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp, key));
  return a.length === b.length && timingSafeEqual(a, b);
}

export function checkPassword(input: unknown): boolean {
  const real = process.env.APP_PASSWORD;
  if (!real || typeof input !== 'string' || !input) return false;
  const a = createHash('sha256').update(input).digest(), b = createHash('sha256').update(real).digest();
  return timingSafeEqual(a, b);
}
