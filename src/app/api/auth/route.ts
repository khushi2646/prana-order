import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE, SESSION_DAYS, checkPassword, createSession } from '@/lib/session';

// Small in-memory brake on password guessing (per server instance, per IP).
const attempts = new Map<string, { n: number; until: number }>();
const WINDOW = 10 * 60_000, MAX = 8;

export async function POST(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const now = Date.now();
  const rec = attempts.get(ip);
  if (rec && rec.until > now && rec.n >= MAX) {
    return NextResponse.json({ message: 'Too many attempts. Please wait a few minutes and try again.' }, { status: 429 });
  }
  const { password } = await request.json().catch(() => ({})) as { password?: string };
  if (!checkPassword(password)) {
    attempts.set(ip, { n: rec && rec.until > now ? rec.n + 1 : 1, until: now + WINDOW });
    return NextResponse.json({ message: 'Incorrect password' }, { status: 401 });
  }
  attempts.delete(ip);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, createSession(), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', maxAge: 60 * 60 * 24 * SESSION_DAYS, path: '/', sameSite: 'lax',
  });
  return response;
}

// Sign out
export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, maxAge: 0, path: '/' });
  return response;
}
