// Hàng đợi chuyển giọng nói → văn bản và tóm tắt cuộc họp, chạy tuần tự từng bản ghi sau khi chốt.
// Kết quả lưu cạnh file ghi hình:
//   seg-001-main.srt   phụ đề SRT của từng đoạn (khớp thời gian với seg-001-main.mp4)
//   transcript.json    toàn bộ câu nói (để hiển thị / tìm kiếm)
//   transcript.txt     bản văn bản thuần có mốc giờ
//   summary.md         bản tóm tắt (Markdown)
// Đồng thời cung cấp tìm kiếm theo tiêu đề / nội dung (không phân biệt dấu).

import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJsonSync } from '../../../shared/node/fs.ts';
import type {
  RecordingInfo,
  RecordingSearchHit,
  RecordingSearchMode,
  RecordingTranscript,
  SpeakerTimelineSample,
  TranscriptCue,
  TranscriptStatus,
} from '../../../shared/recording.ts';
import { foldText, matchesAll, queryTerms } from '../../../shared/textSearch.ts';
import { config } from '../config.ts';
import type { RecorderEventEmitter } from '../domain/ports.ts';
import { recordingsDir } from '../domain/recorderSession.ts';
import { createEngine, type TranscribeEngine } from '../transcript/engines.ts';
import { clock, toSrt } from '../transcript/srt.ts';
import { createSummarizer, type Summarizer } from '../transcript/summarizer.ts';

const log = (...a: unknown[]) => console.log(new Date().toISOString(), '[transcript]', ...a);

type JobKind = 'full' | 'summary';
interface Job { id: string; kind: JobKind }

/** Nguồn đọc danh sách bản ghi (SessionManager). */
export interface RecordingSource {
  read(id: string): RecordingInfo | null;
  listFromDisk(): RecordingInfo[];
  isActive(id: string): boolean;
}

interface IndexedTranscript {
  mtime: number;
  summaryMtime: number;
  cues: { segment: number; start: number; end: number; text: string; speaker?: string; folded: string }[];
  folded: string;
  summaryFolded: string;
}

const SPEAKER_FALLBACK_LOOKBACK_MS = 4_000;

/** Đối chiếu mốc thời gian thực của câu nói [fromMs, toMs] với timeline VAD đã lưu trong speakers.json. */
function attributeTimelineSpeaker(samples: readonly SpeakerTimelineSample[], fromMs: number, toMs: number): string | undefined {
  if (!samples.length || toMs <= fromMs) return undefined;
  const total = new Map<string, number>();
  for (let i = 0; i < samples.length; i++) {
    const a = Math.max(fromMs, samples[i].t);
    const nextT = i + 1 < samples.length ? samples[i + 1].t : toMs;
    const b = Math.min(toMs, nextT);
    if (b <= a) continue;
    for (const spk of samples[i].speakers) {
      if (spk) total.set(spk, (total.get(spk) ?? 0) + (b - a));
    }
  }
  let best: string | undefined;
  let bestMs = 0;
  for (const [spk, ms] of total) {
    if (ms > bestMs) {
      best = spk;
      bestMs = ms;
    }
  }
  if (best && bestMs >= (toMs - fromMs) * 0.15) return best;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (samples[i].t <= toMs && samples[i].t >= fromMs - SPEAKER_FALLBACK_LOOKBACK_MS && samples[i].speakers.length > 0) {
      return samples[i].speakers[0];
    }
  }
  return undefined;
}

const dirOf = (id: string) => join(recordingsDir(), id);

export class TranscriptService {
  readonly engine: TranscribeEngine | null;
  readonly summarizer: Summarizer | null;
  private queue: Job[] = [];
  private running: Job | null = null;
  private index = new Map<string, IndexedTranscript>();

  constructor(
    private readonly source: RecordingSource,
    private readonly emit: RecorderEventEmitter,
    private readonly beforeJob?: () => void,
  ) {
    this.engine = TranscriptService.safe(createEngine, 'nhận dạng giọng nói');
    this.summarizer = TranscriptService.safe(createSummarizer, 'tóm tắt');
  }

