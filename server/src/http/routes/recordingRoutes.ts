// Nhóm route bản ghi hình Dual-Stream (/api/recordings/*) và handler stream Range file.

import type http from 'node:http';
import { clientIp } from '../../../../shared/node/http.ts';
import type { UserInfo } from '../../../../shared/recording.ts';
import { audit } from '../../application/auditService.ts';
import type { Auth } from '../../application/auth/authService.ts';
import { config } from '../../config.ts';
import { BadRequestError, OpsError } from '../../domain/errors.ts';
import { recorder } from '../../infra/gateways/recorderClient.ts';
import type { ApiRouter } from '../router.ts';

function ensureRecorderEnabled() {
  if (!recorder.enabled()) {
    throw new OpsError('Chưa cấu hình máy chủ Recording (RECORDER_URL, RECORDER_API_TOKEN trong server/.env)');
  }
}

export async function handleRecordingFileStream(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  auth: Auth,
  user: UserInfo | null,
  id: string,
  name: string,
  download: boolean,
) {
  const u = auth.require(user, 'recordings.view');
  ensureRecorderEnabled();
  const range = req.headers.range;
  if (req.method === 'GET' && (download || !range || /^bytes=0-/.test(range))) {
    audit({ user: u.username, action: download ? 'recording.download' : 'recording.play', target: id, detail: name, ip: clientIp(req, config.security.trustProxy) });
  }
  await recorder.pipeFile(id, name, req, res, download);
}

export function registerRecordingRoutes(router: ApiRouter) {
  router.route('GET', '/api/recordings', 'recordings.view', () => { ensureRecorderEnabled(); return recorder.list(); });
  router.route('GET', '/api/recordings/health', 'recordings.view', () => { ensureRecorderEnabled(); return recorder.health(); });
  // Tìm theo tiêu đề (tên, mô tả, phòng, người ghi) và/hoặc nội dung (transcript + tóm tắt), không phân biệt dấu.
  router.route('GET', '/api/recordings/search', 'recordings.view', (c) => {
    ensureRecorderEnabled();
    const q = String(c.query.get('q') ?? '').slice(0, 200);
    const m = String(c.query.get('mode') ?? 'all');
    const mode = m === 'title' || m === 'content' ? m : 'all';
    return recorder.search(q, mode, Math.min(500, Number(c.query.get('limit')) || 200));
  });
  router.route('GET', '/api/recordings/:id', 'recordings.view', (c) => { ensureRecorderEnabled(); return recorder.get(c.params.id); });

  router.route('GET', '/api/recordings/:id/transcript', 'recordings.view', (c) => {
    ensureRecorderEnabled();
    return recorder.transcript(c.params.id);
  });
  router.route('POST', '/api/recordings/:id/transcribe', 'recordings.edit', async (c) => {
    ensureRecorderEnabled();
    const r = await recorder.transcribe(c.params.id);
    audit({ user: c.user!.username, action: 'recording.transcribe', target: c.params.id, detail: r.title, ip: c.ip });
    return r;
  });
  router.route('POST', '/api/recordings/:id/summarize', 'recordings.edit', async (c) => {
    ensureRecorderEnabled();
    const r = await recorder.summarize(c.params.id);
    audit({ user: c.user!.username, action: 'recording.summarize', target: c.params.id, detail: r.title, ip: c.ip });
    return r;
  });

  router.route('PATCH', '/api/recordings/:id', 'recordings.edit', async (c) => {
    ensureRecorderEnabled();
    const b: { title?: string; description?: string } = {};
    if (c.body.title !== undefined) {
      if (typeof c.body.title !== 'string' || !c.body.title.trim() || c.body.title.length > 200) {
        throw new BadRequestError('Tên bản ghi 1–200 ký tự');
      }
      b.title = c.body.title.trim();
    }
    if (c.body.description !== undefined) {
      if (typeof c.body.description !== 'string' || c.body.description.length > 4000) {
        throw new BadRequestError('Mô tả tối đa 4000 ký tự');
      }
      b.description = c.body.description;
    }
    const r = await recorder.update(c.params.id, b);
    audit({ user: c.user!.username, action: 'recording.edit', target: c.params.id, detail: Object.keys(b).join(', '), ip: c.ip });
    return r;
  });

  router.route('DELETE', '/api/recordings/:id', 'recordings.delete', async (c) => {
    ensureRecorderEnabled();
    const info = await recorder.get(c.params.id);
    if (info.state === 'recording' || info.state === 'waiting' || info.state === 'finalizing') {
      throw new OpsError('Bản ghi đang ghi, hãy dừng ghi trước khi xóa');
    }
    await recorder.remove(c.params.id);
    audit({ user: c.user!.username, action: 'recording.delete', target: c.params.id, detail: info.title, ip: c.ip });
    return { ok: true };
  });
}
