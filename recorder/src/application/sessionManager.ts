// Quản lý tập trung phiên ghi, khôi phục phiên dở dang sau restart, lưu/đọc/xóa bản ghi trên đĩa.
// Implement SessionCallPort cho SipUa và nhận CallHangupPort qua attachHangupPort() (không monkey-patch).

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJsonSync } from '../../../shared/node/fs.ts';
import type { RecordingInfo } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type {
  BeginCallResult,
  CallHangupPort,
  InviteCheckResult,
  MediaCallHandle,
  RecorderEventEmitter,
  SessionCallPort,
} from '../domain/ports.ts';
import { RecorderSession, recordingsDir } from '../domain/recorderSession.ts';
import { CallMedia } from '../media/callMedia.ts';
import { buildSessionComposite } from '../media/composite.ts';
import { finalizeTs } from '../media/ffmpeg.ts';

export { recordingsDir };

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

export class SessionManager implements SessionCallPort {
  private active = new Map<string, RecorderSession>();
  private stopping = new Map<string, Promise<RecordingInfo>>();
  private metaCache = new Map<string, { mtimeMs: number; size: number; info: RecordingInfo }>();
  private hangupPort: CallHangupPort | null = null;
  /** Gọi sau khi một bản ghi chốt xong (nối hàng đợi transcript). */
  private finalizedHook: ((info: RecordingInfo) => void) | null = null;
  /** Transcript trực tiếp: tạo nơi nhận tiếng cho từng đoạn, báo khi phiên kết thúc. */
  private liveAudio: ((sessionId: string, segment: number) => ((pcm: Buffer) => void) | null) | null = null;
  private liveEnd: ((sessionId: string) => void) | null = null;
  /** Kiểm tra trước khi xóa (vd: đang tạo transcript thì không cho xóa). */
  private removeGuard: ((id: string) => void) | null = null;

  constructor(private readonly emit: RecorderEventEmitter) {
    mkdirSync(recordingsDir(), { recursive: true });
    for (const info of this.listFromDisk()) {
      if (info.state === 'waiting' || info.state === 'recording' || info.state === 'finalizing') {
        const s = new RecorderSession(info, 1);
        const task = s
          .finalize(finalizeTs, buildSessionComposite)
          .then(() => {
            this.emit({ type: 'finalized', sessionId: s.id, recording: s.info });
            this.afterFinalize(s.info);
            return s.info;
          })
          .catch((e) => {
            log(`[${s.id}] lỗi khôi phục phiên sau restart:`, (e as Error).message);
            return s.info;
          })
          .finally(() => {
            this.stopping.delete(s.id);
          });
        this.stopping.set(s.id, task);
      }
    }
  }

  attachHangupPort(port: CallHangupPort) {
    this.hangupPort = port;
  }

  attachLiveTranscript(
    sinkFor: (sessionId: string, segment: number) => ((pcm: Buffer) => void) | null,
    end: (sessionId: string) => void,
  ) {
    this.liveAudio = sinkFor;
    this.liveEnd = end;
  }

  attachPostProcessing(onFinalized: (info: RecordingInfo) => void, removeGuard: (id: string) => void) {
    this.finalizedHook = onFinalized;
    this.removeGuard = removeGuard;
  }

  private afterFinalize(info: RecordingInfo) {
    try { this.finalizedHook?.(info); }
    catch (e) { log(`[${info.id}] không đưa được vào hàng đợi transcript:`, (e as Error).message); }
  }

  /** Phiên còn đang ghi hoặc đang chốt. */
  isActive(id: string) {
    return this.active.has(id) || this.stopping.has(id);
  }

  freePercent(): number {
    try {
      const st = statfsSync(recordingsDir());
      return Math.round((st.bavail / st.blocks) * 1000) / 10;
    } catch {
      return 100;
    }
  }

