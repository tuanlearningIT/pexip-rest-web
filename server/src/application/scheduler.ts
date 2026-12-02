// Bộ lập lịch cuộc họp tự động (Auto-Meeting Scheduler):
// Chạy nền trên server (chu kỳ 15s), tự tạo VMR (nếu chọn), tự mở phòng & Dial-out,
// áp dụng Layout/Banner, bật Ghi hình Dual-Stream, và tự đóng phòng khi hết giờ.

import type { ScheduledMeeting } from '../../../shared/cluster.ts';
import type { OpsRepository } from '../domain/ports.ts';
import { audit } from '../infra/storage/auditLog.ts';
import type { OpsState } from './opsState.ts';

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

  private async tick() {
    const now = Date.now();
    const list = this.repo.listSchedules();

    for (const item of list) {
      if (this.busyIds.has(item.id)) continue;

      // 1. Tự động mở phòng khi tới giờ bắt đầu (cho phép trễ tối đa 15 phút nếu server mới khởi động lại)
      const lateStartLimit = Math.min(item.endAt, item.startAt + 15 * 60_000);
      if (item.status === 'scheduled' && now >= item.startAt && now <= lateStartLimit) {
        void this.startMeeting(item);
        continue;
      }

      // 2. Tự động kết thúc cuộc họp khi hết giờ (nếu bật autoEnd)
      if (item.status === 'active' && item.autoEnd && now >= item.endAt) {
        void this.endMeeting(item);
        continue;
      }

      // 3. Quá giờ kết thúc mà không autoEnd → chuyển trạng thái completed
      if (item.status === 'active' && !item.autoEnd && now >= item.endAt + 60_000) {
        this.repo.upsertSchedule({ ...item, status: 'completed', endedAtActual: now });
      }
    }
  }

  private patchIfStillExists(id: string, patch: Partial<ScheduledMeeting>): void {
    const latest = this.repo.listSchedules().find((s) => s.id === id);
    if (!latest) return;
    this.repo.upsertSchedule({ ...latest, ...patch });
  }

  async startMeeting(item: ScheduledMeeting) {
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
        if (item.autoRecord && !active.recording) {
          await this.state.startRecording(active.id, `Lịch họp (${item.createdBy})`, effectiveLayout || undefined).catch((e) => {
            this.state.alert('warning', `Lịch họp "${item.title}": không bật được ghi hình — ${(e as Error).message}`);
          });
        }
      }

      this.patchIfStillExists(item.id, {
        status: 'active',
        startedAtActual: Date.now(),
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
        status: 'completed',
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
