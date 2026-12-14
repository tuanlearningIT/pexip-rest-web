// Thực thể phiên ghi (RecorderSession): quản lý vòng đời các đoạn (segments), giới hạn thời lượng và đóng gói MP4.

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJsonSync } from '../../../shared/node/fs.ts';
import type { RecordingInfo, RecordingSegment } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { MediaCallHandle, SegmentFinalizer, SessionCompositeBuilder } from './ports.ts';

export const recordingsDir = () => join(config.dataDir, 'recordings');

export class RecorderSession {
  info: RecordingInfo;
  call: MediaCallHandle | null = null;
  private maxTimer: ReturnType<typeof setTimeout> | undefined;
  private endingCall: Promise<void> | null = null;
  onMaxReached?: () => void;

  constructor(
    info: RecordingInfo,
    public maxMinutes: number,
  ) {
    this.info = info;
    mkdirSync(this.dir, { recursive: true });
    this.save();
    const safeMaxMinutes = Number.isFinite(maxMinutes) ? Math.min(1440, Math.max(1, maxMinutes)) : 480;
    this.maxMinutes = safeMaxMinutes;
    this.maxTimer = setTimeout(() => this.onMaxReached?.(), safeMaxMinutes * 60_000);
    this.maxTimer.unref();
  }

  get id() { return this.info.id; }
  get dir() { return join(recordingsDir(), this.info.id); }
  get active() { return this.info.state === 'waiting' || this.info.state === 'recording'; }

  save() {
    atomicWriteJsonSync(join(this.dir, 'meta.json'), this.info);
  }

  newSegment(): RecordingSegment {
    const seg: RecordingSegment = {
      index: this.info.segments.length + 1,
      startedAt: Date.now(),
      endedAt: null,
      endReason: null,
      main: null,
      slides: null,
      mainStartedAt: null,
      slidesStartedAt: null,
    };
    this.info.segments.push(seg);
    this.info.state = 'recording';
    this.save();
    return seg;
  }

  async endCall(reason: string) {
    if (this.endingCall) {
      await this.endingCall;
    }
    const call = this.call;
    this.call = null;
    if (!call) return;
    const task = (async () => {
      const err = await call.stop();
      const seg = this.info.segments.at(-1);
      if (seg) {
        seg.endedAt = Date.now();
        seg.endReason = err ? `${reason}; ${err}` : reason;
      }
      if (this.info.state === 'recording') this.info.state = 'waiting';
      this.save();
    })();
    this.endingCall = task;
    try {
      await task;
    } finally {
      if (this.endingCall === task) this.endingCall = null;
    }
  }

  async finalize(finalizeSegment: SegmentFinalizer, buildComposite?: SessionCompositeBuilder) {
    clearTimeout(this.maxTimer);
    await this.endCall('kết thúc phiên ghi');
    this.info.state = 'finalizing';
    this.save();
    const errors: string[] = [];
    for (const seg of this.info.segments) {
      const base = join(this.dir, `seg-${String(seg.index).padStart(3, '0')}`);
      for (const kind of ['main', 'slides'] as const) {
        try {
          const r = await finalizeSegment(`${base}-${kind}.ts`, `${base}-${kind}.mp4`);
          if (r) {
            seg[kind] = { name: `seg-${String(seg.index).padStart(3, '0')}-${kind}.mp4`, size: r.size, durationSec: r.durationSec };
          } else if (!(seg[kind] && existsSync(join(this.dir, seg[kind]!.name)))) {
            seg[kind] = null;
          }
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
    }
    const hasMain = this.info.segments.some((s) => Boolean(s.main));
    if (!errors.length && hasMain && buildComposite) {
      try {
        await buildComposite(this.dir, this.info);
      } catch (e) {
        console.warn(`[recorder] Không tạo được file kết hợp cho phiên ${this.id}: ${(e as Error).message}`);
      }
    }
    const uniqueFiles = new Map<string, number>();
    for (const s of this.info.segments) {
      if (s.main) uniqueFiles.set(s.main.name, s.main.size);
      if (s.slides) uniqueFiles.set(s.slides.name, s.slides.size);
      if (s.combined) uniqueFiles.set(s.combined.name, s.combined.size);
    }
    if (this.info.combinedFile) {
      uniqueFiles.set(this.info.combinedFile.name, this.info.combinedFile.size);
    }
    this.info.totalSize = [...uniqueFiles.values()].reduce((a, b) => a + b, 0);
    this.info.durationSec = this.info.segments.reduce((a, s) => a + (s.main?.durationSec ?? 0), 0);
    this.info.hasSlides = this.info.segments.some((s) => !!s.slides);
    this.info.endedAt = Date.now();
    this.info.state = errors.length || !hasMain ? 'error' : 'done';
    if (errors.length) this.info.error = errors.join('; ');
    else if (this.info.state === 'error') {
      this.info.error = this.info.segments.length
        ? `Không ghi được hình — ${this.info.segments.map((g) => g.endReason?.split('; ').slice(1).join('; ')).filter(Boolean)[0] ?? 'xem log recorder'}`
        : `Pexip chưa gọi tới recorder (kiểm tra cổng SIP ${config.sipPort} và RECORDER_PUBLIC_IP=${config.publicIp})`;
    }
    this.save();
  }
}
