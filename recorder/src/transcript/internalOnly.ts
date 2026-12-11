// Bảo đảm transcript / tóm tắt chỉ xử lý trong mạng nội bộ: chỉ chấp nhận địa chỉ loopback, LAN (RFC1918),
// link-local, .local/.lan hoặc tên máy không có dấu chấm — trừ khi ALLOW_EXTERNAL_AI=true.
// Bổ sung kiểm tra phân giải DNS thực tế (assertInternalResolved) để chống DNS rebinding ra IP công cộng.

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { config } from '../config.ts';

export function isInternalIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const m = v4.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const nums = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (nums.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = nums;
    return (
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (ip === '::1') return true;
  if (isIP(ip) === 6) {
    return /^(?:fc|fd|fe80:)/i.test(ip);
  }
  return false;
}

export function isInternalUrl(raw: string): boolean {
  let host: string;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (!host) return false;
  if (host === 'localhost' || host === '::1' || (!host.includes('.') && !host.includes(':'))) return true;
  if (/\.(local|lan|internal|intranet|corp|home\.arpa)$/.test(host)) return true;
  return isInternalIp(host);
}

/** Ném lỗi nếu URL nằm ngoài mạng nội bộ mà chưa cho phép. */
export function assertInternal(url: string, what: string) {
  if (!config.allowExternalAi && !isInternalUrl(url)) {
    throw new Error(
      `${what} trỏ ra ngoài mạng nội bộ (${url}) — bị chặn. Dùng dịch vụ chạy trên máy recorder/LAN, hoặc đặt ALLOW_EXTERNAL_AI=true nếu thật sự muốn.`,
    );
  }
}

/** Kiểm tra cả tên miền lẫn toàn bộ IP sau khi phân giải DNS để chống DNS rebinding ra mạng công cộng. */
export async function assertInternalResolved(
  url: string,
  what: string,
  resolveFn: (hostname: string) => Promise<Array<{ address: string }>> = (h) => lookup(h, { all: true }),
): Promise<void> {
  assertInternal(url, what);
  if (config.allowExternalAi) return;
  const host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (isIP(host)) {
    if (!isInternalIp(host)) {
      throw new Error(`${what} trỏ tới IP công cộng (${host}) — bị chặn.`);
    }
    return;
  }
  const records = await resolveFn(host);
  if (records.length === 0) {
    throw new Error(`${what}: không phân giải được DNS cho ${host}`);
  }
  for (const r of records) {
    if (!isInternalIp(r.address)) {
      throw new Error(
        `${what} (${host}) phân giải ra IP ngoài mạng nội bộ (${r.address}) — bị chặn để chống rò rỉ dữ liệu.`,
      );
    }
  }
}
