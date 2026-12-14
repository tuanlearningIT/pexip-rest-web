// Bộ lập lịch cuộc họp tự động (Auto-Meeting Scheduler):
// Chạy nền trên server (chu kỳ 15s), tự tạo VMR (nếu chọn), tự mở phòng & Dial-out,
// áp dụng Layout/Banner, bật Ghi hình Dual-Stream, và tự đóng phòng khi hết giờ (hỗ trợ cả lịch lặp lại).

import type { ScheduledMeeting } from '../../../shared/cluster.ts';
import type { OpsRepository } from '../domain/ports.ts';
import { audit } from './auditService.ts';
import type { OpsState } from './opsState.ts';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

export function formatScheduleDateKey(epochMs: number): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyEndMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).getTime();
}

function addDaysLocal(d: Date, delta: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + delta);
  return next;
}

function isRecurring(item: ScheduledMeeting): boolean {
  return Boolean(item.recurrence && item.recurrence.frequency !== 'none');
}

export interface OccurrenceWindow {
  dateKey: string;
  startAt: number;
  endAt: number;
}

/**
 * Xác định khung thời gian (startAt, endAt) hiện hành hoặc gần nhất cho lịch họp (đơn hoặc lặp lại).
 * Tôn trọng recurrence (daily/weekdays/weekly/monthly/custom), interval, until, count, excludedDates và extendedMinutes.
 */
export function resolveOccurrenceWindow(item: ScheduledMeeting, nowMs: number): OccurrenceWindow | null {
  const durationMs = Math.max(MS_PER_MINUTE, item.endAt - item.startAt) + (item.extendedMinutes ?? 0) * MS_PER_MINUTE;
  const openBeforeMs = (item.lifecycle?.autoOpenBeforeMinutes ?? 0) * MS_PER_MINUTE;
  const closeAfterMs = (item.lifecycle?.autoCloseAfterMinutes ?? 0) * MS_PER_MINUTE;

  if (!isRecurring(item)) {
    const dk = formatScheduleDateKey(item.startAt);
    if (item.excludedDates?.includes(dk)) return null;
    return { dateKey: dk, startAt: item.startAt, endAt: item.startAt + durationMs };
  }

  const rule = item.recurrence!;
  const interval = Math.max(1, rule.interval || 1);
  const excluded = new Set(item.excludedDates ?? []);
  const untilMs = rule.until ? parseDateKeyEndMs(rule.until) : Number.POSITIVE_INFINITY;
  const maxCount = rule.count ?? 500;
  const baseDate = new Date(item.startAt);
  const baseHours = baseDate.getHours();
  const baseMinutes = baseDate.getMinutes();
  const baseSeconds = baseDate.getSeconds();
  const baseDayStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const baseDow = baseDayStart.getDay();
  const baseDom = baseDayStart.getDate();
  const customDays = new Set(
    rule.byWeekDays && rule.byWeekDays.length > 0 ? rule.byWeekDays : [baseDow],
  );

  // Quét từ ngày bắt đầu tới ngày hôm sau của nowMs (giới hạn an toàn tối đa 4000 ngày)
  const searchUpperMs = Math.min(untilMs, nowMs + MS_PER_DAY);
  if (searchUpperMs < item.startAt) return null;

  let matchedCount = 0;
  let candidate: OccurrenceWindow | null = null;
  let cursor = new Date(baseDayStart);
  let steps = 0;

  while (cursor.getTime() <= searchUpperMs && matchedCount < maxCount && steps < 4000) {
    steps += 1;
    const daysSinceBase = Math.round((cursor.getTime() - baseDayStart.getTime()) / MS_PER_DAY);
    const dow = cursor.getDay();
    let matches = false;

    if (rule.frequency === 'daily') {
      matches = daysSinceBase % interval === 0;
    } else if (rule.frequency === 'weekdays') {
      matches = dow >= 1 && dow <= 5;
    } else if (rule.frequency === 'weekly') {
      matches = dow === baseDow && Math.floor(daysSinceBase / 7) % interval === 0;
    } else if (rule.frequency === 'monthly') {
      const monthsDiff =
        (cursor.getFullYear() - baseDayStart.getFullYear()) * 12 +
        (cursor.getMonth() - baseDayStart.getMonth());
      matches = cursor.getDate() === baseDom && monthsDiff >= 0 && monthsDiff % interval === 0;
    } else if (rule.frequency === 'custom') {
      matches = customDays.has(dow) && Math.floor(daysSinceBase / 7) % interval === 0;
    }

    if (matches) {
      const occStart = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate(),
        baseHours,
        baseMinutes,
        baseSeconds,
        0,
      ).getTime();
      if (occStart >= item.startAt && occStart <= untilMs) {
        matchedCount += 1;
        const dk = formatScheduleDateKey(occStart);
        if (!excluded.has(dk)) {
          const occEnd = occStart + durationMs;
          const activeFrom = occStart - openBeforeMs;
          const activeUntil = occEnd + closeAfterMs + MS_PER_MINUTE;
          if (nowMs >= activeFrom && nowMs <= activeUntil) {
            return { dateKey: dk, startAt: occStart, endAt: occEnd };
          }
          if (occStart <= nowMs) {
            candidate = { dateKey: dk, startAt: occStart, endAt: occEnd };
          }
        }
      }
    }
    cursor = addDaysLocal(cursor, 1);
  }

  return candidate;
}

