// Phục vụ SPA frontend từ ../dist trong production (hỗ trợ nén Brotli/Gzip + cache bộ nhớ có giới hạn) và stream logo Branding công khai.

import type http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, normalize, relative, resolve } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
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

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.css', '.svg', '.json']);
const MIN_COMPRESS_BYTES = 1024;
const MAX_CACHEABLE_ASSET_BYTES = 2 * 1024 * 1024;
const MAX_COMPRESSED_CACHE_TOTAL_BYTES = 16 * 1024 * 1024;

interface CompressedEntry {
  key: string;
  body: Buffer;
}

const compressedCache = new Map<string, CompressedEntry>();
let compressedCacheBytes = 0;

const webRoot = resolve(config.webDir);

export type ContentEncoding = 'br' | 'gzip' | null;

export function negotiateEncoding(acceptEncoding: string | string[] | undefined): ContentEncoding {
  const raw = Array.isArray(acceptEncoding) ? acceptEncoding.join(',') : acceptEncoding ?? '';
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (/\bbr\b/.test(lower) && !/\bbr\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(lower)) return 'br';
  if (/\bgzip\b/.test(lower) && !/\bgzip\s*;\s*q\s*=\s*0(?:\.0+)?\b/.test(lower)) return 'gzip';
  return null;
}

function getCompressedBuffer(
  filePath: string,
  mtimeMs: number,
  size: number,
  encoding: Exclude<ContentEncoding, null>,
): Buffer {
  const cacheKey = `${filePath}:${encoding}`;
  const versionKey = `${mtimeMs}:${size}`;
  const existing = compressedCache.get(cacheKey);
  if (existing && existing.key === versionKey) {
    // Đưa lên cuối Map để giữ hành vi LRU
    compressedCache.delete(cacheKey);
    compressedCache.set(cacheKey, existing);
    return existing.body;
  }

  const raw = readFileSync(filePath);
  const body =
    encoding === 'br'
      ? brotliCompressSync(raw, {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
            [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length,
          },
        })
      : gzipSync(raw, { level: 6 });

  if (existing) {
    compressedCacheBytes -= existing.body.length;
    compressedCache.delete(cacheKey);
  }
  while (compressedCacheBytes + body.length > MAX_COMPRESSED_CACHE_TOTAL_BYTES && compressedCache.size > 0) {
    const oldestKey = compressedCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    const evicted = compressedCache.get(oldestKey);
    if (evicted) compressedCacheBytes -= evicted.body.length;
    compressedCache.delete(oldestKey);
  }
  if (body.length <= MAX_COMPRESSED_CACHE_TOTAL_BYTES) {
    compressedCache.set(cacheKey, { key: versionKey, body });
    compressedCacheBytes += body.length;
  }
  return body;
}

function pipeFileSafe(
  filePath: string,
  res: http.ServerResponse,
  headers: Record<string, string | number>,
  headOnly: boolean,
  acceptEncoding?: string | string[],
): void {
  let st: ReturnType<typeof statSync>;
  try {
    st = statSync(filePath);
  } catch {
    if (!res.headersSent) sendJson(res, 404, { message: 'Không tìm thấy tệp' });
    return;
  }

  const ext = extname(filePath).toLowerCase();
  const encoding =
    COMPRESSIBLE_EXTS.has(ext) && st.size >= MIN_COMPRESS_BYTES && st.size <= MAX_CACHEABLE_ASSET_BYTES
      ? negotiateEncoding(acceptEncoding)
      : null;

  if (encoding) {
    try {
      const compressed = getCompressedBuffer(filePath, st.mtimeMs, st.size, encoding);
      res.writeHead(200, {
        ...headers,
        'Content-Encoding': encoding,
        Vary: 'Accept-Encoding',
        'Content-Length': compressed.length,
      });
      res.end(headOnly ? undefined : compressed);
      return;
    } catch {
      // Nếu lỗi nén thì fallback về stream gốc không nén
    }
  }

  const outHeaders: Record<string, string | number> = {
    ...headers,
    'Content-Length': st.size,
  };
  if (COMPRESSIBLE_EXTS.has(ext)) {
    outHeaders.Vary = 'Accept-Encoding';
  }

  res.writeHead(200, outHeaders);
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

export function serveBrandingLogo(
  filename: string,
  state: OpsState,
  res: http.ServerResponse,
  headOnly = false,
  acceptEncoding?: string | string[],
): void {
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
    acceptEncoding,
  );
}

export function serveStatic(
  pathname: string,
  res: http.ServerResponse,
  headOnly = false,
  acceptEncoding?: string | string[],
): void {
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
      'Referrer-Policy': 'same-origin',
    },
    headOnly,
    acceptEncoding,
  );
}
