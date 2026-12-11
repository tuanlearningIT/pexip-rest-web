// Nhóm route quản lý Lịch họp & Tự động mở phòng (/api/schedules/*).

import type {
  ScheduledLifecycleConfig,
  ScheduledMeeting,
  ScheduledRecurrenceFrequency,
  ScheduledRecurrenceRule,
} from '../../../../shared/cluster.ts';
import { DEFAULT_LAYOUT } from '../../../../shared/constants.ts';
import { can } from '../../../../shared/recording.ts';
import { audit } from '../../application/auditService.ts';
import type { MeetingScheduler } from '../../application/scheduler.ts';
import { AuthError, BadRequestError, OpsError } from '../../domain/errors.ts';
import type { ApiRouter } from '../router.ts';
import { parseTargets } from '../validators.ts';

const VALID_FREQUENCIES = new Set<ScheduledRecurrenceFrequency>([
  'none',
  'daily',
  'weekly',
  'weekdays',
  'monthly',
  'custom',
]);
const VALID_OPEN_BEFORE = new Set([0, 5, 10, 15, 30]);
const VALID_CLOSE_AFTER = new Set([0, 15, 30]);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseRecurrence(raw: unknown): ScheduledRecurrenceRule | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const freq = typeof r.frequency === 'string' && VALID_FREQUENCIES.has(r.frequency as ScheduledRecurrenceFrequency)
    ? (r.frequency as ScheduledRecurrenceFrequency)
    : 'none';
  const intervalRaw = Number(r.interval ?? 1);
  const interval = Number.isInteger(intervalRaw) && intervalRaw >= 1 && intervalRaw <= 365 ? intervalRaw : 1;
  const byWeekDays = Array.isArray(r.byWeekDays)
    ? Array.from(
        new Set(
          r.byWeekDays
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      )
    : undefined;
  const until = typeof r.until === 'string' && DATE_KEY_RE.test(r.until.trim()) ? r.until.trim() : undefined;
  const countRaw = r.count !== undefined ? Number(r.count) : undefined;
  const count = countRaw !== undefined && Number.isInteger(countRaw) && countRaw >= 1 && countRaw <= 500 ? countRaw : undefined;
  return {
    frequency: freq,
    interval,
    ...(byWeekDays && byWeekDays.length > 0 ? { byWeekDays } : {}),
    ...(until ? { until } : {}),
    ...(count ? { count } : {}),
  };
}

function parseLifecycle(raw: unknown): ScheduledLifecycleConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const l = raw as Record<string, unknown>;
  const openBefore = Number(l.autoOpenBeforeMinutes ?? 10);
  const closeAfter = Number(l.autoCloseAfterMinutes ?? 15);
  return {
    autoOpenBeforeMinutes: (VALID_OPEN_BEFORE.has(openBefore) ? openBefore : 10) as ScheduledLifecycleConfig['autoOpenBeforeMinutes'],
    autoCloseAfterMinutes: (VALID_CLOSE_AFTER.has(closeAfter) ? closeAfter : 15) as ScheduledLifecycleConfig['autoCloseAfterMinutes'],
    keepOpenWhileActive: l.keepOpenWhileActive !== undefined ? Boolean(l.keepOpenWhileActive) : true,
    lobbyEnabled: Boolean(l.lobbyEnabled),
  };
}

function parseStringArray(raw: unknown, maxItems = 200, maxLen = 128): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((x): x is string => typeof x === 'string')
    .map((s) => s.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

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
    const excludedDates = Array.isArray(c.body.excludedDates)
      ? Array.from(
          new Set(
            c.body.excludedDates
              .filter((d): d is string => typeof d === 'string' && DATE_KEY_RE.test(d.trim()))
              .map((d) => d.trim()),
          ),
        ).slice(0, 500)
      : existing?.excludedDates;
    const extendedRaw = c.body.extendedMinutes !== undefined ? Number(c.body.extendedMinutes) : existing?.extendedMinutes;
    const extendedMinutes =
      extendedRaw !== undefined && Number.isFinite(extendedRaw) && extendedRaw >= 0 && extendedRaw <= 1440
        ? Math.round(extendedRaw)
        : undefined;
    const manualOpenedRaw =
      c.body.manualOpenedAt !== undefined ? Number(c.body.manualOpenedAt) : existing?.manualOpenedAt;
    const manualOpenedAt =
      manualOpenedRaw !== undefined && Number.isFinite(manualOpenedRaw) && manualOpenedRaw > 0
        ? manualOpenedRaw
        : undefined;
    const maxBwRaw =
      c.body.maxBandwidthKbps !== undefined ? Number(c.body.maxBandwidthKbps) : existing?.maxBandwidthKbps;
    const maxBandwidthKbps =
      maxBwRaw !== undefined && Number.isFinite(maxBwRaw) && maxBwRaw >= 64 && maxBwRaw <= 100_000
        ? Math.round(maxBwRaw)
        : undefined;
    const nextStatus =
      c.body.status === 'cancelled'
        ? 'cancelled'
        : existing?.status === 'active'
          ? 'active'
          : 'scheduled';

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
      inviteTargets:
        Array.isArray(c.body.inviteTargets) && c.body.inviteTargets.length > 0 ? parseTargets(c.body.inviteTargets) : [],
      autoRecord: Boolean(c.body.autoRecord),
      autoEnd: Boolean(c.body.autoEnd),
      status: nextStatus,
      createdBy: existing?.createdBy ?? (c.user!.displayName || c.user!.username),
      createdAt: existing?.createdAt ?? Date.now(),
      startedAtActual: existing?.startedAtActual,
      endedAtActual: existing?.endedAtActual,
      lastRunDateKey: existing?.lastRunDateKey,
      allDay: c.body.allDay !== undefined ? Boolean(c.body.allDay) : existing?.allDay,
      timezone: typeof c.body.timezone === 'string' && c.body.timezone.trim() ? c.body.timezone.trim().slice(0, 64) : existing?.timezone,
      vmrMode: c.body.vmrMode === 'static' || c.body.vmrMode === 'dynamic' ? c.body.vmrMode : existing?.vmrMode,
      vmrId: typeof c.body.vmrId === 'string' && c.body.vmrId.trim() ? c.body.vmrId.trim().slice(0, 128) : existing?.vmrId,
      vmrName: typeof c.body.vmrName === 'string' && c.body.vmrName.trim() ? c.body.vmrName.trim().slice(0, 160) : existing?.vmrName,
      endpointIds: parseStringArray(c.body.endpointIds) ?? existing?.endpointIds,
      participants: parseStringArray(c.body.participants) ?? existing?.participants,
      color: typeof c.body.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.body.color.trim()) ? c.body.color.trim() : existing?.color,
      lifecycle: parseLifecycle(c.body.lifecycle) ?? existing?.lifecycle,
      recurrence: parseRecurrence(c.body.recurrence) ?? existing?.recurrence,
      excludedDates,
      extendedMinutes,
      manualOpenedAt,
      seriesId: typeof c.body.seriesId === 'string' && c.body.seriesId.trim() ? c.body.seriesId.trim().slice(0, 128) : existing?.seriesId,
      systemLocation:
        typeof c.body.systemLocation === 'string' && c.body.systemLocation.trim()
          ? c.body.systemLocation.trim().slice(0, 128)
          : existing?.systemLocation,
      maxBandwidthKbps,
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
