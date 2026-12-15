// Xử lý webhook nội bộ (Pexip Event Sink & Recorder Events) và /api/health.

import type http from 'node:http';
import { clientIp, readJsonBody, readJsonPayload, sendJson } from '../../../../shared/node/http.ts';
import { verifyBasicAuth } from '../../../../shared/node/security.ts';
import type { RecorderEvent } from '../../../../shared/recording.ts';
import type { OpsState } from '../../application/opsState.ts';
import { config } from '../../config.ts';
import { recorder } from '../../infra/gateways/recorderClient.ts';

export async function tryHandleSystemEndpoint(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  path: string,
  state: OpsState,
): Promise<boolean> {
  if ((path === '/pexip/events' || path === '/api/pexip/events') && req.method === 'POST') {
    const { eventSinkUsername: u, eventSinkPassword: pw } = config.pexip;
    if (!verifyBasicAuth(req.headers.authorization, u, pw)) {
      sendJson(res, 401, { message: 'unauthorized' });
      return true;
    }
    if (!u) {
      const hasForwarded = Boolean(req.headers['x-forwarded-for'] || req.headers['x-real-ip']);
      const peer = clientIp(req, config.security.trustProxy);
      const allowLocalDirect = !config.security.trustProxy && !hasForwarded;
      const isLocal = allowLocalDirect && (peer === '127.0.0.1' || peer === '::1');
      if (!isLocal && !state.isAllowedProxyNode(peer, false)) {
        sendJson(res, 403, { message: 'forbidden' });
        return true;
      }
    }
    const body = await readJsonPayload(req).catch(() => ({}));
    state.onEventSink(body);
    sendJson(res, 200, { status: 'ok' });
    return true;
  }

  if (path === '/api/recorder/events' && req.method === 'POST') {
    if (!recorder.authorizedEvent(req.headers.authorization)) {
      sendJson(res, 401, { message: 'unauthorized' });
      return true;
    }
    const body = await readJsonBody(req, 512_000, 'Sự kiện recorder quá lớn');
    if (typeof body.type !== 'string' || !body.type.trim()) {
      sendJson(res, 400, { message: 'Thiếu trường type hợp lệ trong sự kiện recorder' });
      return true;
    }
    state.onRecorderEvent(body as unknown as RecorderEvent);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (path === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, state.stats());
    return true;
  }

  return false;
}
