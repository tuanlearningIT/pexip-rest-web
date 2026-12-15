// HTTP API nội bộ giữa backend và recorder (Bearer token dùng chung + Range streaming).

import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { atomicWriteJsonSync } from '../../../shared/node/fs.ts';
import { HttpBodyError, readJsonBody, sendJson } from '../../../shared/node/http.ts';
import { resolveConfinedPath, verifyBearerToken } from '../../../shared/node/security.ts';
import { recordingsDir, type SessionManager } from '../application/sessionManager.ts';
import type { TranscriptService } from '../application/transcriptService.ts';
import type { LiveTranscriptService } from '../application/liveTranscriptService.ts';
import type { RecordingSearchMode, SpeakerTimelineSample } from '../../../shared/recording.ts';
import { config } from '../config.ts';

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function serveFile(req: http.IncomingMessage, res: http.ServerResponse, path: string) {
  let size: number;
  try {
    size = statSync(path).size;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      throw new HttpError(404, 'File đã bị xóa khỏi ổ đĩa');
    }
    throw err;
  }
  const type = path.endsWith('.mp4') ? 'video/mp4'
    : path.endsWith('.json') ? 'application/json'
    : path.endsWith('.srt') ? 'application/x-subrip; charset=utf-8'
    : path.endsWith('.md') ? 'text/markdown; charset=utf-8'
    : path.endsWith('.txt') ? 'text/plain; charset=utf-8'
    : 'application/octet-stream';
  const headOnly = req.method === 'HEAD';
  const pipeStream = (stream: ReturnType<typeof createReadStream>) => {
    stream.on('error', (err) => {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (!res.headersSent) res.writeHead(code === 'ENOENT' ? 404 : 500).end();
      else if (!res.writableEnded) res.end();
    });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Type': type,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
    });
    if (headOnly) { res.end(); return; }
    pipeStream(createReadStream(path, { start, end }));
    return;
  }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': size,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  });
  if (headOnly) { res.end(); return; }
  pipeStream(createReadStream(path));
}

const dialUri = (id: string) => `rec-${id}@${config.publicIp}${config.sipPort === 5060 ? '' : `:${config.sipPort}`}`;

