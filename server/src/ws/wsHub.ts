// WebSocket /ws: đẩy snapshot cụm + cập nhật realtime cho người có quyền console.

import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerEvent } from '../../../shared/cluster.ts';
import { can } from '../../../shared/recording.ts';
import type { Auth } from '../application/auth/authService.ts';
import { sessionToken } from '../application/auth/cookie.ts';
import type { OpsState } from '../application/opsState.ts';
import { config } from '../config.ts';
import { isAllowedOrigin } from '../http/originPolicy.ts';

export interface WsHub {
  broadcast: (e: ServerEvent) => void;
  close: () => void;
}

export function createWsHub(server: http.Server, auth: Auth, state: OpsState): WsHub {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info, cb) => {
      if (
        !isAllowedOrigin(info.req, {
          allowedOrigins: config.security.allowedOrigins,
          trustProxy: config.security.trustProxy,
          requireForWebSocket: true,
        })
      ) {
        return cb(false, 403, 'Origin không được phép');
      }
      const u = auth.resolve(sessionToken(info.req.headers.cookie));
      if (!u) return cb(false, 401, 'Chưa đăng nhập');
      if (!can(u.role, 'console')) return cb(false, 403, 'Không có quyền');
      cb(true);
    },
  });

  const WS_MAX_BUFFERED_SOFT = 1 * 1024 * 1024;
  const WS_MAX_BUFFERED_HARD = 4 * 1024 * 1024;

  const broadcast = (e: ServerEvent) => {
    const data = JSON.stringify(e);
    for (const c of wss.clients) {
      if (c.readyState !== WebSocket.OPEN) continue;
      if (c.bufferedAmount >= WS_MAX_BUFFERED_HARD) {
        c.terminate();
        continue;
      }
      if (c.bufferedAmount >= WS_MAX_BUFFERED_SOFT) continue;
      c.send(data);
    }
  };

  wss.on('connection', (ws, req) => {
    let isAlive = true;
    let missedPings = 0;
    const markAlive = () => {
      isAlive = true;
      missedPings = 0;
    };
    ws.on('pong', markAlive);
    ws.on('message', (raw) => {
      const txt = typeof raw === 'string' ? raw : raw.toString('utf8');
      if (txt === 'pong' || txt.includes('"pong"')) markAlive();
    });
    ws.on('error', () => ws.terminate());
    ws.send(JSON.stringify({ type: 'snapshot', data: state.snapshot() } satisfies ServerEvent));
    const token = sessionToken(req.headers.cookie);
    const ping = setInterval(() => {
      const u = auth.resolve(token, false);
      if (!u || !can(u.role, 'console')) {
        ws.close(4001, 'session');
        return;
      }
      if (!isAlive) {
        missedPings += 1;
        if (missedPings >= 2) {
          ws.terminate();
          return;
        }
      } else {
        missedPings = 0;
      }
      isAlive = false;
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() } satisfies ServerEvent));
      }
    }, 25_000);
    ping.unref();
    ws.on('close', () => clearInterval(ping));
  });

  return {
    broadcast,
    close: () => {
      for (const c of wss.clients) c.terminate();
      wss.close();
    },
  };
}