  private static safe<T>(make: () => T | null, what: string): T | null {
    try { return make(); } catch (e) {
      console.error(`[transcript] Tắt ${what}: ${(e as Error).message}`);
      return null;
    }
  }

  /** Khôi phục việc đang dở khi recorder khởi động lại. */
  recover() {
    for (const r of this.source.listFromDisk()) {
      if (r.transcript && (r.transcript.state === 'pending' || r.transcript.state === 'running')) this.enqueue(r.id, 'full', true);
      else if (r.summary && (r.summary.state === 'pending' || r.summary.state === 'running')) this.enqueue(r.id, 'summary', true);
    }
  }

  status() {
    return {
      engine: this.engine?.name ?? null,
      summarizer: this.summarizer?.name ?? null,
      auto: config.transcribe.auto,
      language: config.transcribe.language,
      queue: this.queue.length + (this.running ? 1 : 0),
    };
  }

  isBusy(id: string) {
    return this.running?.id === id || this.queue.some((j) => j.id === id);
  }

  /** Gọi khi bản ghi vừa chốt xong. */
  onFinalized(info: RecordingInfo) {
    if (info.state !== 'done') return;
    if (this.engine && config.transcribe.auto) {
      this.enqueue(info.id, 'full');
    } else {
      this.patch(info.id, (r) => {
        r.transcript = { state: 'disabled', updatedAt: Date.now(), error: this.engine ? 'Tắt tự động (TRANSCRIBE_AUTO=false)' : 'Chưa cấu hình TRANSCRIBE_ENGINE' };
      }, false);
    }
  }

  /** Đưa vào hàng đợi. full = nhận dạng lại + tóm tắt; summary = chỉ tóm tắt lại. */
  enqueue(id: string, kind: JobKind, recovering = false): RecordingInfo {
    const info = this.source.read(id);
    if (!info) throw new Error('Không tìm thấy bản ghi');
    if (this.source.isActive(id) || info.state === 'waiting' || info.state === 'recording' || info.state === 'finalizing') {
      throw new Error('Bản ghi chưa chốt xong');
    }
    if (!info.segments.some((s) => s.main)) throw new Error('Bản ghi không có file hình/tiếng');
    if (kind === 'full' && !this.engine) throw new Error('Chưa cấu hình nhận dạng giọng nói (TRANSCRIBE_ENGINE trong recorder/.env)');
    if (kind === 'summary') {
      if (!this.summarizer) throw new Error('Chưa cấu hình tóm tắt (SUMMARY_PROVIDER trong recorder/.env)');
      if (!existsSync(join(dirOf(id), 'transcript.json'))) throw new Error('Chưa có transcript — chạy nhận dạng trước');
    }
    if (!recovering && this.isBusy(id)) throw new Error('Bản ghi đang được xử lý');
    const updated = this.patch(id, (r) => {
      if (kind === 'full') r.transcript = { state: 'pending', engine: this.engine!.name, language: config.transcribe.language, updatedAt: Date.now() };
      if (this.summarizer) r.summary = { state: 'pending', engine: this.summarizer.name, updatedAt: Date.now() };
      else r.summary = { state: 'disabled', updatedAt: Date.now() };
    });
    this.queue.push({ id, kind });
    void this.pump();
    return updated ?? info;
  }

  /** Bỏ khỏi hàng đợi (khi xóa bản ghi). Đang chạy thì không cho xóa. */
  forget(id: string) {
    if (this.running?.id === id) throw new Error('Đang tạo transcript cho bản ghi này — đợi xong rồi xóa');
    this.queue = this.queue.filter((j) => j.id !== id);
    this.index.delete(id);
  }

