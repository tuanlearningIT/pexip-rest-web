// Tiện ích HTTP cơ bản thuần Node dùng chung giữa server/ và recorder/.

import type http from 'node:http';

export class HttpBodyError extends Error {
  constructor(public status: 400 | 413, message: string) {
    super(message);
  }
}

export function readBodyBuffer(req: http.IncomingMessage, limit = 4_000_000, tooLargeMessage = 'Dữ liệu gửi lên quá lớn'): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpBodyError(413, tooLargeMessage));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function readJsonBody(
  req: http.IncomingMessage,
  limit = 4_000_000,
  tooLargeMessage = 'Dữ liệu gửi lên quá lớn',
): Promise<Record<string, unknown>> {
  const buf = await readBodyBuffer(req, limit, tooLargeMessage);
  if (!buf.length) return {};
  try {
    const v = JSON.parse(buf.toString('utf8')) as unknown;
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpBodyError(400, 'JSON không hợp lệ');
  }
}

export function sendJson(res: http.ServerResponse, status: number, body?: unknown): void {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

export function clientIp(req: http.IncomingMessage): string {
  return req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
}
