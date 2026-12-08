// Engine chuyển giọng nói thành văn bản:
//  - whisper-cpp: chạy whisper-cli (whisper.cpp) ngay trên máy recorder — không gửi âm thanh ra ngoài.
//  - openai: API /audio/transcriptions tương thích OpenAI (OpenAI, Groq, speaches / faster-whisper-server tự dựng…).
// Mỗi engine nhận file MP4 của một đoạn và trả về danh sách câu (giây tính từ đầu file).

import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import type { TranscriptCue, TranscriptStatus } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import { assertInternal } from './internalOnly.ts';
import { cleanCues, parseSrt } from './srt.ts';

export type ProgressFn = (fraction: number, stage?: TranscriptStatus['stage']) => void;

export interface TranscribeEngine {
  readonly name: string;
  transcribe(mediaPath: string, workBase: string, durationSec: number, onProgress: ProgressFn): Promise<TranscriptCue[]>;
}

function run(bin: string, args: string[], onStderr?: (chunk: string) => void, timeoutMs = 0) {
  return new Promise<{ code: number | null; err: string }>((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    const t = timeoutMs ? setTimeout(() => p.kill('SIGKILL'), timeoutMs) : undefined;
    p.stderr.on('data', (d: Buffer) => {
      const s = d.toString();
      err = (err + s).slice(-6000);
      onStderr?.(s);
    });
    p.on('exit', (code) => { clearTimeout(t); resolve({ code, err }); });
    p.on('error', (e) => { clearTimeout(t); resolve({ code: -1, err: e.message }); });
  });
}

const lastLines = (s: string, n = 2) => s.trim().split(/\r?\n/).slice(-n).join(' | ');

/** Lọc nhiễu nền tần số thấp/cao + chuẩn hóa âm lượng (EBU R128) trước khi đưa vào Whisper. */
const VOICE_ENHANCE_FILTER = 'highpass=f=80,lowpass=f=7600,loudnorm=I=-16:TP=-1.5:LRA=11';

/** Tách tiếng từ MP4: mono 16 kHz (định dạng Whisper cần), có lọc nhiễu & nâng chuẩn âm lượng. */
async function extractAudio(src: string, out: string, opts: { start?: number; length?: number; codec: 'wav' | 'flac' }) {
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  if (opts.start) args.push('-ss', String(opts.start));
  args.push('-i', src);
  if (opts.length) args.push('-t', String(opts.length));
  args.push(
    '-vn',
    '-af', VOICE_ENHANCE_FILTER,
    '-ac', '1',
    '-ar', '16000',
    ...(opts.codec === 'wav' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'flac']),
    out,
  );
  const r = await run(config.ffmpeg, args);
  if (r.code !== 0 || !existsSync(out)) throw new Error(`Không tách được âm thanh: ${lastLines(r.err)}`);
}

// ---------------------------------------------------------------------------
// whisper.cpp
// ---------------------------------------------------------------------------
class WhisperCppEngine implements TranscribeEngine {
  readonly name = 'whisper.cpp';