  // -------------------------------------------------------------------------
  // Xử lý
  // -------------------------------------------------------------------------
  private async pump() {
    if (this.running) return;
    const job = this.queue.shift();
    if (!job) return;
    this.running = job;
    try {
      if (job.kind === 'full') await this.runTranscribe(job.id);
      await this.runSummary(job.id);
    } catch (e) {
      log(`[${job.id}] lỗi ngoài dự kiến:`, (e as Error).message);
    } finally {
      this.running = null;
      void this.pump();
    }
  }

  private readSpeakers(id: string): SpeakerTimelineSample[] {
    const p = join(dirOf(id), 'speakers.json');
    if (!existsSync(p)) return [];
    try {
      const raw = JSON.parse(readFileSync(p, 'utf8'));
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((x): x is SpeakerTimelineSample =>
          Boolean(x) && typeof x.t === 'number' && Number.isFinite(x.t) && Array.isArray(x.speakers),
        )
        .sort((a, b) => a.t - b.t);
    } catch {
      return [];
    }
  }

  private async runTranscribe(id: string): Promise<void> {
    const engine = this.engine!;
    const info = this.source.read(id);
    if (!info) return;
    this.beforeJob?.();
    const segs = info.segments.filter((s) => s.main);
    const total = segs.reduce((a, s) => a + Math.max(1, s.main!.durationSec ?? 1), 0);
    const speakerSamples = this.readSpeakers(id);
    let doneSec = 0;
    let lastEmit = -10;
    let lastStage: TranscriptStatus['stage'] | undefined = 'extracting';
    const setProgress = (pct: number, stage?: TranscriptStatus['stage']) => {
      const nextStage = stage ?? lastStage;
      if (nextStage === lastStage && pct - lastEmit < 5 && pct < 100) return;
      lastEmit = pct;
      lastStage = nextStage;
      this.patch(id, (r) => {
        if (r.transcript) {
          r.transcript.progress = pct;
          if (nextStage) r.transcript.stage = nextStage;
          r.transcript.updatedAt = Date.now();
        }
      });
    };
    this.patch(id, (r) => {
      r.transcript = {
        state: 'running',
        engine: engine.name,
        language: config.transcribe.language,
        progress: 0,
        stage: 'extracting',
        updatedAt: Date.now(),
      };
    });
    log(`[${id}] bắt đầu nhận dạng ${segs.length} đoạn bằng ${engine.name}${speakerSamples.length ? ` (${speakerSamples.length} mốc người nói)` : ''}`);
    const started = Date.now();
    try {
      const result: RecordingTranscript['segments'] = [];
      for (const seg of segs) {
        const dur = Math.max(1, seg.main!.durationSec ?? 1);
        const rawCues = await engine.transcribe(
          join(dirOf(id), seg.main!.name),
          join(dirOf(id), `.tx-seg-${String(seg.index).padStart(3, '0')}`),
          dur,
          (f, stage) => setProgress(Math.min(99, Math.round(((doneSec + f * dur) / total) * 100)), stage),
        );
        const baseMs = seg.mainStartedAt ?? seg.startedAt;
        const cues: TranscriptCue[] = speakerSamples.length
          ? rawCues.map((c) => {
              const speaker = attributeTimelineSpeaker(speakerSamples, baseMs + c.start * 1000, baseMs + c.end * 1000);
              return speaker ? { ...c, speaker } : c;
            })
          : rawCues;
        doneSec += dur;
        const srtName = seg.main!.name.replace(/\.mp4$/i, '.srt');
        writeFileSync(join(dirOf(id), srtName), '﻿' + toSrt(cues), 'utf8');
        result.push({ index: seg.index, srt: srtName, cues });
      }
      if (!existsSync(dirOf(id))) return; // bị xóa trong lúc chạy
      const doc: RecordingTranscript = {
        recordingId: id,
        language: config.transcribe.language,
        engine: engine.name,
        generatedAt: Date.now(),
        segments: result,
        summary: null,
      };
      atomicWriteJsonSync(join(dirOf(id), 'transcript.json'), doc);
      writeFileSync(join(dirOf(id), 'transcript.txt'), '﻿' + this.plainText(info, result), 'utf8');
      const count = result.reduce((a, s) => a + s.cues.length, 0);
      this.patch(id, (r) => {
        for (const s of r.segments) {
          const t = result.find((x) => x.index === s.index);
          if (t?.srt) s.transcript = { name: t.srt, size: statSync(join(dirOf(id), t.srt)).size, durationSec: s.main?.durationSec ?? null };
        }
        r.transcript = { state: 'done', engine: engine.name, language: config.transcribe.language, progress: 100, cues: count, updatedAt: Date.now() };
        if (count === 0 && r.summary && r.summary.state === 'pending') {
          r.summary = { state: 'disabled', error: 'Không nhận dạng được lời nói nào', updatedAt: Date.now() };
        }
      }, true);
      log(`[${id}] xong: ${count} câu trong ${Math.round((Date.now() - started) / 1000)} s`);
    } catch (e) {
      const msg = (e as Error).message;
      log(`[${id}] lỗi nhận dạng:`, msg);
      this.patch(id, (r) => {
        r.transcript = { state: 'error', engine: engine.name, language: config.transcribe.language, error: msg, updatedAt: Date.now() };
        if (r.summary?.state === 'pending') r.summary = { state: 'disabled', error: 'Chưa có transcript', updatedAt: Date.now() };
      }, true);
    }
  }

