// Nhóm route Quản trị hệ thống: Người dùng, Audit Log, VMR CRUD, IVR Themes và Lịch sử CDR.

import { audit, readAudit } from '../../application/auditService.ts';
import type { Auth } from '../../application/auth/authService.ts';
import type { OpsState } from '../../application/opsState.ts';
import {
  buildSystemConfigSummary,
  runSystemPreflightCheck,
} from '../../application/systemDiagnosticsService.ts';
import type { ApiRouter } from '../router.ts';

export function registerAdminRoutes(router: ApiRouter, auth: Auth, state: OpsState) {
  // --- Chẩn đoán cấu hình hệ thống (chỉ đọc, đã lọc bí mật) ---
  router.route('GET', '/api/admin/system-config', 'admin', () => buildSystemConfigSummary());
  router.route('POST', '/api/admin/system-check', 'admin', async (c) => {
    const result = await runSystemPreflightCheck();
    const okCount = result.items.filter((i) => i.status === 'ok').length;
    audit({
      user: c.user!.username,
      action: 'system.preflight_check',
      target: 'system-config',
      detail: `${okCount}/${result.items.length} mục đạt`,
      ip: c.ip,
    });
    return result;
  });

  // --- Người dùng ---
  router.route('GET', '/api/users', 'admin', () => auth.list());
  router.route('POST', '/api/users', 'admin', async (c) => {
    const u = await auth.create(c.body);
    audit({ user: c.user!.username, action: 'user.create', target: u.username, detail: `vai trò ${u.role}`, ip: c.ip });
    return u;
  });
  router.route('PATCH', '/api/users/:id', 'admin', async (c) => {
    const { user, changes } = await auth.update(c.user!, c.params.id, c.body, c.token);
    audit({ user: c.user!.username, action: 'user.update', target: user.username, detail: changes.join(', '), ip: c.ip });
    return user;
  });
  router.route('DELETE', '/api/users/:id', 'admin', (c) => {
    const u = auth.remove(c.user!, c.params.id);
    audit({ user: c.user!.username, action: 'user.delete', target: u.username, ip: c.ip });
    return { ok: true };
  });

  // --- Nhật ký kiểm toán ---
  router.route('GET', '/api/audit', 'audit.view', (c) => {
    const num = (k: string) => (c.query.get(k) ? Number(c.query.get(k)) : undefined);
    return readAudit({
      from: num('from'),
      to: num('to'),
      user: c.query.get('user') || undefined,
      q: c.query.get('q') || undefined,
      limit: num('limit'),
    });
  });

  // --- Quản trị VMR CRUD & IVR Themes ---
  router.route('GET', '/api/admin/vmrs', 'admin', () => state.listVmrs());
  router.route('POST', '/api/admin/vmrs', 'admin', async (c) => {
    const r = await state.createVmr(c.body);
    audit({ user: c.user!.username, action: 'vmr.create', target: String(c.body.name ?? ''), ip: c.ip });
    return r;
  });
  router.route('PATCH', '/api/admin/vmrs/:id', 'admin', async (c) => {
    const r = await state.updateVmr(c.params.id, c.body);
    audit({ user: c.user!.username, action: 'vmr.update', target: c.params.id, ip: c.ip });
    return r;
  });
  router.route('DELETE', '/api/admin/vmrs/:id', 'admin', async (c) => {
    const r = await state.deleteVmr(c.params.id);
    audit({ user: c.user!.username, action: 'vmr.delete', target: c.params.id, ip: c.ip });
    return r;
  });
  router.route('GET', '/api/admin/ivr-themes', 'admin', () => state.listIvrThemes());
  router.route('POST', '/api/admin/ivr-themes/publish', 'admin', async (c) => {
    const theme = await state.publishIvrTheme(c.body);
    audit({
      user: c.user!.username,
      action: 'ivr_theme.publish',
      target: `${theme.name} (#${theme.id})`,
      ip: c.ip,
    });
    return theme;
  });
  router.route('POST', '/api/admin/custom-layouts', 'admin', (c) => {
    const def = state.saveCustomLayout(c.body);
    audit({ user: c.user!.username, action: 'custom_layout.save', target: def.name, ip: c.ip });
    return def;
  });
  router.route('DELETE', '/api/admin/custom-layouts/:name', 'admin', (c) => {
    const r = state.deleteCustomLayout(c.params.name);
    audit({ user: c.user!.username, action: 'custom_layout.delete', target: c.params.name, ip: c.ip });
    return r;
  });

  // --- Lịch sử Cuộc họp / CDR ---
  router.route('GET', '/api/admin/cdr/conferences', 'audit.view', (c) =>
    state.queryCdrConferences({
      from: c.query.get('from') || undefined,
      to: c.query.get('to') || undefined,
      q: c.query.get('q') || undefined,
      limit: c.query.get('limit') ? Number(c.query.get('limit')) : undefined,
    }),
  );
  router.route('GET', '/api/admin/cdr/participants', 'audit.view', (c) =>
    state.queryCdrParticipants({
      conferenceName: c.query.get('conferenceName') || undefined,
      from: c.query.get('from') || undefined,
      to: c.query.get('to') || undefined,
      limit: c.query.get('limit') ? Number(c.query.get('limit')) : undefined,
    }),
  );
}
