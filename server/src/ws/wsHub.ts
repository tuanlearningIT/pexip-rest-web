// WebSocket /ws: đẩy snapshot cụm + cập nhật realtime cho người có quyền console.

import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerEvent } from '../../../shared/cluster.ts';
import { can } from '../../../shared/recording.ts';
import type { Auth } from '../application/auth/authService.ts';
import { sessionToken } from '../application/auth/cookie.ts';
import type { OpsState } from '../application/opsState.ts';

export interface WsHub {
  broadcast: (e: ServerEvent) => void;
  close: () => void;
}

export function createWsHub(server: http.Server, auth: Auth, state: OpsState): WsHub {
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    verifyClient: (info, cb) => {
      const u = auth.resolve(sessionToken(info.req.headers.cookie));
      if (!u) return cb(false, 401, 'Chưa đăng nhập');
      if (!can(u.role, 'console')) return cb(false, 403, 'Không có quyền');
      cb(true);
    },
  });

  const broadcast = (e: ServerEvent) => {
    const data = JSON.stringify(e);
    for (const c of wss.clients) if (c.readyState === WebSocket.OPEN) c.send(data);
  };

  wss.on('connection', (ws, req) => {
    let isAlive = true;
    ws.on('pong', () => {
      isAlive = true;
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
        ws.terminate();
        return;
      }
      isAlive = false;
      if (ws.readyState === WebSocket.OPEN) ws.ping();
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
