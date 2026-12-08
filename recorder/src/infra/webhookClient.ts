// Gửi webhook sự kiện phiên ghi về Backend với cơ chế retry backoff.

import http from 'node:http';
import https from 'node:https';
import type { RecorderEvent } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { RecorderEventEmitter } from '../domain/ports.ts';

function postEvent(e: RecorderEvent, attempt = 0) {
  if (!config.eventsUrl) return;
  const body = JSON.stringify(e);
  const u = new URL(config.eventsUrl);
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
      if ((res.statusCode ?? 500) >= 500 && attempt < 2) {
        setTimeout(() => postEvent(e, attempt + 1), 2000 * (attempt + 1));
      }
    },
  );
  req.on('error', () => {
    if (attempt < 2) setTimeout(() => postEvent(e, attempt + 1), 2000 * (attempt + 1));
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.end(body);
}

export function createWebhookEmitter(): RecorderEventEmitter {
  return (e: RecorderEvent) => {
    if (e.type !== 'live_transcript') console.log(new Date().toISOString(), 'sự kiện', e.type, e.sessionId);
    postEvent(e);
  };
}
