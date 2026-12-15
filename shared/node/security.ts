// Tiện ích so sánh chuỗi bí mật theo thời gian hằng (chống timing attack) và giới hạn đường dẫn tập tin.

import { timingSafeEqual } from 'node:crypto';
import { resolve, sep } from 'node:path';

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

/**
 * Ghép đường dẫn con vào trong baseDir và đảm bảo kết quả luôn nằm gọn bên trong baseDir
 * (chặn ký tự NUL, `..` thoát thư mục và thư mục anh em cùng tiền tố như `/data-evil`).
 */
export function resolveConfinedPath(baseDir: string, ...segments: string[]): string | null {
  if (!baseDir || segments.length === 0 || segments.some((s) => !s || s.includes('\0'))) {
    return null;
  }
  const root = resolve(baseDir);
  const target = resolve(root, ...segments);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (!target.startsWith(prefix)) return null;
  return target;
}