  create(input: { sessionId: string; conferenceName: string; title?: string; startedBy?: string | null; maxMinutes?: number }): RecorderSession {
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(input.sessionId)) throw new Error('sessionId không hợp lệ');
    if (this.active.has(input.sessionId) || existsSync(join(recordingsDir(), input.sessionId))) throw new Error('sessionId đã tồn tại');
    if (this.freePercent() < config.minFreePercent) throw new Error(`Ổ đĩa recorder còn dưới ${config.minFreePercent}% — không nhận phiên mới`);
    const now = Date.now();
    const s = new RecorderSession(
      {
        id: input.sessionId,
        conferenceName: input.conferenceName,
        title: input.title || `${input.conferenceName} ${new Date(now).toLocaleString('vi-VN')}`,
        description: '',
        startedBy: input.startedBy ?? null,
        createdAt: now,
        endedAt: null,
        state: 'waiting',
        segments: [],
        totalSize: 0,
        durationSec: 0,
        hasSlides: false,
      },
      input.maxMinutes ?? config.defaultMaxMinutes,
    );
    s.onMaxReached = () => void this.stop(s.id, 'hết thời gian tối đa');
    this.active.set(s.id, s);
    log(`[${s.id}] tạo phiên ghi cho ${input.conferenceName}`);
    return s;
  }

  get(id: string) { return this.active.get(id); }

  // --- SessionCallPort (cho tầng SIP UAS) ---
  checkInvite(sessionId: string): InviteCheckResult {
    const s = this.active.get(sessionId);
    if (!s || !s.active) return 'not_found';
    if (s.call) return 'busy';
    return 'ok';
  }

  beginCall(sessionId: string): BeginCallResult {
    const check = this.checkInvite(sessionId);
    if (check !== 'ok') return { ok: false, reason: check };
    const s = this.active.get(sessionId)!;
    const seg = s.newSegment();
    let sink: ((pcm: Buffer) => void) | null = null;
    try { sink = this.liveAudio?.(s.id, seg.index) ?? null; } catch (e) { log(`[${s.id}] không bật được transcript trực tiếp:`, (e as Error).message); }
    const media = new CallMedia(s.id, s.dir, seg, this.emit, sink);
    s.call = media;
    return { ok: true, handle: media };
  }

  async endCall(sessionId: string, handle: MediaCallHandle, reason: string): Promise<void> {
    const s = this.active.get(sessionId);
    if (s && s.call === handle) await s.endCall(reason);
    else await handle.stop();
  }

  isSessionActive(sessionId: string): boolean {
    return Boolean(this.active.get(sessionId)?.active);
  }

  stop(id: string, reason = 'operator dừng'): Promise<RecordingInfo> {
    const existing = this.stopping.get(id);
    if (existing) return existing;
    const s = this.active.get(id);
    if (!s) {
      const disk = this.read(id);
      if (!disk) return Promise.reject(new Error('Không tìm thấy phiên ghi'));
      return Promise.resolve(disk);
    }
    const task = (async () => {
      log(`[${id}] dừng phiên: ${reason}`);
      s.info.state = 'finalizing';
      await this.hangupPort?.hangupSession(id);
      this.active.delete(id);
      try { this.liveEnd?.(id); } catch { /* không ảnh hưởng việc chốt bản ghi */ }
      await s.finalize(finalizeTs, buildSessionComposite);
      this.emit({ type: 'finalized', sessionId: id, recording: s.info });
      this.afterFinalize(s.info);
      return s.info;
    })().finally(() => {
      this.stopping.delete(id);
    });
    this.stopping.set(id, task);
    return task;
  }

  read(id: string): RecordingInfo | null {
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return null;
    const active = this.active.get(id);
    if (active) return active.info;
    const p = join(recordingsDir(), id, 'meta.json');
    let st: ReturnType<typeof statSync>;
    try {
      st = statSync(p);
    } catch {
      this.metaCache.delete(id);
      return null;
    }
    const cached = this.metaCache.get(id);
    if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
      return cached.info;
    }
    try {
      const info = JSON.parse(readFileSync(p, 'utf8')) as RecordingInfo;
      this.metaCache.set(id, { mtimeMs: st.mtimeMs, size: st.size, info });
      return info;
    } catch {
      this.metaCache.delete(id);
      return null;
    }
  }

  listFromDisk(): RecordingInfo[] {
    const out: RecordingInfo[] = [];
    const seen = new Set<string>();
    for (const id of readdirSync(recordingsDir())) {
      seen.add(id);
      const info = this.read(id);
      if (info) out.push(info);
    }
    for (const cachedId of this.metaCache.keys()) {
      if (!seen.has(cachedId)) this.metaCache.delete(cachedId);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }

  update(id: string, patch: { title?: string; description?: string }): RecordingInfo {
    const current = this.read(id);
    if (!current) throw new Error('Không tìm thấy bản ghi');
    const info: RecordingInfo = { ...current };
    if (patch.title !== undefined) info.title = patch.title.slice(0, 200);
    if (patch.description !== undefined) info.description = patch.description.slice(0, 4000);
    const active = this.active.get(id);
    if (active) {
      active.info = info;
      active.save();
    } else {
      atomicWriteJsonSync(join(recordingsDir(), id, 'meta.json'), info);
      this.metaCache.delete(id);
    }
    return info;
  }

  remove(id: string) {
    if (this.active.has(id) || this.stopping.has(id)) throw new Error('Phiên đang ghi — dừng trước khi xóa');
    const info = this.read(id);
    if (!info) throw new Error('Không tìm thấy bản ghi');
    this.removeGuard?.(id);
    try {
      rmSync(join(recordingsDir(), id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      this.metaCache.delete(id);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EBUSY' || code === 'EPERM') {
        throw new Error('File bản ghi đang được mở (đang phát, tải về hoặc bị phần mềm khác giữ) — thử lại sau', { cause: e });
      }
      throw e;
    }
  }

  activeSessions() { return [...this.active.values()]; }
}
