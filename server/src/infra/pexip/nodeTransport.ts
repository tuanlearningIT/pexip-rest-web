// Transport HTTP/HTTPS thuần Node (Agent keepAlive + SSE stream trực tiếp không buffer).

import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { config } from '../../config.ts';

export interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

export type ReqOpts = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  timeoutMs?: number;
  maxBytes?: number;
};

const ca = config.pexip.caFile ? readFileSync(config.pexip.caFile) : undefined;
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 8, rejectUnauthorized: config.pexip.verifyTls, ca });
const nodeAgent = new https.Agent({
  keepAlive: false,
  maxSockets: 32,
  rejectUnauthorized: config.pexip.verifyTls,
  ca,
  maxVersion: config.pexip.nodeTlsMax,
});
const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 8 });

function selectAgent(u: URL) {
  if (u.protocol !== 'https:') return httpAgent;
  return u.host === config.pexip.host ? httpsAgent : nodeAgent;
}

export function rawOnce(url: string, opts: ReqOpts): Promise<RawResponse> {
  const u = new URL(url);
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      u,
      {
        method: opts.method ?? 'GET',
        headers: {
          ...(opts.body !== undefined ? { 'Content-Length': String(Buffer.byteLength(opts.body)) } : {}),
          ...opts.headers,
        },
        agent: selectAgent(u),
        timeout: opts.timeoutMs ?? 15000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBytes = opts.maxBytes;
        res.on('data', (c: Buffer) => {
          totalBytes += c.length;
          if (maxBytes && totalBytes > maxBytes) {
            req.destroy(new Error(`Phản hồi vượt quá giới hạn ${maxBytes} bytes`));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error(`Hết thời gian chờ ${u.host}`)));
    req.on('error', (err: NodeJS.ErrnoException) => {
      if (req.reusedSocket && (err.code === 'ECONNRESET' || /socket hang up/i.test(err.message))) {
        reject(Object.assign(err, { reusedSocket: true }));
      } else reject(err);
    });
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

export function streamSseViaNode(u: URL, headers: Record<string, string>, res: http.ServerResponse): Promise<void> {
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    let closedByClient = false;
    const upReq = lib.request(
      u,
      {
        method: 'GET',
        headers,
        agent: selectAgent(u),
      },
      (upRes) => {
        const status = upRes.statusCode ?? 502;
        const ct = String(upRes.headers['content-type'] ?? 'text/event-stream; charset=utf-8');
        res.socket?.setNoDelay(true);
        res.socket?.setTimeout(0);
        res.writeHead(status, {
          'Content-Type': ct,
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders();
        upRes.on('data', (chunk: Buffer) => {
          if (!res.writableEnded) res.write(chunk);
        });
        upRes.on('end', () => {
          if (!res.writableEnded) res.end();
          resolve();
        });
        upRes.on('error', (err) => {
          if (!closedByClient && !res.writableEnded) res.end();
          if (closedByClient) resolve();
          else reject(err);
        });
      },
    );
    res.on('close', () => {
      closedByClient = true;
      upReq.destroy();
      resolve();
    });
    upReq.on('error', (err) => {
      if (closedByClient) resolve();
      else reject(err);
    });
    upReq.end();
  });
}
