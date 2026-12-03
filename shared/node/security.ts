// Tiện ích so sánh chuỗi bí mật theo thời gian hằng (chống timing attack).

import { timingSafeEqual } from 'node:crypto';

export function timingSafeStringEqual(actual: string | undefined, expected: string): boolean {
  const a = Buffer.from(actual ?? '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!expectedToken) return false;
  return timingSafeStringEqual(authHeader, `Bearer ${expectedToken}`);
}

export function verifyBasicAuth(authHeader: string | undefined, username: string, password: string): boolean {
  if (!username) return !password;
  const expected = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  return timingSafeStringEqual(authHeader, expected);
}
