// Bảo đảm transcript / tóm tắt chỉ xử lý trong mạng nội bộ: chỉ chấp nhận địa chỉ loopback, LAN (RFC1918),
// link-local, .local/.lan hoặc tên máy không có dấu chấm — trừ khi ALLOW_EXTERNAL_AI=true.

import { config } from '../config.ts';

export function isInternalUrl(raw: string): boolean {
  let host: string;
  try { host = new URL(raw).hostname.toLowerCase().replace(/^\[|\]$/g, ''); } catch { return false; }
  if (host === 'localhost' || host === '::1' || !host.includes('.') && !host.includes(':')) return true;
  if (/\.(local|lan|internal|intranet|corp|home\.arpa)$/.test(host)) return true;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  return /^(fc|fd|fe80)/.test(host);
}

/** Ném lỗi nếu URL nằm ngoài mạng nội bộ mà chưa cho phép. */
export function assertInternal(url: string, what: string) {
  if (!config.allowExternalAi && !isInternalUrl(url)) {
    throw new Error(`${what} trỏ ra ngoài mạng nội bộ (${url}) — bị chặn. Dùng dịch vụ chạy trên máy recorder/LAN, hoặc đặt ALLOW_EXTERNAL_AI=true nếu thật sự muốn.`);
  }
}
