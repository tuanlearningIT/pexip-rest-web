// Tiện ích HTTP cơ bản thuần Node dùng chung giữa server/ và recorder/.

import type http from 'node:http';
import { isIP } from 'node:net';

export class HttpBodyError extends Error {
  constructor(public status: 400 | 413, message: string) {
    super(message);
  }
}

export function readBodyBuffer(req: http.IncomingMessage, limit = 4_000_000, tooLargeMessage = 'Dữ liệu gửi lên quá lớn'): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finishResolve = (buf: Buffer) => {
      if (settled) return;
      settled = true;
      resolve(buf);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };
    req.on('data', (c: Buffer) => {
      if (settled) return;
      size += c.length;
      if (size > limit) {
        finishReject(new HttpBodyError(413, tooLargeMessage));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => finishResolve(Buffer.concat(chunks)));
    req.on('error', (err) => finishReject(err));
  });
}

export async function readJsonPayload(
  req: http.IncomingMessage,
  limit = 4_000_000,
  tooLargeMessage = 'Dữ liệu gửi lên quá lớn',
): Promise<unknown> {
  const buf = await readBodyBuffer(req, limit, tooLargeMessage);
  if (!buf.length) return {};
  try {
    const v = JSON.parse(buf.toString('utf8')) as unknown;
    if (typeof v !== 'object' || v === null) throw new Error();
    return v;
  } catch {
    throw new HttpBodyError(400, 'JSON không hợp lệ');
  }
}

export async function readJsonBody(
  req: http.IncomingMessage,
  limit = 4_000_000,
  tooLargeMessage = 'Dữ liệu gửi lên quá lớn',
): Promise<Record<string, unknown>> {
  const v = await readJsonPayload(req, limit, tooLargeMessage);
  if (Array.isArray(v)) {
    throw new HttpBodyError(400, 'JSON không hợp lệ');
  }
  return v as Record<string, unknown>;
}

export function sendJson(res: http.ServerResponse, status: number, body?: unknown): void {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(data);
}

function normalizeIp(raw: string | undefined): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/^::ffff:/i, '');
  return isIP(trimmed) ? trimmed : '';
}

export function clientIp(req: http.IncomingMessage, trustProxy = false): string {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    const xffStr = Array.isArray(xff) ? xff[0] : xff;
    if (typeof xffStr === 'string' && xffStr.trim()) {
      const first = normalizeIp(xffStr.split(',')[0]);
      if (first) return first;
    }
    const xri = req.headers['x-real-ip'];
    const xriStr = Array.isArray(xri) ? xri[0] : xri;
    const real = normalizeIp(typeof xriStr === 'string' ? xriStr : undefined);
    if (real) return real;
  }
  return req.socket?.remoteAddress?.replace(/^::ffff:/i, '') ?? '';
}
