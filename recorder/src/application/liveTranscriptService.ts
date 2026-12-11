// Transcript trực tiếp: nhận PCM 16 kHz mono từ ffmpeg (đầu ra phụ của luồng ghi chính), cắt thành từng câu
// theo khoảng lặng (VAD năng lượng tự thích nghi với tiếng nền), đưa vào hàng đợi chung và gửi whisper-server.
// Mỗi câu nhận dạng xong được báo về backend (sự kiện live_transcript) để hiện ngay trên màn hình Giám sát.

import type { LiveCue, LiveTranscriptStatus } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { RecorderEventEmitter } from '../domain/ports.ts';
import { cleanCues } from '../transcript/srt.ts';
import { pcmToWav, WhisperServer } from '../transcript/whisperServer.ts';

const RATE = 16000;
const FRAME = 320; // 20 ms
const FRAME_BYTES = FRAME * 2;
const PREROLL_FRAMES = 15; // 300 ms trước khi bắt đầu nói
const MIN_SPEECH_FRAMES = 12; // < 240 ms tiếng nói thì bỏ (tiếng gõ, ho…)

const log = (...a: unknown[]) => console.log(new Date().toISOString(), '[live]', ...a);

interface Job {
  sessionId: string;
  segment: number;
  startSample: number;
  endSample: number;
  at: number;
  endAt: number;
  pcm: Buffer;
  queuedAt: number;
}

/** Cắt luồng PCM thành các câu. */
class Chunker {
  private rest = Buffer.alloc(0);
  private sample = 0; // số mẫu đã nhận (đầu đoạn = 0)
  private t0 = 0; // giờ thực ứng với mẫu 0
  private noise = 200; // mức nền (RMS) ước lượng
  private preroll: Buffer[] = [];
  private cur: Buffer[] = [];
  private curStart = 0;
  private speechFrames = 0;
  private silentFrames = 0;
  private active = false;

  constructor(private readonly onChunk: (startSample: number, endSample: number, pcm: Buffer, t0: number) => void) {}

  push(data: Buffer) {
    const now = Date.now();
    if (!this.t0) {
      this.t0 = now;
    } else if (!this.active) {
      const expectedNow = this.t0 + (this.sample / RATE) * 1000;
      if (now - expectedNow > 2000) {
        // Hiệu chỉnh lại mốc giờ thực nếu luồng âm thanh bị gián đoạn (RTP gap / im lặng dài)
        this.t0 = now - (this.sample / RATE) * 1000;
      }
    }
    const buf = this.rest.length ? Buffer.concat([this.rest, data]) : data;
    let off = 0;
    while (buf.length - off >= FRAME_BYTES) {
      this.frame(buf.subarray(off, off + FRAME_BYTES));
      off += FRAME_BYTES;
    }
    this.rest = Buffer.from(buf.subarray(off));
  }

  private frame(f: Buffer) {
    let sum = 0;
    for (let i = 0; i < f.length; i += 2) {
      const v = f.readInt16LE(i);
      sum += v * v;
    }
    const rms = Math.sqrt(sum / FRAME);
    const threshold = Math.max(350, this.noise * 3);
    const speech = rms > threshold;
    if (!speech) this.noise = this.noise * 0.98 + Math.min(rms, this.noise * 4) * 0.02;
    const copy = Buffer.from(f);
    const frameStart = this.sample;
    this.sample += FRAME;

    if (!this.active) {
      this.preroll.push(copy);
      if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
      if (speech) {
        this.active = true;
        this.cur = [...this.preroll];
        this.curStart = frameStart - (this.preroll.length - 1) * FRAME;
        this.preroll = [];
        this.speechFrames = 1;
        this.silentFrames = 0;
      }
      return;
    }
    this.cur.push(copy);
    if (speech) {
      this.speechFrames++;
      this.silentFrames = 0;
    } else {
      this.silentFrames++;
    }
    const durSec = (this.cur.length * FRAME) / RATE;
    const silenceMs = this.silentFrames * 20;
    if (silenceMs >= config.live.silenceMs || durSec >= config.live.maxChunkSec) {
      this.cut(durSec >= config.live.maxChunkSec && silenceMs < config.live.silenceMs);
    }
  }

