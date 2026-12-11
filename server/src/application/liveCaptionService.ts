// Phụ đề trực tiếp trên layout cuộc họp: mỗi câu transcript trực tiếp được đặt làm "conference message"
// (banner Pexip, Client API set_message_text) — mọi điểm cầu, luồng streaming và bản ghi đều thấy.
// Người vận hành bật/tắt theo từng cuộc họp, bất cứ lúc nào trong tiến trình họp.

import {
  DEFAULT_LIVE_CAPTION_OPTIONS,
  type Conference,
  type LiveCaptionOptions,
  type LiveCaptionState,
} from '../../../shared/cluster.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { audit } from './auditService.ts';

export interface CaptionControlPort {
  post(c: Conference, path: string, body: unknown): Promise<unknown>;
  get(c: Conference, path: string): Promise<unknown>;
}

interface Entry {
  conf: Conference;
  state: LiveCaptionState;
  /** Banner đang có trước khi bật phụ đề (để trả lại khi tắt). */
  savedBanner: string;
  queue: string[];
  pumping: boolean;
  clearTimer?: ReturnType<typeof setTimeout>;
  lastSent: string | null;
  sendChain: Promise<void>;
}

const MIN_DWELL = 2000;
const MAX_DWELL = 5000;
const FAST_DWELL = 1200;

