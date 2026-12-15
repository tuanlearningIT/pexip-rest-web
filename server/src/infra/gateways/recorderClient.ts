// Gọi HTTP API của máy recorder (Bearer token dùng chung).

import http from 'node:http';
import https from 'node:https';
import type {
  RecordingInfo,
  RecordingSearchHit,
  RecordingSearchMode,
  RecordingTranscript,
  SpeakerTimelineSample,
} from '../../../../shared/recording.ts';
import { verifyBearerToken } from '../../../../shared/node/security.ts';
import { config } from '../../config.ts';
import { RecorderError } from '../../domain/errors.ts';

export { RecorderError };

function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<http.IncomingMessage> {
  const u = new URL(path, config.recorder.url);
  const lib = u.protocol === 'https:' ? https : http;
  const data = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = lib.request(
      u,
      {
        method,
        headers: {
          Authorization: `Bearer ${config.recorder.token}`,
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...headers,
        },
        timeout: 30_000,
      },
      resolve,
    );
    req.on('timeout', () => req.destroy(new Error('Recorder không phản hồi')));
    req.on('error', (e) => reject(new RecorderError(502, `Không kết nối được recorder (${config.recorder.url}): ${e.message}`)));
    req.end(data);
  });
}

const MAX_JSON_BYTES = 10 * 1024 * 1024;

async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await request(method, path, body);
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const c of res) {
    const buf = Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array);
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BYTES) {
      res.destroy();
      throw new RecorderError(502, `Phản hồi từ recorder vượt quá giới hạn ${Math.round(MAX_JSON_BYTES / (1024 * 1024))}MB`);
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  let j: unknown = null;
  try { j = JSON.parse(text); } catch { /* không phải JSON */ }
  if ((res.statusCode ?? 500) >= 400) {
    throw new RecorderError(
      res.statusCode === 404 ? 404 : res.statusCode === 409 ? 409 : 502,
      (j as { message?: string } | null)?.message ?? `Recorder trả về ${res.statusCode}`,
    );
  }
  return j as T;
}

export const recorder = {
  enabled: () => !!config.recorder.url && !!config.recorder.token,

  createSession: (b: { sessionId: string; conferenceName: string; title?: string; startedBy?: string | null; maxMinutes?: number }) =>
    json<{ dialUri: string; recording: RecordingInfo }>('POST', '/sessions', b),
  stopSession: (id: string) => json<RecordingInfo>('POST', `/sessions/${encodeURIComponent(id)}/stop`),
  keyframe: (id: string) => json('POST', `/sessions/${encodeURIComponent(id)}/keyframe`),
  saveSpeakers: (id: string, samples: SpeakerTimelineSample[]) =>
    json<{ ok: boolean; count: number }>('POST', `/sessions/${encodeURIComponent(id)}/speakers`, { samples }),
  health: () =>
    json<{
      ok: boolean;
      freePercent: number;
      transcription?: { engine: string | null; summarizer: string | null; auto: boolean; language: string; queue: number };
      activeSessions: {
        id: string;
        state: string;
        segments: number;
        conferenceName: string;
        startedBy: string | null;
        createdAt: number;
        inCall: boolean;
        dialUri: string;
      }[];
    }>('GET', '/health'),

  list: () => json<RecordingInfo[]>('GET', '/recordings'),
  get: (id: string) => json<RecordingInfo>('GET', `/recordings/${encodeURIComponent(id)}`),
  update: (id: string, b: { title?: string; description?: string }) =>
    json<RecordingInfo>('PATCH', `/recordings/${encodeURIComponent(id)}`, b),
  remove: (id: string) => json('DELETE', `/recordings/${encodeURIComponent(id)}`),

  search: (q: string, mode: RecordingSearchMode, limit = 100) =>
    json<{ total: number; items: RecordingSearchHit[] }>(
      'GET',
      `/recordings/search?${new URLSearchParams({ q, mode, limit: String(limit) })}`,
    ),
  transcript: (id: string) => json<RecordingTranscript>('GET', `/recordings/${encodeURIComponent(id)}/transcript`),
  transcribe: (id: string) => json<RecordingInfo>('POST', `/recordings/${encodeURIComponent(id)}/transcribe`),
  summarize: (id: string) => json<RecordingInfo>('POST', `/recordings/${encodeURIComponent(id)}/summarize`),

  async pipeFile(id: string, name: string, req: http.IncomingMessage, res: http.ServerResponse, download: boolean) {
    const headers: Record<string, string> = {};
    if (typeof req.headers.range === 'string') headers.Range = req.headers.range;
    const up = await request(
      req.method === 'HEAD' ? 'HEAD' : 'GET',
      `/recordings/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`,
      undefined,
      headers,
    );
    const out: Record<string, string | number> = {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const v = up.headers[h];
      if (typeof v === 'string') out[h] = v;
    }
    if (download && (up.statusCode ?? 500) < 300) {
      const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'recording';
      out['Content-Disposition'] = `attachment; filename="${safeName}"`;
    }
    res.writeHead(up.statusCode ?? 502, out);
    up.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    res.on('error', () => up.destroy());
    res.on('close', () => {
      if (!res.writableEnded) up.destroy();
    });
    up.pipe(res);
  },

  authorizedEvent(header: string | undefined) {
    return verifyBearerToken(header, config.recorder.token);
  },
};