export function startApi(store: SessionManager, transcripts: TranscriptService, live: LiveTranscriptService) {
  const server = http.createServer(async (req, res) => {
    try {
      let url: URL;
      try {
        url = new URL(req.url ?? '/', 'http://local');
      } catch {
        throw new HttpError(400, 'URL không hợp lệ');
      }
      const p = url.pathname.replace(/\/+$/, '') || '/';
      if (!verifyBearerToken(req.headers.authorization, config.apiToken)) throw new HttpError(401, 'Sai token');
      if (p === '/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          freePercent: store.freePercent(),
          transcription: { ...transcripts.status(), live: live.status() },
          activeSessions: store.activeSessions().map((s) => ({
            id: s.id,
            state: s.info.state,
            segments: s.info.segments.length,
            conferenceName: s.info.conferenceName,
            startedBy: s.info.startedBy,
            createdAt: s.info.createdAt,
            inCall: !!s.call,
            dialUri: dialUri(s.id),
          })),
        });
      }
      if (p === '/sessions' && req.method === 'POST') {
        const b = await readJsonBody(req, 100_000, 'Dữ liệu quá lớn');
        if (typeof b.sessionId !== 'string' || typeof b.conferenceName !== 'string') {
          throw new HttpError(400, 'Thiếu sessionId / conferenceName');
        }
        const rawMax = typeof b.maxMinutes === 'number' && Number.isFinite(b.maxMinutes) ? b.maxMinutes : undefined;
        const maxMinutes = rawMax !== undefined ? Math.min(1440, Math.max(1, Math.round(rawMax))) : undefined;
        let s;
        try {
          s = store.create({
            sessionId: b.sessionId,
            conferenceName: b.conferenceName,
            title: typeof b.title === 'string' ? b.title : undefined,
            startedBy: typeof b.startedBy === 'string' ? b.startedBy : null,
            maxMinutes,
          });
        } catch (e) {
          throw new HttpError(409, (e as Error).message);
        }
        return sendJson(res, 200, { dialUri: dialUri(s.id), recording: s.info });
      }
      const stopMatch = p.match(/^\/sessions\/([\w-]+)\/stop$/);
      if (stopMatch && req.method === 'POST') {
        return sendJson(res, 200, await store.stop(stopMatch[1]));
      }
      const keyframeMatch = p.match(/^\/sessions\/([\w-]+)\/keyframe$/);
      if (keyframeMatch && req.method === 'POST') {
        store.get(keyframeMatch[1])?.call?.requestKeyframes();
        return sendJson(res, 200, { ok: true });
      }
      const speakersMatch = p.match(/^\/sessions\/([\w-]+)\/speakers$/);
      if (speakersMatch && req.method === 'POST') {
        const id = speakersMatch[1];
        if (!/^[A-Za-z0-9_-]{6,64}$/.test(id) || (!store.get(id) && !store.read(id))) {
          throw new HttpError(404, 'Không tìm thấy phiên ghi hợp lệ');
        }
        const dir = resolveConfinedPath(recordingsDir(), id);
        if (!dir || !existsSync(dir)) throw new HttpError(404, 'Không tìm thấy thư mục phiên ghi');
        const b = await readJsonBody(req, 2_000_000, 'Timeline người nói quá lớn');
        const raw = Array.isArray(b.samples) ? b.samples : [];
        const samples: SpeakerTimelineSample[] = [];
        for (const item of raw) {
          if (samples.length >= 20_000) break;
          if (!item || typeof item !== 'object') continue;
          const t = Number((item as { t?: unknown }).t);
          const list = (item as { speakers?: unknown }).speakers;
          if (!Number.isFinite(t) || !Array.isArray(list)) continue;
          const speakers = list
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 120))
            .slice(0, 16);
          samples.push({ t: Math.round(t), speakers });
        }
        const speakersPath = resolveConfinedPath(dir, 'speakers.json');
        if (!speakersPath) throw new HttpError(400, 'Đường dẫn speakers.json không hợp lệ');
        atomicWriteJsonSync(speakersPath, samples);
        return sendJson(res, 200, { ok: true, count: samples.length });
      }
      if (p === '/recordings' && req.method === 'GET') return sendJson(res, 200, store.listFromDisk());
      if (p === '/recordings/search' && req.method === 'GET') {
        const raw = url.searchParams.get('mode') ?? 'all';
        const mode: RecordingSearchMode = raw === 'title' || raw === 'content' ? raw : 'all';
        const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
        return sendJson(res, 200, transcripts.search((url.searchParams.get('q') ?? '').slice(0, 200), mode, limit));
      }
      const txMatch = p.match(/^\/recordings\/([\w-]+)\/(transcript|transcribe|summarize)$/);
      if (txMatch) {
        const [, id, action] = txMatch;
        if (action === 'transcript' && req.method === 'GET') {
          const t = transcripts.read(id);
          if (!t) throw new HttpError(404, 'Chưa có transcript');
          return sendJson(res, 200, t);
        }
        if (action !== 'transcript' && req.method === 'POST') {
          try {
            return sendJson(res, 200, transcripts.enqueue(id, action === 'transcribe' ? 'full' : 'summary'));
          } catch (e) {
            throw new HttpError(/Không tìm thấy/.test((e as Error).message) ? 404 : 409, (e as Error).message);
          }
        }
      }
      const recMatch = p.match(/^\/recordings\/([\w-]+)$/);
      if (recMatch) {
        if (req.method === 'GET') {
          const info = store.read(recMatch[1]);
          if (!info) throw new HttpError(404, 'Không tìm thấy bản ghi');
          return sendJson(res, 200, info);
        }
        if (req.method === 'PATCH') {
          const b = await readJsonBody(req, 100_000, 'Dữ liệu quá lớn');
          return sendJson(res, 200, store.update(recMatch[1], {
            title: typeof b.title === 'string' ? b.title : undefined,
            description: typeof b.description === 'string' ? b.description : undefined,
          }));
        }
        if (req.method === 'DELETE') {
          try { store.remove(recMatch[1]); } catch (e) {
            throw new HttpError(/Không tìm thấy/.test((e as Error).message) ? 404 : 409, (e as Error).message);
          }
          return sendJson(res, 200, { ok: true });
        }
      }
      const fileMatch = p.match(/^\/recordings\/([\w-]+)\/files\/([\w.-]+)$/);
      if (fileMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const info = store.read(fileMatch[1]);
        const allowed = info
          ? [
              ...info.segments
                .flatMap((s) => [s.main?.name, s.slides?.name, s.combined?.name, s.transcript?.name])
                .filter(Boolean),
              ...(info.combinedFile?.name ? [info.combinedFile.name] : []),
              'transcript.txt',
              'summary.md',
            ]
          : [];
        if (!info || !allowed.includes(fileMatch[2])) throw new HttpError(404, 'Không có file này');
        const path = resolveConfinedPath(recordingsDir(), fileMatch[1], fileMatch[2]);
        if (!path || !existsSync(path)) throw new HttpError(404, 'File đã bị xóa khỏi ổ đĩa');
        return serveFile(req, res, path);
      }
      throw new HttpError(404, 'Không có API này');
    } catch (e) {
      const status = e instanceof HttpError || e instanceof HttpBodyError ? e.status : 500;
      if (status === 500) console.error(e);
      if (!res.headersSent) sendJson(res, status, { message: (e as Error).message });
    }
  });
  server.headersTimeout = 30_000;
  server.keepAliveTimeout = 65_000;
  server.on('error', (err) => console.error('[recorder-api] Lỗi HTTP server:', err.message));
  server.listen(config.httpPort, config.httpHost, () => console.log(`Recorder API: http://${config.httpHost}:${config.httpPort}`));
  return server;
}
