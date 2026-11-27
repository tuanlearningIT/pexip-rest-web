// Tiện ích đọc & tạo HttpOnly cookie phiên đăng nhập.

import { config } from '../../config.ts';

export const SESSION_COOKIE = 'ops_session';

export function sessionToken(cookieHeader: string | undefined): string | undefined {
  for (const part of (cookieHeader ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === SESSION_COOKIE) return v.join('=');
  }
  return undefined;
}

export function sessionCookie(token: string, maxAgeSec: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${config.auth.cookieSecure ? '; Secure' : ''}`;
}
