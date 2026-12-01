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
  const ipVer = isIP(hostname);
  if (ipVer === 6) {
    if (
      hostname === '::1' ||
      hostname === '::' ||
      hostname.startsWith('fe80:') ||
      hostname.startsWith('fc') ||
      hostname.startsWith('fd') ||
      hostname.startsWith('::ffff:127.') ||
      hostname.startsWith('::ffff:7f') ||
      hostname.startsWith('::ffff:169.254.') ||
      hostname.startsWith('::ffff:a9fe:') ||
      hostname.startsWith('::ffff:0.')
    ) {
      return true;
    }
    return false;
  }
  return !/^[a-z0-9.-]+$/.test(hostname);
}

/** Kiểm tra node được phép proxy (chống SSRF). */
export function isAllowedProxyNode(input: ProxyNodePolicyInput): boolean {
  const { host, managementHost, fallbackNodes, knownWorkerIps, workers, mgmtConfigured } = input;
  if (!/^[a-zA-Z0-9._:[\]-]+$/.test(host) || host.includes('..')) return false;
  const norm = host.toLowerCase();
  if (managementHost && norm === managementHost.toLowerCase()) return true;
  if (fallbackNodes.some((n) => n.toLowerCase() === norm)) return true;
  for (const ip of knownWorkerIps) if (ip.toLowerCase() === norm) return true;
  if (workers.some((w) => workerIp(w).toLowerCase() === norm)) return true;

  // Khi chưa cấu hình Management Node hoặc chưa poll kịp worker_vm, cho phép IPv4/FQDN nội bộ hợp lệ (chặn loopback/metadata/port lạ)
  if (!mgmtConfigured || workers.length === 0) {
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
