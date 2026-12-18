// Facade HTTP(S) tới Pexip: điều phối Node transport ↔ tự động fallback sang curl.exe + parseJson.

import type http from 'node:http';
import { config } from '../../config.ts';
import { curlRequest, streamSseViaCurl } from './curlTransport.ts';
import { rawOnce, streamSseViaNode, type RawResponse, type ReqOpts } from './nodeTransport.ts';

export { type RawResponse, type ReqOpts };

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: string,
  ) {
    super(message);
  }
}

const CURL_FALLBACK_TTL_MS = 5 * 60 * 1000;
const curlHostUntil = new Map<string, number>();

function isUsingCurlHost(host: string): boolean {
  const until = curlHostUntil.get(host);
  if (until === undefined) return false;
  if (Date.now() > until) {
    curlHostUntil.delete(host);
    return false;
  }
  return true;
}

function markCurlHost(host: string): void {
  curlHostUntil.set(host, Date.now() + CURL_FALLBACK_TTL_MS);
}

const isResetAfterHandshake = (e: unknown): boolean => {
  const err = e as NodeJS.ErrnoException;
  return err.code === 'ECONNRESET' || /socket hang up/i.test(err.message ?? '');
};

export async function rawRequest(url: string, opts: ReqOpts = {}): Promise<RawResponse> {
  const u = new URL(url);
  const isNode = u.protocol === 'https:' && u.host !== config.pexip.host;
  const mode = config.pexip.nodeHttpClient;
  if (isNode && (mode === 'curl' || isUsingCurlHost(u.host))) return curlRequest(url, opts);
  try {
    return await rawOnce(url, opts);
  } catch (e) {
    if ((e as { reusedSocket?: boolean }).reusedSocket) return rawOnce(url, opts);
    if (isNode && mode === 'auto' && isResetAfterHandshake(e)) {
      try {
        const r = await curlRequest(url, opts);
        markCurlHost(u.host);
        console.log(`[pexip] ${u.host}: TLS Node bị ngắt khi renegotiation → tạm chuyển sang curl (5 phút)`);
        return r;
      } catch (ce) {
        throw new Error(`${(e as Error).message}; thử bằng curl cũng lỗi: ${(ce as Error).message}`, { cause: ce });
      }
    }
    throw e;
  }
}

/** Proxy luồng SSE (text/event-stream) từ Pexip Conferencing Node thẳng về trình duyệt không buffer. */
export async function streamSseRequest(
  url: string,
  headers: Record<string, string>,
  res: http.ServerResponse,
): Promise<void> {
  const u = new URL(url);
  const sseHeaders: Record<string, string> = {
    ...headers,
    accept: 'text/event-stream',
    'accept-encoding': 'identity',
    'cache-control': 'no-cache',
  };
  const isNode = u.protocol === 'https:' && u.host !== config.pexip.host;
  const mode = config.pexip.nodeHttpClient;

  if (isNode && (mode === 'curl' || isUsingCurlHost(u.host))) {
    return streamSseViaCurl(url, sseHeaders, res);
  }

  try {
    await streamSseViaNode(u, sseHeaders, res);
  } catch (e) {
    if (!res.headersSent && isNode && mode === 'auto' && isResetAfterHandshake(e)) {
      markCurlHost(u.host);
      console.log(`[pexip-sse] ${u.host}: chuyển SSE sang curl --no-buffer do TLS renegotiation`);
      return streamSseViaCurl(url, sseHeaders, res);
    }
    throw e;
  }
}

export function parseJson<T>(r: RawResponse, what: string): T {
  const text = r.body.toString('utf8');
  if (r.status < 200 || r.status >= 300) {
    let msg = `${what}: HTTP ${r.status}`;
    try {
      const j = JSON.parse(text) as Record<string, unknown>;
      const detail = j?.message ?? j?.error ?? j?.result ?? j;
      msg += ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    } catch {
      if (text) msg += ` — ${text.slice(0, 200)}`;
    }
    throw new HttpError(r.status, msg, text);
  }
  return (text.trim() ? JSON.parse(text) : {}) as T;
}
