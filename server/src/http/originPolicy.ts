// Kiểm tra header Origin / Referer chống giả mạo yêu cầu liên trang (CSRF) cho HTTP API & WebSocket /ws.

import type http from 'node:http';
import { sessionToken } from '../application/auth/cookie.ts';
import { AuthError } from '../domain/errors.ts';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function isMutatingMethod(method: string | undefined): boolean {
  return MUTATING_METHODS.has((method ?? 'GET').toUpperCase());
}

function normalizeHost(raw: string | undefined): string {
  if (!raw) return '';
  return raw.split(',')[0].trim().toLowerCase();
}

function extractOriginHost(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.host.toLowerCase();
  } catch {
    return null;
  }
}

function extractNormalizedOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export interface OriginCheckOptions {
  allowedOrigins?: readonly string[];
  trustProxy?: boolean;
  requireForWebSocket?: boolean;
}

/**
 * Kiểm tra Origin hợp lệ khớp với Host / X-Forwarded-Host hoặc danh sách ALLOWED_ORIGINS.
 * Cho phép bypass cho HTTP API khi request không mang cookie phiên (VD: webhook Basic/Bearer).
 */
export function isAllowedOrigin(req: http.IncomingMessage, opts: OriginCheckOptions = {}): boolean {
  const { allowedOrigins = [], trustProxy = false, requireForWebSocket = false } = opts;
  const hasSessionCookie = Boolean(sessionToken(req.headers.cookie));

  const hasBrowserOriginHeaders = Boolean(
    req.headers.origin || req.headers.referer || req.headers['sec-fetch-site'],
  );

  // Với HTTP API không dùng cookie phiên và không phải từ trình duyệt (VD: webhook Basic/Bearer), bỏ qua kiểm tra CSRF
  if (!requireForWebSocket && !hasSessionCookie && !hasBrowserOriginHeaders) {
    return true;
  }

  const normalizedAllowed = new Set(
    allowedOrigins.map((o) => extractNormalizedOrigin(o) ?? o.trim().toLowerCase()).filter(Boolean),
  );

  const expectedHosts = new Set<string>();
  const directHost = normalizeHost(req.headers.host);
  if (directHost) expectedHosts.add(directHost);
  const fwdHost = normalizeHost(
    Array.isArray(req.headers['x-forwarded-host'])
      ? req.headers['x-forwarded-host'][0]
      : req.headers['x-forwarded-host'],
  );
  if (fwdHost && (trustProxy || Boolean(req.headers['x-forwarded-proto']))) {
    expectedHosts.add(fwdHost);
  }

  const checkSourceUrl = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return false;
    const normOrigin = extractNormalizedOrigin(trimmed);
    if (!normOrigin) return false;
    if (normalizedAllowed.has(normOrigin)) return true;
    const sourceHost = extractOriginHost(trimmed);
    return Boolean(sourceHost && expectedHosts.has(sourceHost));
  };

  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (typeof origin === 'string' && origin.trim()) {
    return checkSourceUrl(origin);
  }

  // Khi không có Origin (một số proxy hoặc client không gửi): kiểm tra Referer / Sec-Fetch-Site
  const refererHeader = req.headers.referer;
  const referer = Array.isArray(refererHeader) ? refererHeader[0] : refererHeader;
  if (typeof referer === 'string' && referer.trim()) {
    return checkSourceUrl(referer);
  }

  const fetchSiteHeader = req.headers['sec-fetch-site'];
  const fetchSite = (Array.isArray(fetchSiteHeader) ? fetchSiteHeader[0] : fetchSiteHeader)?.toLowerCase();
  if (fetchSite === 'cross-site') {
    return false;
  }

  // Trên WebSocket upgrade từ trình duyệt có session cookie, yêu cầu có Origin/Referer trừ khi non-browser client
  if (requireForWebSocket && hasSessionCookie && fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site') {
    return false;
  }

  return true;
}

export function assertSafeOrigin(req: http.IncomingMessage, opts: OriginCheckOptions = {}): void {
  if (!isMutatingMethod(req.method)) return;
  if (!isAllowedOrigin(req, opts)) {
    throw new AuthError(403, 'Origin không khớp hoặc không được phép thực hiện thao tác này');
  }
}