  /** Kết thúc câu hiện tại. forced = bị cắt vì quá dài (người nói chưa ngừng). */
  private cut(forced: boolean) {
    // Bỏ phần im lặng cuối (giữ 200 ms cho tự nhiên)
    const trailing = forced ? 0 : Math.max(0, this.silentFrames - 10);
    const frames = this.cur.slice(0, this.cur.length - trailing);
    const enough = this.speechFrames >= MIN_SPEECH_FRAMES;
    if (enough && frames.length) {
      this.onChunk(this.curStart, this.curStart + frames.length * FRAME, Buffer.concat(frames), this.t0);
    }
    this.cur = [];
    this.speechFrames = 0;
    this.silentFrames = 0;
    this.active = forced; // đang nói dở → câu tiếp theo bắt đầu ngay
    if (forced) this.curStart = this.sample;
  }

  /** Hết luồng (dừng ghi): gửi nốt câu đang dở. */
  flush() {
    if (this.active && this.cur.length) this.cut(false);
  }
}

interface SessionState {
  status: LiveTranscriptStatus;
  chunkers: Map<number, Chunker>;
  dropped: number;
}

export class LiveTranscriptService {
  private server: WhisperServer | null = null;
  readonly enabled: boolean;
  readonly reason: string;
  private sessions = new Map<string, SessionState>();
  private queue: Job[] = [];
  private busy = false;
  private activeJobSessionId: string | null = null;
  private endTimers = new Set<ReturnType<typeof setTimeout>>();
  private latency: number[] = [];

  constructor(private readonly emit: RecorderEventEmitter) {
    const mode = config.live.mode;
    const avail = WhisperServer.available();
    if (mode === 'false') {
      this.enabled = false;
      this.reason = 'LIVE_TRANSCRIBE=false';
    } else if (!avail.ok) {
      this.enabled = false;
      this.reason = avail.reason ?? 'không đủ điều kiện';
      if (mode === 'true') console.error(`[live] Không bật được transcript trực tiếp: ${this.reason}`);
    } else {
      let srv: WhisperServer | null = null;
      let reason = '';
      try { srv = new WhisperServer(); } catch (e) { reason = (e as Error).message; console.error(`[live] ${reason}`); }
      this.server = srv;
      this.enabled = Boolean(srv);
      this.reason = reason;
    }
  }

  status() {
    return {
      enabled: this.enabled,
      engine: this.server?.name ?? null,
      reason: this.enabled ? undefined : this.reason,
      sessions: this.sessions.size,
      queue: this.queue.length,
      latencyMs: this.avgLatency(),
    };
  }

  /** Hàm nhận PCM cho một đoạn ghi; null nếu không bật. */
  sinkFor(sessionId: string, segment: number): ((pcm: Buffer) => void) | null {
    if (!this.enabled || !this.server) return null;
    let st = this.sessions.get(sessionId);
    if (!st) {
      st = { status: { state: 'starting', engine: this.server.name }, chunkers: new Map(), dropped: 0 };
      this.sessions.set(sessionId, st);
      this.setStatus(sessionId, st.status);
      // Nạp model sẵn ngay khi bắt đầu ghi để câu đầu tiên không phải chờ.
      this.server.ensure().then(
        () => { if (this.sessions.has(sessionId) && st!.status.state === 'starting') this.setStatus(sessionId, { state: 'on', engine: this.server!.name }); },
        (e: Error) => this.setStatus(sessionId, { state: 'error', engine: this.server!.name, message: e.message }),
      );
    }
    const chunker = new Chunker((startSample, endSample, pcm, t0) => {
      this.enqueue({
        sessionId,
        segment,
        startSample,
        endSample,
        at: t0 + (startSample / RATE) * 1000,
        endAt: t0 + (endSample / RATE) * 1000,
        pcm,
        queuedAt: Date.now(),
      });
    });
    st.chunkers.get(segment)?.flush();
    st.chunkers.set(segment, chunker);
    return (pcm: Buffer) => chunker.push(pcm);
  }

