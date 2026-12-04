// Gửi webhook sự kiện phiên ghi về Backend với cơ chế retry backoff.

import http from 'node:http';
import https from 'node:https';
import type { RecorderEvent } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { RecorderEventEmitter } from '../domain/ports.ts';

function postEvent(e: RecorderEvent, attempt = 0) {
  if (!config.eventsUrl) return;
  let u: URL;
  try {
    u = new URL(config.eventsUrl);
  } catch {
    console.error(`[webhook] BACKEND_EVENTS_URL không hợp lệ: "${config.eventsUrl}"`);
    return;
  }
  const body = JSON.stringify(e);
  const lib = u.protocol === 'https:' ? https : http;
  const req = lib.request(
    u,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Authorization: `Bearer ${config.apiToken}`,
      },
      timeout: 5000,
    },
    (res) => {
      res.resume();
      const status = res.statusCode ?? 500;
      if (status >= 400) {
        console.error(`[webhook] Lỗi gửi ${e.type} tới ${config.eventsUrl}: HTTP ${status}`);
      }
      if (status >= 500 && attempt < 2) {
        setTimeout(() => postEvent(e, attempt + 1), 2000 * (attempt + 1));
      }
    },
  );
  req.on('error', (err) => {
    console.error(`[webhook] Không gửi được ${e.type} tới ${config.eventsUrl}: ${err.message}`);
    if (attempt < 2) setTimeout(() => postEvent(e, attempt + 1), 2000 * (attempt + 1));
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.end(body);
}

export function createWebhookEmitter(): RecorderEventEmitter {
  return (e: RecorderEvent) => {
    console.log(new Date().toISOString(), 'sự kiện', e.type, e.sessionId);
    postEvent(e);
  };
}