  async transcribe(mediaPath: string, workBase: string, _duration: number, onProgress: ProgressFn) {
    const t = config.transcribe;
    if (!t.whisperModel || !existsSync(t.whisperModel)) {
      throw new Error(`Không thấy model Whisper (WHISPER_MODEL=${t.whisperModel || 'chưa đặt'}) — tải ggml-large-v3-turbo.bin vào recorder/tools/whisper/models`);
    }
    const wav = `${workBase}.wav`;
    onProgress(0.02, 'extracting');
    await extractAudio(mediaPath, wav, { codec: 'wav' });
    try {
      onProgress(0.08, 'loading');
      const args = [
        '-m', t.whisperModel, '-f', wav, '-l', t.language || 'auto',
        '-t', String(t.whisperThreads), '-sns', '-nth', '0.65', '-et', '2.20',
        '-osrt', '-of', workBase, '-pp',
        ...(t.prompt ? ['--prompt', t.prompt] : []),
        ...(t.whisperVadModel && existsSync(t.whisperVadModel)
          ? ['--vad', '-vm', t.whisperVadModel, '--vad-threshold', '0.50', '--vad-speech-pad-ms', '120']
          : []),
        ...t.whisperExtraArgs,
      ];
      const r = await run(t.whisperPath, args, (chunk) => {
        // whisper_print_progress_callback: progress =  45%
        const m = [...chunk.matchAll(/progress\s*=\s*(\d+)%/g)].pop();
        if (m) onProgress(0.08 + (Number(m[1]) / 100) * 0.91, 'transcribing');
      });
      const srt = `${workBase}.srt`;
      if (r.code !== 0 || !existsSync(srt)) {
        throw new Error(`whisper-cli lỗi (mã ${r.code}): ${lastLines(r.err, 3)}${r.code === -1 ? ` — kiểm tra WHISPER_CPP_PATH=${t.whisperPath}` : ''}`);
      }
      const cues = parseSrt(readFileSync(srt, 'utf8'));
      rmSync(srt, { force: true });
      return cleanCues(cues);
    } finally {
      rmSync(wav, { force: true });
    }
  }
}

// ---------------------------------------------------------------------------
// API tương thích OpenAI (/audio/transcriptions)
// ---------------------------------------------------------------------------
interface VerboseJson {
  text?: string;
  segments?: { start: number; end: number; text: string }[];
}

class OpenAiCompatibleEngine implements TranscribeEngine {
  readonly name: string;
  constructor() {
    assertInternal(config.transcribe.apiUrl, 'TRANSCRIBE_API_URL');
    this.name = `${config.transcribe.apiModel} (${new URL(config.transcribe.apiUrl).host})`;
  }

  async transcribe(mediaPath: string, workBase: string, durationSec: number, onProgress: ProgressFn) {
    const t = config.transcribe;
    const chunk = Math.max(60, t.chunkMinutes * 60);
    const total = Math.max(durationSec, 1);
    const cues: TranscriptCue[] = [];
    for (let start = 0, i = 0; start < total; start += chunk, i++) {
      const part = `${workBase}-${i}.flac`;
      onProgress(Math.max(0.02, start / total), 'extracting');
      await extractAudio(mediaPath, part, { start, length: chunk, codec: 'flac' });
      try {
        onProgress(Math.max(0.05, (start + chunk * 0.2) / total), 'transcribing');
        const form = new FormData();
        form.append('file', new Blob([readFileSync(part)], { type: 'audio/flac' }), basename(part));
        form.append('model', t.apiModel);
        if (t.language) form.append('language', t.language);
        if (t.prompt) form.append('prompt', t.prompt);
        form.append('response_format', 'verbose_json');
        form.append('timestamp_granularities[]', 'segment');
        const res = await fetch(`${t.apiUrl}/audio/transcriptions`, {
          method: 'POST',
          headers: t.apiKey ? { Authorization: `Bearer ${t.apiKey}` } : {},
          body: form,
          signal: AbortSignal.timeout(15 * 60_000),
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`API nhận dạng giọng nói trả ${res.status}: ${text.slice(0, 300)}`);
        let j: VerboseJson;
        try { j = JSON.parse(text) as VerboseJson; } catch { j = { text }; }
        if (j.segments?.length) {
          for (const s of j.segments) cues.push({ start: start + s.start, end: start + s.end, text: s.text });
        } else if (j.text?.trim()) {
          cues.push({ start, end: Math.min(total, start + chunk), text: j.text.trim() });
        }
      } finally {
        rmSync(part, { force: true });
      }
      onProgress(Math.min(1, (start + chunk) / total), 'transcribing');
    }
    return cleanCues(cues);
  }
}

export function createEngine(): TranscribeEngine | null {
  switch (config.transcribe.engine) {
    case 'whisper-cpp': return new WhisperCppEngine();
    case 'openai': return new OpenAiCompatibleEngine();
    default: return null;
  }
}
