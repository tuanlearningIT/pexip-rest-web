// Nhóm route quản lý Lịch họp & Tự động mở phòng (/api/schedules/*).

import type { ScheduledMeeting } from '../../../../shared/cluster.ts';
import { DEFAULT_LAYOUT } from '../../../../shared/constants.ts';
import { can } from '../../../../shared/recording.ts';
import { audit } from '../../application/auditService.ts';
import type { MeetingScheduler } from '../../application/scheduler.ts';
import { AuthError, BadRequestError, OpsError } from '../../domain/errors.ts';
import type { ApiRouter } from '../router.ts';
import { parseTargets } from '../validators.ts';

export function registerScheduleRoutes(router: ApiRouter, scheduler: MeetingScheduler) {
  router.route('GET', '/api/schedules', 'console', () => scheduler.list());

  router.route('POST', '/api/schedules', 'console', (c) => {
    const title = typeof c.body.title === 'string' ? c.body.title.trim() : '';
    const vmrAlias = typeof c.body.vmrAlias === 'string' ? c.body.vmrAlias.trim() : '';
    const startAt = Number(c.body.startAt);
    const endAt = Number(c.body.endAt);
    if (!title || !vmrAlias) throw new BadRequestError('Thiếu tiêu đề hoặc alias phòng họp');
    if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
      throw new BadRequestError('Thời gian kết thúc phải sau thời gian bắt đầu');
    }
    const autoCreateVmr = Boolean(c.body.autoCreateVmr);
    if (autoCreateVmr && !can(c.user!.role, 'admin')) {
      throw new AuthError(403, 'Chỉ Quản trị hệ thống mới được phép bật tùy chọn tự động tạo VMR');
    }
    const existing = typeof c.body.id === 'string' ? scheduler.list().find((x) => x.id === c.body.id) : undefined;
    const item: ScheduledMeeting = {
      id: existing?.id ?? '',
      title,
      description: typeof c.body.description === 'string' ? c.body.description : '',
      vmrAlias,
      autoCreateVmr,
      hostPin: typeof c.body.hostPin === 'string' ? c.body.hostPin : '',
      guestPin: typeof c.body.guestPin === 'string' ? c.body.guestPin : '',
      startAt,
      endAt,
      layout: typeof c.body.layout === 'string' && c.body.layout ? c.body.layout : DEFAULT_LAYOUT,
      bannerText: typeof c.body.bannerText === 'string' ? c.body.bannerText : '',
      templateId: typeof c.body.templateId === 'string' ? c.body.templateId : undefined,
      inviteTargets: Array.isArray(c.body.inviteTargets) && c.body.inviteTargets.length > 0 ? parseTargets(c.body.inviteTargets) : [],
      autoRecord: Boolean(c.body.autoRecord),
      autoEnd: Boolean(c.body.autoEnd),
      status: existing?.status === 'active' ? 'active' : 'scheduled',
      createdBy: existing?.createdBy ?? (c.user!.displayName || c.user!.username),
      createdAt: existing?.createdAt ?? Date.now(),
    };
    const saved = scheduler.save(item);
    audit({ user: c.user!.username, action: 'schedule.save', target: saved.vmrAlias, detail: saved.title, ip: c.ip });
    return saved;
  });

  router.route('POST', '/api/schedules/:id/run-now', 'console', async (c) => {
    const item = scheduler.list().find((x) => x.id === c.params.id);
    if (!item) throw new OpsError('Không tìm thấy lịch họp');
    if (item.autoCreateVmr && !can(c.user!.role, 'admin')) {
      throw new AuthError(403, 'Lịch họp có tự động tạo VMR chỉ Quản trị hệ thống mới được chạy ngay');
    }
    audit({ user: c.user!.username, action: 'schedule.run_now', target: item.vmrAlias, detail: item.title, ip: c.ip });
    await scheduler.startMeeting(item);
    return { ok: true };
  });

  router.route('DELETE', '/api/schedules/:id', 'console', (c) => {
    if (!scheduler.remove(c.params.id)) throw new OpsError('Không tìm thấy lịch họp');
    audit({ user: c.user!.username, action: 'schedule.delete', target: c.params.id, ip: c.ip });
    return { ok: true };
  });
}
