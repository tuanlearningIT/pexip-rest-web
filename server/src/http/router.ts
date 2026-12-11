// Bộ định tuyến REST API nhẹ kèm kiểm tra RBAC và tự động ghi Audit Log.

import type http from 'node:http';
import { clientIp, readJsonBody, sendJson } from '../../../shared/node/http.ts';
import type { Permission, UserInfo } from '../../../shared/recording.ts';
import { audit } from '../application/auditService.ts';
import type { Auth } from '../application/auth/authService.ts';
import type { OpsState } from '../application/opsState.ts';
import { config } from '../config.ts';
import { AuthError } from '../domain/errors.ts';
import { assertSafeOrigin } from './originPolicy.ts';

export interface RouteCtx {
  params: Record<string, string>;
  body: Record<string, unknown>;
  query: URLSearchParams;
  user: UserInfo | null;
  token?: string;
  ip: string;
  req: http.IncomingMessage;
  res: http.ServerResponse;
}

export type RouteHandler = (c: RouteCtx) => Promise<unknown> | unknown;

interface RouteDef {
  method: string;
  re: RegExp;
  keys: string[];
  perm: Permission | 'login' | null;
  fn: RouteHandler;
  audit?: string;
}

export class ApiRouter {
  private routes: RouteDef[] = [];

  route(method: string, pattern: string, perm: RouteDef['perm'], fn: RouteHandler, auditAction?: string) {
    const keys: string[] = [];
    const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k: string) => { keys.push(k); return '([^/]+)'; })}$`);
    this.routes.push({ method, re, keys, perm, fn, audit: auditAction });
  }

  postConsole(pattern: string, fn: (p: Record<string, string>, b: Record<string, unknown>, c: RouteCtx) => unknown) {
    this.route('POST', pattern, 'console', (c) => fn(c.params, c.body, c), pattern.replace(/^\/api\//, ''));
  }

  async dispatch(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    auth: Auth,
    state: OpsState,
    user: UserInfo | null,
    token: string | undefined,
  ): Promise<void> {
    const path = url.pathname;
    assertSafeOrigin(req, {
      allowedOrigins: config.security.allowedOrigins,
      trustProxy: config.security.trustProxy,
    });
    const hasBody = Number(req.headers['content-length'] ?? 0) > 0 || req.headers['transfer-encoding'] !== undefined;
    if (
      req.method !== 'GET' &&
      req.method !== 'HEAD' &&
      hasBody &&
      !String(req.headers['content-type'] ?? '').startsWith('application/json')
    ) {
      return sendJson(res, 415, { message: 'Chỉ nhận application/json' });
    }

    let pathMatched = false;
    for (const r of this.routes) {
      const mm = path.match(r.re);
      if (!mm) continue;
      pathMatched = true;
      if (r.method !== req.method) continue;

      if (r.perm === 'login') {
        if (!user) throw new AuthError(401, 'Chưa đăng nhập');
      } else if (r.perm) {
        auth.require(user, r.perm);
      }

      let params: Record<string, string>;
      try {
        params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(mm[i + 1])]));
      } catch {
        throw new AuthError(400, 'Tham số URL không hợp lệ');
      }
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readJsonBody(req);
      const ctx: RouteCtx = {
        params,
        body,
        query: url.searchParams,
        user,
        token,
        ip: clientIp(req, config.security.trustProxy),
        req,
        res,
      };
      const result = await r.fn(ctx);

      if (r.audit && user) {
        const detail = JSON.stringify(body);
        audit({
          user: user.username,
          action: `console.${r.audit.replace(/\/:\w+/g, '').replace(/\//g, '.')}`,
          target: state.auditTarget(params, body),
          detail: detail === '{}' ? undefined : detail.slice(0, 500),
          ip: ctx.ip,
        });
      }
      return sendJson(res, 200, result ?? { status: 'ok' });
    }
    return sendJson(res, pathMatched ? 405 : 404, {
      message: pathMatched ? 'Phương thức không hỗ trợ' : 'Không có API này',
    });
  }
}
