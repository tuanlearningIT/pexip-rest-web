// Nhóm route xác thực & cấu hình công khai (/api/auth/*).

import type http from 'node:http';
import { ROLE_PERMISSIONS } from '../../../../shared/recording.ts';
import { audit } from '../../application/auditService.ts';
import type { Auth } from '../../application/auth/authService.ts';
import { sessionCookie } from '../../application/auth/cookie.ts';
import type { OpsState } from '../../application/opsState.ts';
import { config } from '../../config.ts';
import { recorder } from '../../infra/gateways/recorderClient.ts';
import type { ApiRouter } from '../router.ts';

function isHttpsRequest(req: http.IncomingMessage): boolean {
  if (config.security.trustProxy) {
    const proto = req.headers['x-forwarded-proto'];
    const first = Array.isArray(proto) ? proto[0] : proto;
    if (typeof first === 'string' && first.split(',')[0].trim().toLowerCase() === 'https') {
      return true;
    }
  }
  return Boolean((req.socket as { encrypted?: boolean } | undefined)?.encrypted);
}

export function registerAuthRoutes(router: ApiRouter, auth: Auth, state: OpsState) {
  router.route('GET', '/api/auth/config', null, () => ({
    authDisabled: auth.isDisabled(),
    branding: state.getBranding(),
    recorderEnabled: recorder.enabled(),
  }));

  router.route('POST', '/api/auth/login', null, async (c) => {
    try {
      const { session, user } = await auth.login(c.body.username, c.body.password, c.ip);
      c.res.setHeader('Set-Cookie', sessionCookie(session.token, 60 * 60 * 24 * 30, isHttpsRequest(c.req)));
      audit({ user: user.username, action: 'auth.login', target: user.username, ip: c.ip });
      return { user, permissions: ROLE_PERMISSIONS[user.role], authDisabled: auth.isDisabled() };
    } catch (e) {
      const name = typeof c.body.username === 'string' ? c.body.username.slice(0, 64) : '?';
      audit({ user: name, action: 'auth.login_failed', target: name, detail: (e as Error).message, ip: c.ip });
      throw e;
    }
  });

  router.route('POST', '/api/auth/logout', null, (c) => {
    if (c.token) auth.logout(c.token);
    c.res.setHeader('Set-Cookie', sessionCookie('', 0, isHttpsRequest(c.req)));
    if (c.user) audit({ user: c.user.username, action: 'auth.logout', target: c.user.username, ip: c.ip });
    return { ok: true };
  });

  router.route('GET', '/api/auth/me', 'login', (c) => ({
    user: c.user,
    permissions: ROLE_PERMISSIONS[c.user!.role],
    authDisabled: auth.isDisabled(),
  }));

  router.route('POST', '/api/auth/password', 'login', async (c) => {
    await auth.changeOwnPassword(c.user!, c.body.oldPassword, c.body.newPassword, c.token);
    audit({ user: c.user!.username, action: 'auth.password_changed', target: c.user!.username, ip: c.ip });
    return { ok: true };
  });
}
