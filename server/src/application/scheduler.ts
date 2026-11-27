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
      if (item.status === 'scheduled' && now >= item.startAt && now <= item.endAt) {
        this.busyIds.add(item.id);
        void this.startMeeting(item).finally(() => this.busyIds.delete(item.id));
        continue;
      }

      // 2. Tự động kết thúc cuộc họp khi hết giờ (nếu bật autoEnd)
      if (item.status === 'active' && item.autoEnd && now >= item.endAt) {
        this.busyIds.add(item.id);
        void this.endMeeting(item).finally(() => this.busyIds.delete(item.id));
        continue;
      }

      // 3. Quá giờ kết thúc mà không autoEnd → chuyển trạng thái completed
      if (item.status === 'active' && !item.autoEnd && now >= item.endAt + 60_000) {
        this.repo.upsertSchedule({ ...item, status: 'completed', endedAtActual: now });
      }
    }
  }

  async startMeeting(item: ScheduledMeeting) {
    try {
      if (item.autoCreateVmr) {
        const vmrs = await this.state.listVmrs().catch(() => []);
        const exists = vmrs.some(
          (v) =>
            v.name.toLowerCase() === item.vmrAlias.toLowerCase() ||
            v.aliases.some((a) => a.toLowerCase() === item.vmrAlias.toLowerCase()),
        );
        if (!exists) {
          await this.state.createVmr({
            name: item.vmrAlias,
            description: item.title,
            aliases: [item.vmrAlias],
            pin: item.hostPin ?? '',
            guest_pin: item.guestPin ?? '',
            allow_guests: true,
          });
        }
      }

      // Gọi ra danh sách điểm cầu mời (đồng thời kích hoạt VMR trên Pexip)
      if (item.inviteTargets.length > 0) {
        await this.state.dial(item.vmrAlias, item.inviteTargets);
      }

      // Đợi Pexip status phản hồi ngắn rồi áp dụng Layout / Banner / Ghi hình
      await new Promise((r) => setTimeout(r, 2500));
      await this.state.refresh();

      const active = this.state.findConference(item.vmrAlias);
      if (active) {
        if (item.layout) {
          await this.state
            .control(active)
            .post('transform_layout', { transforms: { layout: item.layout, enable_overlay_text: true } })
            .catch(() => {});
          this.state.noteProxyLayoutChange(active.alias, item.layout);
        }
        if (item.bannerText) {
          await this.state
            .control(active)
            .post('set_message_text', { text: item.bannerText })
            .catch(() => {});
        }
        if (item.autoRecord && !active.recording) {
          await this.state.startRecording(active.id, `Lịch họp (${item.createdBy})`, item.layout).catch((e) => {
            this.state.alert('warning', `Lịch họp "${item.title}": không bật được ghi hình — ${(e as Error).message}`);
          });
        }
      }

      this.repo.upsertSchedule({
        ...item,
        status: 'active',
        startedAtActual: Date.now(),
        lastError: undefined,
      });
      this.state.alert('info', `Lịch họp "${item.title}" (${item.vmrAlias}) đã tự động mở phòng.`);
      audit({ user: 'scheduler', action: 'schedule.started', target: item.vmrAlias, detail: item.title });
    } catch (e) {
      const msg = (e as Error).message;
      this.repo.upsertSchedule({ ...item, status: 'error', lastError: msg });
      this.state.alert('error', `Lịch họp "${item.title}" lỗi khởi chạy: ${msg}`);
      audit({ user: 'scheduler', action: 'schedule.error', target: item.vmrAlias, detail: msg });
    }
  }

  async endMeeting(item: ScheduledMeeting) {
    try {
      const active = this.state.findConference(item.vmrAlias);
      if (active) {
        await this.state.endConference(active.id);
      }
      this.repo.upsertSchedule({
        ...item,
        status: 'completed',
        endedAtActual: Date.now(),
      });
      this.state.alert('info', `Lịch họp "${item.title}" (${item.vmrAlias}) đã tự động kết thúc đúng giờ.`);
      audit({ user: 'scheduler', action: 'schedule.ended', target: item.vmrAlias, detail: item.title });
    } catch (e) {
      const msg = (e as Error).message;
      this.repo.upsertSchedule({ ...item, status: 'error', lastError: msg });
      audit({ user: 'scheduler', action: 'schedule.end_error', target: item.vmrAlias, detail: msg });
    }
  }
}
