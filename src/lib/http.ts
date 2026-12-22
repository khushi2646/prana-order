// Helpers for API route handlers.
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { checkPassword } from '@/lib/session';

/** JSON response with an ETag: an unchanged list costs a 304 instead of a full download. */
export function jsonCached(request: NextRequest | Request, data: unknown): NextResponse {
  const body = JSON.stringify(data);
  const etag = `W/"${createHash('sha1').update(body).digest('base64url')}"`;
  const headers = { ETag: etag, 'Cache-Control': 'private, no-cache' };
  if (request.headers.get('if-none-match') === etag) return new NextResponse(null, { status: 304, headers });
  return new NextResponse(body, { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
}

export function fail(err: unknown, status = 500): NextResponse {
  const message = err instanceof Error ? err.message : 'Something went wrong';
  return NextResponse.json({ message }, { status });
}

/** Destructive bulk actions must repeat the app password in the request body. */
export function requirePassword(password: unknown): NextResponse | null {
  return checkPassword(password) ? null : NextResponse.json({ message: 'Password is incorrect' }, { status: 403 });
}