export class MeetingScheduler {
  private timer: ReturnType<typeof setInterval> | undefined;
  private busyIds = new Set<string>();

  constructor(
    private readonly repo: OpsRepository,
    private readonly state: OpsState,
  ) {}

  start() {
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }

  list(): ScheduledMeeting[] {
    return this.repo.listSchedules().sort((a, b) => a.startAt - b.startAt);
  }

  save(input: ScheduledMeeting): ScheduledMeeting {
    return this.repo.upsertSchedule(input);
  }

  remove(id: string): boolean {
    return this.repo.deleteSchedule(id);
  }

  async tick(now = Date.now()) {
    const list = this.repo.listSchedules();

    for (const item of list) {
      if (this.busyIds.has(item.id)) continue;
      if (item.status === 'cancelled') continue;

      const occ = resolveOccurrenceWindow(item, now);
      if (!occ) continue;

      const recurring = isRecurring(item);
      const openBeforeMs = (item.lifecycle?.autoOpenBeforeMinutes ?? 0) * MS_PER_MINUTE;
      const closeAfterMs = (item.lifecycle?.autoCloseAfterMinutes ?? 0) * MS_PER_MINUTE;
      const openAt = occ.startAt - openBeforeMs;
      const lateStartLimit = Math.min(occ.endAt, occ.startAt + 15 * MS_PER_MINUTE);
      const effectiveEndAt = occ.endAt + closeAfterMs;

      // 1. Tự động mở phòng khi tới giờ bắt đầu (hoặc sớm hơn theo autoOpenBeforeMinutes)
      const eligibleToStart =
        (item.status === 'scheduled' || (recurring && item.status === 'completed')) &&
        item.lastRunDateKey !== occ.dateKey;
      if (eligibleToStart && now >= openAt && now <= lateStartLimit) {
        void this.startMeeting(item, occ.dateKey);
        continue;
      }

      // 2. Tự động kết thúc cuộc họp khi hết giờ (nếu bật autoEnd và không giữ phòng khi còn người)
      if (item.status === 'active' && item.autoEnd && now >= effectiveEndAt) {
        if (item.lifecycle?.keepOpenWhileActive) {
          const activeConf = this.state.findConference(item.vmrAlias);
          if (activeConf) {
            const hasLiveParticipants = this.state
              .snapshot()
              .participants.some(
                (p) =>
                  p.conferenceId === activeConf.id &&
                  p.state === 'connected' &&
                  !p.isControlSession &&
                  !p.isStreaming,
              );
            if (hasLiveParticipants) {
              continue;
            }
          }
        }
        void this.endMeeting(item);
        continue;
      }

      // 3. Quá giờ kết thúc mà không autoEnd → chuyển trạng thái (hoặc quay lại scheduled nếu lặp lại)
      if (item.status === 'active' && !item.autoEnd && now >= effectiveEndAt + MS_PER_MINUTE) {
        this.repo.upsertSchedule({
          ...item,
          status: recurring ? 'scheduled' : 'completed',
          endedAtActual: now,
        });
      }
    }
  }

  private patchIfStillExists(id: string, patch: Partial<ScheduledMeeting>): void {
    const latest = this.repo.listSchedules().find((s) => s.id === id);
    if (!latest) return;
    this.repo.upsertSchedule({ ...latest, ...patch });
  }

