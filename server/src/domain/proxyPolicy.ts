// Chính sách bảo mật & kiểm toán cho Unified Pexip Proxy (chống SSRF + lọc silent audit).

import { isIP } from 'node:net';
import { workerIp, type PexWorker } from './pexipMapping.ts';

export interface ProxyNodePolicyInput {
  host: string;
  managementHost: string;
  fallbackNodes: string[];
  knownWorkerIps: Iterable<string>;
  workers: PexWorker[];
  mgmtConfigured: boolean;
  allowFallback?: boolean;
}

const ALLOWED_PROXY_PORTS = new Set(['80', '443', '8443']);

function parseHostAndPort(raw: string): { hostname: string; port?: string } | null {
  if (!raw || /[\s/\\@?#]/.test(raw) || raw.includes('..')) return null;
  if (raw.startsWith('[')) {
    const m = raw.match(/^\[([0-9a-fA-F:]+)\](?::(\d+))?$/);
    if (!m) return null;
    return { hostname: m[1].toLowerCase(), port: m[2] };
  }
  const parts = raw.split(':');
  if (parts.length > 2) return null;
  if (parts.length === 2) {
    if (!/^\d{1,5}$/.test(parts[1])) return null;
    return { hostname: parts[0].toLowerCase(), port: parts[1] };
  }
  return { hostname: raw.toLowerCase() };
}

function parseIpv6Groups(ip: string): number[] | null {
  let addr = ip.toLowerCase();
  const lastColon = addr.lastIndexOf(':');
  if (addr.includes('.')) {
    const v4 = addr.slice(lastColon + 1).split('.').map(Number);
    if (v4.length !== 4 || v4.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    addr = `${addr.slice(0, lastColon)}:${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 ? missing !== 0 : missing < 0) return null;
  const full = [...left, ...Array<string>(Math.max(0, missing)).fill('0'), ...right];
  const groups = full.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : -1));
  return groups.length === 8 && groups.every((g) => g >= 0) ? groups : null;
}

function isBlockedIpv6(ip: string): boolean {
  const g = parseIpv6Groups(ip);
  if (!g) return true;
  const allZeroPrefix = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
  // :: (unspecified) và ::1 (loopback)
  if (allZeroPrefix && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return true;
  // fe80::/10 (link-local) và fc00::/7 (ULA)
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xfe00) === 0xfc00) return true;
  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (allZeroPrefix && g[5] === 0xffff) {
    const b0 = (g[6] >> 8) & 0xff;
    const b1 = g[6] & 0xff;
    if (b0 === 127 || b0 === 0 || (b0 === 169 && b1 === 254)) return true;
  }
  return false;
}

function isBlockedFallbackHostname(hostname: string): boolean {
  if (!hostname) return true;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  // Chặn biểu diễn IPv4 dạng số nguyên / octal / hex (VD: 0, 2130706433, 0177.0.0.1, 0x7f000001)
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) return true;
  if (/^[0-9.]+$/.test(hostname)) {
    const octets = hostname.split('.');
    if (octets.length !== 4 || octets.some((o) => o === '' || (o.length > 1 && o.startsWith('0')))) return true;
    const nums = octets.map(Number);
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    // Chặn loopback (127.0.0.0/8), unspecified (0.0.0.0/8), link-local/cloud metadata (169.254.0.0/16)
    if (nums[0] === 127 || nums[0] === 0 || (nums[0] === 169 && nums[1] === 254)) return true;
    return false;
  }
  if (isIP(hostname) === 6) return isBlockedIpv6(hostname);
  return !/^[a-z0-9.-]+$/.test(hostname);
}

/** Kiểm tra node được phép proxy (chống SSRF). */
export function isAllowedProxyNode(input: ProxyNodePolicyInput): boolean {
  const { host, managementHost, fallbackNodes, knownWorkerIps, workers, mgmtConfigured, allowFallback = true } = input;
  if (!/^[a-zA-Z0-9._:[\]-]+$/.test(host) || host.includes('..')) return false;
  const norm = host.toLowerCase();
  if (managementHost && norm === managementHost.toLowerCase()) return true;
  if (fallbackNodes.some((n) => n.toLowerCase() === norm)) return true;
  for (const ip of knownWorkerIps) if (ip.toLowerCase() === norm) return true;
  if (workers.some((w) => workerIp(w).toLowerCase() === norm)) return true;

  // Chỉ mở chế độ fallback khi chưa cấu hình Management Node (standalone) và được phép fallback
  if (allowFallback && !mgmtConfigured) {
    const parsed = parseHostAndPort(host);
    if (!parsed) return false;
    if (parsed.port && !ALLOWED_PROXY_PORTS.has(parsed.port)) return false;
    return !isBlockedFallbackHostname(parsed.hostname);
  }
  return false;
}

export const SILENT_AUDIT_SUFFIXES = [
  '/request_token',
  '/refresh_token',
  '/release_token',
  '/ack',
  '/new_candidate',
  '/calls',
  '/disconnect',
] as const;

export function shouldAuditProxyAction(actionPath: string): boolean {
  const isSilent =
    (SILENT_AUDIT_SUFFIXES.some((s) => actionPath.endsWith(s)) && !actionPath.includes('/participants/')) ||
    actionPath.includes('/calls/') ||
    actionPath.endsWith('/calls');
  return !isSilent;
}

function isPrivateIpv4(nums: number[]): boolean {
  if (nums[0] === 10) return true;
  if (nums[0] === 172 && nums[1] >= 16 && nums[1] <= 31) return true;
  if (nums[0] === 192 && nums[1] === 168) return true;
  if (nums[0] === 100 && nums[1] >= 64 && nums[1] <= 127) return true; // CGNAT
  return false;
}

/**
 * Kiểm tra URL webhook/Event Sink an toàn chống SSRF:
 * - Chỉ cho phép http/https.
 * - Chặn loopback, unspecified, link-local/metadata, IPv4-mapped IPv6, và dải private RFC1918
 *   trừ khi `allowPrivateHosts = true` (môi trường LAN nội bộ).
 */
export function isSafeWebhookUrl(rawUrl: string, allowPrivateHosts = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return false;
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) return false;

  if (/^[0-9.]+$/.test(hostname)) {
    const octets = hostname.split('.');
    if (octets.length !== 4 || octets.some((o) => o === '' || (o.length > 1 && o.startsWith('0')))) {
      return false;
    }
    const nums = octets.map(Number);
    if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
    if (nums[0] === 127 || nums[0] === 0 || (nums[0] === 169 && nums[1] === 254)) return false;
    if (!allowPrivateHosts && isPrivateIpv4(nums)) return false;
    return true;
  }

  if (isIP(hostname) === 6) {
    const g = parseIpv6Groups(hostname);
    if (!g) return false;
    const allZeroPrefix = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
    if (allZeroPrefix && g[5] === 0 && g[6] === 0 && (g[7] === 0 || g[7] === 1)) return false;
    if ((g[0] & 0xffc0) === 0xfe80) return false; // link-local
    if (!allowPrivateHosts && (g[0] & 0xfe00) === 0xfc00) return false; // ULA fc00::/7
    if (allZeroPrefix && g[5] === 0xffff) {
      const b0 = (g[6] >> 8) & 0xff;
      const b1 = g[6] & 0xff;
      const b2 = (g[7] >> 8) & 0xff;
      const b3 = g[7] & 0xff;
      if (b0 === 127 || b0 === 0 || (b0 === 169 && b1 === 254)) return false;
      if (!allowPrivateHosts && isPrivateIpv4([b0, b1, b2, b3])) return false;
    }
    return true;
  }

  return /^[a-z0-9.-]+$/.test(hostname);
}

