// Phục vụ SPA frontend từ ../dist trong production và stream logo Branding công khai.

import type http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { sendJson } from '../../../shared/node/http.ts';
import type { OpsState } from '../application/opsState.ts';
import { config } from '../config.ts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const webRoot = resolve(config.webDir);

function pipeFileSafe(filePath: string, res: http.ServerResponse, headers: Record<string, string | number>, headOnly: boolean): void {
  let size: number;
  try {
    size = statSync(filePath).size;
  } catch {
    if (!res.headersSent) sendJson(res, 404, { message: 'Không tìm thấy tệp' });
    return;
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  if (headOnly) {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500).end();
    else if (!res.writableEnded) res.end();
  });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

export function serveBrandingLogo(filename: string, state: OpsState, res: http.ServerResponse, headOnly = false): void {
  const f = state.resolveBrandingLogoPath(filename);
  if (!f) return sendJson(res, 404, { message: 'Không có logo' });
  pipeFileSafe(
    f,
    res,
    {
      'Content-Type': MIME[extname(f)] ?? 'application/octet-stream',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
    headOnly,
  );
}

export function serveStatic(pathname: string, res: http.ServerResponse, headOnly = false): void {
  if (!existsSync(webRoot)) {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(headOnly ? '' : 'Pexip Ops Backend đang chạy. Chạy "npm run build" ở thư mục gốc hoặc dùng Vite "npm run dev".');
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  let file = normalize(join(webRoot, decoded));
  const rel = relative(webRoot, file);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(webRoot, 'index.html');
  pipeFileSafe(
    file,
    res,
    {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': file.includes(`${join(webRoot, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'SAMEORIGIN',
      'Referrer-Policy': 'same-origin',
    },
    headOnly,
  );
}