  /** Phiên ghi kết thúc. */
  end(sessionId: string) {
    const st = this.sessions.get(sessionId);
    if (!st) return;
    for (const c of st.chunkers.values()) c.flush();
    this.sessions.delete(sessionId);
    // Gửi nốt các câu đang chờ của phiên này rồi mới báo tắt (không bị chặn bởi phiên khác).
    const waitDone = () => {
      if (this.queue.some((j) => j.sessionId === sessionId) || this.activeJobSessionId === sessionId) {
        const timer = setTimeout(() => {
          this.endTimers.delete(timer);
          waitDone();
        }, 500);
        this.endTimers.add(timer);
        return;
      }
      this.emit({ type: 'live_status', sessionId, status: { state: 'off' } });
      if (this.sessions.size === 0) this.server?.scheduleIdleStop();
    };
    waitDone();
  }

  /** Giải phóng whisper-server ngay lập tức nếu không có phiên live nào đang chạy (nhường RAM/CPU cho whisper-cli / Ollama). */
  releaseIfIdle() {
    if (this.sessions.size > 0 || this.queue.length > 0 || this.busy) return;
    if (!this.server) return;
    log('Giải phóng whisper-server đang rảnh để nhường RAM/CPU cho tác vụ offline');
    this.server.stop();
  }

  shutdown() {
    this.queue = [];
    for (const timer of this.endTimers) clearTimeout(timer);
    this.endTimers.clear();
    this.server?.stop();
  }

  private setStatus(sessionId: string, s: LiveTranscriptStatus) {
    const st = this.sessions.get(sessionId);
    if (st) st.status = s;
    this.emit({ type: 'live_status', sessionId, status: { ...s, latencyMs: this.avgLatency() } });
  }

  private avgLatency() {
    if (!this.latency.length) return undefined;
    return Math.round(this.latency.reduce((a, b) => a + b, 0) / this.latency.length);
  }

  private enqueue(job: Job) {
    this.queue.push(job);
    // Không theo kịp: bỏ câu cũ nhất để chữ trên màn hình không trễ ngày càng xa.
    while (this.queue.length > Math.max(1, config.live.maxBacklog)) {
      const dropped = this.queue.shift()!;
      const st = this.sessions.get(dropped.sessionId);
      if (st) {
        st.dropped++;
        if (st.status.state !== 'lagging') {
          this.setStatus(dropped.sessionId, {
            state: 'lagging',
            engine: this.server?.name,
            message: 'Máy xử lý không kịp — đã bỏ qua một số câu (bản transcript đầy đủ sẽ có sau cuộc họp)',
          });
        }
      }
    }
    void this.pump();
  }

  private async pump() {
    if (this.busy || !this.server) return;
    const job = this.queue.shift();
    if (!job) return;
    this.busy = true;
    this.activeJobSessionId = job.sessionId;
    try {
      const text = await this.server.infer(pcmToWav(job.pcm), config.transcribe.prompt);
      const start = job.startSample / RATE;
      const end = job.endSample / RATE;
      const [clean] = cleanCues([{ start, end, text }]);
      if (clean) {
        const cue: LiveCue = {
          id: `${job.segment}-${job.startSample}`,
          segment: job.segment,
          start: clean.start,
          end: clean.end,
          at: Math.round(job.at),
          endAt: Math.round(job.endAt),
          text: clean.text,
        };
        this.emit({ type: 'live_transcript', sessionId: job.sessionId, cue, emittedAt: Date.now() });
      }
      this.latency.push(Date.now() - job.endAt);
      if (this.latency.length > 20) this.latency.shift();
      const st = this.sessions.get(job.sessionId);
      if (st && (st.status.state === 'starting' || st.status.state === 'error' || (st.status.state === 'lagging' && this.queue.length <= 1))) {
        this.setStatus(job.sessionId, { state: 'on', engine: this.server.name });
      }
    } catch (e) {
      const msg = (e as Error).message;
      log(`[${job.sessionId}] lỗi nhận dạng trực tiếp: ${msg}`);
      const st = this.sessions.get(job.sessionId);
      if (st && st.status.state !== 'error') this.setStatus(job.sessionId, { state: 'error', engine: this.server.name, message: msg });
    } finally {
      this.busy = false;
      this.activeJobSessionId = null;
      if (this.queue.length) void this.pump();
    }
  }
}