  private async runSummary(id: string): Promise<void> {
    const info = this.source.read(id);
    if (!info || info.summary?.state !== 'pending' || !this.summarizer) return;
    const tPath = join(dirOf(id), 'transcript.json');
    if (!existsSync(tPath)) return;
    this.beforeJob?.();
    const doc = JSON.parse(readFileSync(tPath, 'utf8')) as RecordingTranscript;
    this.patch(id, (r) => { r.summary = { state: 'running', engine: this.summarizer!.name, updatedAt: Date.now() }; });
    try {
      const md = await this.summarizer.summarize({
        title: info.title,
        conference: info.conferenceName,
        date: new Date(info.createdAt).toLocaleString('vi-VN'),
        transcript: this.plainText(info, doc.segments),
      });
      if (!existsSync(dirOf(id))) return;
      writeFileSync(join(dirOf(id), 'summary.md'), md, 'utf8');
      doc.summary = md;
      atomicWriteJsonSync(tPath, doc);
      this.patch(id, (r) => { r.summary = { state: 'done', engine: this.summarizer!.name, updatedAt: Date.now() }; }, true);
      log(`[${id}] đã tóm tắt (${md.length} ký tự)`);
    } catch (e) {
      const msg = (e as Error).message;
      log(`[${id}] lỗi tóm tắt:`, msg);
      this.patch(id, (r) => { r.summary = { state: 'error', engine: this.summarizer!.name, error: msg, updatedAt: Date.now() }; }, true);
    }
  }

  /** Văn bản thuần: mỗi đoạn một tiêu đề, mỗi câu "[HH:MM:SS] Tên: nội dung" (giờ tính từ đầu đoạn). */
  private plainText(info: RecordingInfo, segs: { index: number; cues: TranscriptCue[] }[]): string {
    const multi = segs.length > 1;
    return segs
      .map((s) => {
        const seg = info.segments.find((x) => x.index === s.index);
        const head = multi ? `--- Đoạn ${s.index}${seg ? ` (bắt đầu ${new Date(seg.mainStartedAt ?? seg.startedAt).toLocaleTimeString('vi-VN')})` : ''} ---\n` : '';
        return head + s.cues.map((c) => `[${clock(c.start)}] ${c.speaker ? `${c.speaker}: ` : ''}${c.text}`).join('\n');
      })
      .join('\n\n') + '\n';
  }