/** Chia câu theo từ thành các phần ≤ max ký tự. */
export function splitCaption(text: string, max: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > max) {
      out.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
    while (cur.length > max) {
      out.push(cur.slice(0, max));
      cur = cur.slice(max);
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function normalizeCaptionOptions(raw: Partial<LiveCaptionOptions> | undefined, base: LiveCaptionOptions = DEFAULT_LIVE_CAPTION_OPTIONS): LiveCaptionOptions {
  const num = (v: unknown, d: number, lo: number, hi: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
  };
  return {
    holdSeconds: num(raw?.holdSeconds, base.holdSeconds, 0, 120),
    maxChars: num(raw?.maxChars, base.maxChars, 30, 250),
    prefix: typeof raw?.prefix === 'string' ? raw.prefix.slice(0, 40) : base.prefix,
    showSpeaker: typeof raw?.showSpeaker === 'boolean' ? raw.showSpeaker : (base.showSpeaker ?? true),
    restoreBanner: typeof raw?.restoreBanner === 'boolean' ? raw.restoreBanner : base.restoreBanner,
  };
}

export class LiveCaptionService {
  private entries = new Map<string, Entry>();
  /** Tùy chọn dùng gần nhất của từng phòng (theo tên VMR) — bật lại lần sau giữ nguyên. */
  private lastOptions = new Map<string, LiveCaptionOptions>();

  constructor(
    private readonly emitter: DiffEmitter,
    private readonly ctl: CaptionControlPort,
    private readonly confExists: (id: string) => boolean,
    private readonly resolveSpeaker?: (conf: Conference) => string | undefined,
  ) {}

  state(conferenceId: string, confName?: string): LiveCaptionState {
    const e = this.entries.get(conferenceId);
    if (e) return e.state;
    return { enabled: false, options: (confName && this.lastOptions.get(confName)) || DEFAULT_LIVE_CAPTION_OPTIONS };
  }

  private publish(e: Entry) {
    this.emitter.emit({ type: 'live_caption_state', conferenceId: e.conf.id, state: { ...e.state } });
  }

  /** Bật / tắt / đổi tùy chọn. */
  async configure(conf: Conference, enabled: boolean, options: Partial<LiveCaptionOptions> | undefined, actor: string): Promise<LiveCaptionState> {
    this.prune();
    let e = this.entries.get(conf.id);
    const base = e?.state.options ?? this.lastOptions.get(conf.name) ?? DEFAULT_LIVE_CAPTION_OPTIONS;
    const opts = normalizeCaptionOptions(options, base);
    this.lastOptions.delete(conf.name);
    this.lastOptions.set(conf.name, opts);
    while (this.lastOptions.size > 200) {
      const oldestKey = this.lastOptions.keys().next().value;
      if (oldestKey === undefined) break;
      this.lastOptions.delete(oldestKey);
    }

    if (enabled) {
      if (!e || !e.state.enabled) {
        let saved = '';
        try {
          const r = await this.ctl.get(conf, 'get_message_text');
          saved = typeof r === 'string' ? r : typeof (r as { text?: unknown })?.text === 'string' ? (r as { text: string }).text : '';
        } catch {
          /* Pexip cũ không có get_message_text: coi như chưa có banner */
        }
        e = {
          conf,
          state: { enabled: true, options: opts, by: actor, since: Date.now() },
          savedBanner: saved,
          queue: [],
          pumping: false,
          lastSent: null,
          sendChain: Promise.resolve(),
        };
        this.entries.set(conf.id, e);
        audit({ user: actor, action: 'captions.on', target: conf.name, detail: JSON.stringify(opts) });
      } else {
        e.state = { ...e.state, options: opts };
      }
      this.publish(e);
      return e.state;
    }

    // Tắt
    if (e?.state.enabled) {
      clearTimeout(e.clearTimer);
      e.queue = [];
      e.state = { enabled: false, options: opts };
      const restore = opts.restoreBanner ? e.savedBanner : '';
      await this.send(e, restore, true);
      e.state.showing = undefined;
      this.publish(e);
      this.entries.delete(conf.id);
      audit({ user: actor, action: 'captions.off', target: conf.name, detail: '' });
      return e.state;
    }
    return { enabled: false, options: opts };
  }

  /** Có câu transcript trực tiếp mới của cuộc họp. */
  onCue(conf: Conference, text: string) {
    const e = this.entries.get(conf.id);
    if (!e?.state.enabled) return;
    e.conf = conf;
    const speaker = e.state.options.showSpeaker !== false ? this.resolveSpeaker?.(conf) : undefined;
    const speakerPrefix = speaker ? `${speaker}: ` : '';
    const fullText = `${speakerPrefix}${text}`;
    const parts = splitCaption(fullText, Math.max(10, e.state.options.maxChars - e.state.options.prefix.length));
    e.queue.push(...parts);
    // Không để phụ đề tụt quá xa lời nói: chỉ giữ vài phần mới nhất
    if (e.queue.length > 4) e.queue.splice(0, e.queue.length - 4);
    clearTimeout(e.clearTimer);
    void this.pump(e);
  }

  private async pump(e: Entry) {
    if (e.pumping) return;
    e.pumping = true;
    try {
      while (e.state.enabled && e.queue.length) {
        const part = e.queue.shift()!;
        const line = `${e.state.options.prefix}${part}`;
        await this.send(e, line);
        e.state.showing = line;
        this.publish(e);
        const dwell = e.queue.length > 1 ? FAST_DWELL : Math.min(MAX_DWELL, Math.max(MIN_DWELL, line.length * 45));
        await new Promise((r) => setTimeout(r, dwell));
      }
    } finally {
      e.pumping = false;
    }
    if (!e.state.enabled) return;
    const hold = e.state.options.holdSeconds;
    if (hold > 0) {
      // Thời gian chờ đã tính phần hiện tối thiểu ở trên
      e.clearTimer = setTimeout(() => {
        if (!e.state.enabled || e.queue.length) return;
        void this.send(e, '').then(() => {
          e.state.showing = undefined;
          this.publish(e);
        });
      }, Math.max(0, hold * 1000 - MIN_DWELL));
    }
  }

  /** Gửi tuần tự (giữ đúng thứ tự), bỏ qua nếu trùng nội dung đang hiện. */
  private send(e: Entry, text: string, force = false): Promise<void> {
    e.sendChain = e.sendChain.then(async () => {
      if (!force && e.lastSent === text) return;
      try {
        await this.ctl.post(e.conf, 'set_message_text', { text });
        e.lastSent = text;
        if (e.state.error) {
          e.state.error = undefined;
          this.publish(e);
        }
      } catch (err) {
        const msg = (err as Error).message;
        if (e.state.error !== msg) {
          e.state.error = msg;
          this.publish(e);
          this.emitter.alert('warning', `Không đưa được phụ đề lên layout "${e.conf.name}": ${msg}`, { conferenceId: e.conf.id });
        }
      }
    });
    return e.sendChain;
  }

  cleanupConference(conferenceId: string) {
    const e = this.entries.get(conferenceId);
    if (!e) return;
    clearTimeout(e.clearTimer);
    e.queue = [];
    e.state.enabled = false;
    this.entries.delete(conferenceId);
  }

  /** Bỏ trạng thái của các cuộc họp đã kết thúc. */
  private prune() {
    for (const [id, e] of this.entries) {
      if (!this.confExists(id)) {
        clearTimeout(e.clearTimer);
        e.state.enabled = false;
        this.entries.delete(id);
      }
    }
  }

  stop() {
    for (const e of this.entries.values()) {
      clearTimeout(e.clearTimer);
      e.state.enabled = false;
    }
    this.entries.clear();
  }
}