  async startMeeting(item: ScheduledMeeting, occurrenceDateKey?: string) {
    if (this.busyIds.has(item.id)) return;
    this.busyIds.add(item.id);
    try {
      const storeData = this.repo.read();
      const linkedTpl = item.templateId ? storeData.templates.find((t) => t.id === item.templateId) : undefined;

      if (item.autoCreateVmr) {
        const vmrs = await this.state.listVmrs().catch(() => []);
        const exists = vmrs.some(
          (v) =>
            v.name.toLowerCase() === item.vmrAlias.toLowerCase() ||
            v.aliases.some((a) => a.toLowerCase() === item.vmrAlias.toLowerCase()),
        );
        if (!exists) {
          const defaultIvrThemeId = storeData.branding.defaultIvrThemeId;
          await this.state.createVmr({
            name: item.vmrAlias,
            description: item.description?.trim() || item.title,
            aliases: [item.vmrAlias],
            pin: item.hostPin ?? '',
            guest_pin: item.guestPin ?? '',
            allow_guests: true,
            ...(defaultIvrThemeId ? { ivr_theme: `/api/admin/configuration/v1/ivr_theme/${defaultIvrThemeId}/` } : {}),
          });
        }
      }

      // Gọi ra danh sách điểm cầu mời (ưu tiên danh sách trên lịch; fallback sang mẫu cuộc họp nếu gắn templateId)
      let targets = item.inviteTargets;
      if (targets.length === 0 && linkedTpl && linkedTpl.participantIds.length > 0) {
        targets = storeData.addressEntries
          .filter((a) => linkedTpl.participantIds.includes(a.id))
          .map((a) => ({
            alias: a.alias,
            protocol: a.protocol,
            displayName: a.name,
            role: a.defaultRole,
            dtmf: a.dtmf,
            source: 'addressbook' as const,
          }));
      }
      if (targets.length > 0) {
        await this.state.dial(item.vmrAlias, targets);
      }

      // Đợi Pexip status phản hồi ngắn rồi áp dụng Layout / Banner / Ghi hình
      await new Promise((r) => setTimeout(r, 2500));
      await this.state.refresh();

      const active = this.state.findConference(item.vmrAlias);
      const effectiveLayout = item.layout || linkedTpl?.layout || '';
      const effectiveBanner = item.bannerText || linkedTpl?.bannerText || '';
      if (active) {
        if (effectiveLayout) {
          await this.state
            .control(active)
            .post('transform_layout', { transforms: { layout: effectiveLayout, enable_overlay_text: true } })
            .catch(() => {});
          this.state.noteProxyLayoutChange(active.alias, effectiveLayout);
        }
        if (effectiveBanner) {
          await this.state
            .control(active)
            .post('set_message_text', { text: effectiveBanner })
            .catch(() => {});
        }
        if (linkedTpl?.clockPayload && typeof linkedTpl.clockPayload === 'object') {
          await this.state
            .control(active)
            .post('set_clock', linkedTpl.clockPayload)
            .catch(() => {});
        }
        if (item.lifecycle?.lobbyEnabled && !active.locked) {
          await this.state.setLocked(active.id, true).catch(() => {});
        }
        const shouldRecord = Boolean(item.autoRecord || linkedTpl?.record);
        if (shouldRecord && !active.recording) {
          await this.state.startRecording(active.id, `Lịch họp (${item.createdBy})`, effectiveLayout || undefined).catch((e) => {
            this.state.alert('warning', `Lịch họp "${item.title}": không bật được ghi hình — ${(e as Error).message}`);
          });
        }
      }

      const now = Date.now();
      this.patchIfStillExists(item.id, {
        status: 'active',
        startedAtActual: now,
        lastRunDateKey: occurrenceDateKey ?? formatScheduleDateKey(now),
        lastError: undefined,
      });
      this.state.alert('info', `Lịch họp "${item.title}" (${item.vmrAlias}) đã tự động mở phòng.`);
      audit({ user: 'scheduler', action: 'schedule.started', target: item.vmrAlias, detail: item.title });
    } catch (e) {
      const msg = (e as Error).message;
      this.patchIfStillExists(item.id, { status: 'error', lastError: msg });
      this.state.alert('error', `Lịch họp "${item.title}" lỗi khởi chạy: ${msg}`);
      audit({ user: 'scheduler', action: 'schedule.error', target: item.vmrAlias, detail: msg });
    } finally {
      this.busyIds.delete(item.id);
    }
  }

  async endMeeting(item: ScheduledMeeting) {
    if (this.busyIds.has(item.id)) return;
    this.busyIds.add(item.id);
    try {
      const active = this.state.findConference(item.vmrAlias);
      if (active) {
        await this.state.endConference(active.id);
      }
      this.patchIfStillExists(item.id, {
        status: isRecurring(item) ? 'scheduled' : 'completed',
        endedAtActual: Date.now(),
      });
      this.state.alert('info', `Lịch họp "${item.title}" (${item.vmrAlias}) đã tự động kết thúc đúng giờ.`);
      audit({ user: 'scheduler', action: 'schedule.ended', target: item.vmrAlias, detail: item.title });
    } catch (e) {
      const msg = (e as Error).message;
      this.patchIfStillExists(item.id, { status: 'error', lastError: msg });
      audit({ user: 'scheduler', action: 'schedule.end_error', target: item.vmrAlias, detail: msg });
    } finally {
      this.busyIds.delete(item.id);
    }
  }
}