  /** Đọc - sửa - ghi meta.json; trả bản đã sửa và (tuỳ chọn) báo backend. */
  private patch(id: string, fn: (r: RecordingInfo) => void, notify = true): RecordingInfo | null {
    const p = join(dirOf(id), 'meta.json');
    if (!existsSync(p)) return null;
    let info: RecordingInfo;
    try { info = JSON.parse(readFileSync(p, 'utf8')) as RecordingInfo; } catch { return null; }
    fn(info);
    atomicWriteJsonSync(p, info);
    if (notify && info.transcript) {
      this.emit({ type: 'transcript_state', sessionId: id, title: info.title, transcript: info.transcript, summary: info.summary });
    }
    return info;
  }

  // -------------------------------------------------------------------------
  // Đọc transcript + tìm kiếm
  // -------------------------------------------------------------------------
  read(id: string): RecordingTranscript | null {
    const p = join(dirOf(id), 'transcript.json');
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(id) || !existsSync(p)) return null;
    try { return JSON.parse(readFileSync(p, 'utf8')) as RecordingTranscript; } catch { return null; }
  }

  private indexed(id: string): IndexedTranscript | null {
    const p = join(dirOf(id), 'transcript.json');
    const sp = join(dirOf(id), 'summary.md');
    let mtime: number;
    try { mtime = statSync(p).mtimeMs; } catch { this.index.delete(id); return null; }
    let summaryMtime = 0;
    try { summaryMtime = statSync(sp).mtimeMs; } catch { /* chưa có tóm tắt */ }
    const cached = this.index.get(id);
    if (cached && cached.mtime === mtime && cached.summaryMtime === summaryMtime) return cached;
    const doc = this.read(id);
    if (!doc) return null;
    const cues = doc.segments.flatMap((s) =>
      s.cues.map((c) => ({
        segment: s.index,
        start: c.start,
        end: c.end,
        text: c.text,
        ...(c.speaker ? { speaker: c.speaker } : {}),
        folded: foldText(c.speaker ? `${c.speaker} ${c.text}` : c.text),
      })),
    );
    const summary = doc.summary ?? (summaryMtime ? readFileSync(sp, 'utf8') : '');
    const entry: IndexedTranscript = { mtime, summaryMtime, cues, folded: cues.map((c) => c.folded).join(' '), summaryFolded: foldText(summary) };
    this.index.set(id, entry);
    return entry;
  }

  search(q: string, mode: RecordingSearchMode, limit = 100, perRecording = 5): { total: number; items: RecordingSearchHit[] } {
    const terms = queryTerms(q);
    const items: RecordingSearchHit[] = [];
    let total = 0;
    for (const r of this.source.listFromDisk()) {
      const titleMatch = terms.length > 0 && (mode === 'title' || mode === 'all')
        && matchesAll(foldText([r.title, r.description, r.conferenceName, r.startedBy ?? ''].join(' ')), terms);
      let matches: RecordingSearchHit['matches'] = [];
      let totalMatches = 0;
      let summaryMatch = false;
      if (terms.length && (mode === 'content' || mode === 'all')) {
        const ix = this.indexed(r.id);
        if (ix) {
          summaryMatch = matchesAll(ix.summaryFolded, terms);
          if (matchesAll(ix.folded, terms) || summaryMatch) {
            let hits = ix.cues.filter((c) => matchesAll(c.folded, terms));
            if (!hits.length) hits = ix.cues.filter((c) => terms.some((t) => c.folded.includes(t)));
            totalMatches = hits.length;
            matches = hits.slice(0, perRecording).map(({ segment, start, end, text, speaker }) => ({
              segment,
              start,
              end,
              text,
              ...(speaker ? { speaker } : {}),
            }));
          }
        }
      }
      const hit = !terms.length || titleMatch || totalMatches > 0 || summaryMatch;
      if (!hit) continue;
      total++;
      if (items.length < limit) items.push({ recording: r, titleMatch, matches, totalMatches, summaryMatch });
    }
    return { total, items };
  }

}
