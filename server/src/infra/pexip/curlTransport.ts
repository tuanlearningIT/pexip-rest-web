// Fallback transport qua curl.exe (REST + SSE --no-buffer) cho Windows khi Conferencing Node gặp TLS renegotiation.

import type http from 'node:http';
import { spawn } from 'node:child_process';
import { config } from '../../config.ts';
import type { RawResponse, ReqOpts } from './nodeTransport.ts';

function buildCurlArgs(url: string, opts: ReqOpts, streaming: boolean): string[] {
  const args = ['-s', '-S', '-i', '--http1.1', '-X', opts.method ?? 'GET', '-H', 'Expect:'];
  if (streaming) {
    args.push('-N', '--no-buffer');
  } else {
    args.push('--max-time', String(Math.max(1, Math.ceil((opts.timeoutMs ?? 15000) / 1000))));
  }
  if (!config.pexip.verifyTls) args.push('-k');
  else if (config.pexip.caFile) args.push('--cacert', config.pexip.caFile);
  if (process.platform === 'win32') args.push('--ssl-no-revoke');
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    if (/[\r\n]/.test(k + v)) throw new Error('Header không hợp lệ');
    args.push('-H', `${k}: ${v}`);
  }
  if (opts.body !== undefined) args.push('--data-binary', '@-');
  args.push(url);
  return args;
}

export function parseCurlOutput(buf: Buffer): RawResponse {
  let rest = buf;
  for (;;) {
    const sep = rest.indexOf('\r\n\r\n');
    if (sep < 0) throw new Error('Phản hồi curl không hợp lệ');
    const head = rest.subarray(0, sep).toString('latin1');
    const lines = head.split('\r\n');
    const m = lines[0].match(/^HTTP\/[\d.]+ (\d{3})/);
    if (!m) throw new Error('Phản hồi curl không hợp lệ');
    rest = rest.subarray(sep + 4);
    const status = Number(m[1]);
    if (status >= 100 && status < 200) continue;
    const headers: http.IncomingHttpHeaders = {};
    for (const l of lines.slice(1)) {
      const i = l.indexOf(':');
      if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim();
    }
    delete headers['transfer-encoding'];
    delete headers['content-length'];
    return { status, headers, body: rest };
  }
}

export function curlRequest(url: string, opts: ReqOpts): Promise<RawResponse> {
  const args = buildCurlArgs(url, opts, false);
  const maxBytes = opts.maxBytes ?? 5 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    const p = spawn(config.pexip.curlPath, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const out: Buffer[] = [];
    let totalBytes = 0;
    let overflowed = false;
    let err = '';
    p.stdout.on('data', (d: Buffer) => {
      if (overflowed) return;
      totalBytes += d.length;
      if (totalBytes > maxBytes) {
        overflowed = true;
        try { p.kill('SIGTERM'); } catch { /* ignore */ }
        reject(new Error(`Phản hồi vượt quá giới hạn ${maxBytes} bytes`));
        return;
      }
      out.push(d);
    });
    p.stderr.on('data', (d: Buffer) => { err = (err + d.toString()).slice(-8192); });
    p.on('error', (e) => {
      if (!overflowed) reject(new Error(`Không chạy được curl (${config.pexip.curlPath}): ${e.message}`));
    });
    p.on('close', (code) => {
      if (overflowed) return;
      if (code !== 0) return reject(new Error(`curl mã ${code}: ${err.trim() || 'lỗi không rõ'}`));
      try { resolve(parseCurlOutput(Buffer.concat(out))); } catch (e) { reject(e); }
    });
    p.stdin.on('error', () => {});
    p.stdin.end(opts.body ?? '');
  });
}

export function streamSseViaCurl(url: string, headers: Record<string, string>, res: http.ServerResponse): Promise<void> {
  const args = buildCurlArgs(url, { method: 'GET', headers }, true);
  return new Promise((resolve, reject) => {
    const proc = spawn(config.pexip.curlPath, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let headerBuf = Buffer.alloc(0);
    let headersSent = false;
    let stderr = '';
    let closedByClient = false;

    const killProc = () => {
      if (!proc.killed) {
        try { proc.kill('SIGTERM'); } catch { /* ignore */ }
      }
    };

    res.on('close', () => {
      closedByClient = true;
      killProc();
      resolve();
    });

    proc.stdout.on('data', (chunk: Buffer) => {
      if (closedByClient || res.writableEnded) return;
      if (headersSent) {
        res.write(chunk);
        return;
      }
      headerBuf = Buffer.concat([headerBuf, chunk]);
      if (headerBuf.length > 64 * 1024) {
        killProc();
        reject(new Error('Header SSE từ curl vượt quá 64KB'));
        return;
      }
      for (;;) {
        const sep = headerBuf.indexOf('\r\n\r\n');
        if (sep < 0) return;
        const headText = headerBuf.subarray(0, sep).toString('latin1');
        const lines = headText.split('\r\n');
        const m = lines[0].match(/^HTTP\/[\d.]+ (\d{3})/);
        headerBuf = headerBuf.subarray(sep + 4);
        if (!m) {
          killProc();
          reject(new Error('Phản hồi SSE từ curl không hợp lệ'));
          return;
        }
        const status = Number(m[1]);
        if (status >= 100 && status < 200) continue;
        let contentType = 'text/event-stream; charset=utf-8';
        for (const l of lines.slice(1)) {
          const i = l.indexOf(':');
          if (i > 0 && l.slice(0, i).trim().toLowerCase() === 'content-type') {
            contentType = l.slice(i + 1).trim();
          }
        }
        res.socket?.setNoDelay(true);
        res.socket?.setTimeout(0);
        res.writeHead(status, {
          'Content-Type': contentType,
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders();
        headersSent = true;
        if (headerBuf.length > 0) {
          res.write(headerBuf);
          headerBuf = Buffer.alloc(0);
        }
        return;
      }
    });

    proc.stderr.on('data', (d: Buffer) => { stderr = (stderr + d.toString()).slice(-8192); });
    proc.on('error', (e) => {
      if (!closedByClient) reject(new Error(`Không chạy được curl SSE: ${e.message}`));
      else resolve();
    });
    proc.on('close', (code) => {
      if (!res.writableEnded && headersSent) res.end();
      if (closedByClient || headersSent || code === 0) resolve();
      else reject(new Error(`curl SSE mã ${code}: ${stderr.trim() || 'mất kết nối'}`));
    });
  });
}
