// whisper-server (whisper.cpp) cho transcript trực tiếp: model nạp sẵn trong bộ nhớ, mỗi câu chỉ tốn thời gian suy luận.
// - WHISPER_SERVER_URL có giá trị: dùng server đó (phải nằm trong mạng nội bộ).
// - Không có: recorder tự chạy whisper-server.exe cạnh whisper-cli.exe, chỉ nghe 127.0.0.1, tự tắt khi rảnh lâu.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { config } from '../config.ts';
import { assertInternal, assertInternalResolved } from './internalOnly.ts';

const HALLUCINATION_ONLY_RE =
  /^(?:cảm ơn (?:các bạn|mọi người|quý vị)(?: đã)?(?: xem| theo dõi| lắng nghe)?(?: video(?: này)?)?[.!,\s]*|hãy (?:đăng ký|subscribe|like|chia sẻ)[^.!?]*[.!,\s]*|hẹn gặp lại(?: các bạn)?[^.!?]*[.!,\s]*|\[(?:blank_audio|music|applause|silence|âm nhạc|vỗ tay)\]|\((?:âm nhạc|nhạc|tiếng ồn|vỗ tay|im lặng)\))$/i;

const log = (...a: unknown[]) => console.log(new Date().toISOString(), '[live]', ...a);

/** PCM s16le mono 16 kHz → file WAV trong bộ nhớ. */
export function pcmToWav(pcm: Buffer, rate = 16000): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export class WhisperServer {
  private proc: ChildProcess | null = null;
  private starting: Promise<string> | null = null;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private lastErr = '';
  private readonly external: string;

  constructor() {
    this.external = config.live.serverUrl;
    if (this.external) assertInternal(this.external, 'WHISPER_SERVER_URL');
    // Recorder thoát bất ngờ: không để lại whisper-server chiếm RAM/VRAM
    process.once('exit', () => { try { this.proc?.kill(); } catch { /* đã thoát */ } });
  }

  /** Có đủ điều kiện chạy transcript trực tiếp không (để quyết định khi LIVE_TRANSCRIBE=auto). */
  static available(): { ok: boolean; reason?: string } {
    if (config.live.serverUrl) return { ok: true };
    if (!config.live.model || !existsSync(config.live.model)) return { ok: false, reason: 'chưa có model Whisper' };
    if (!existsSync(config.live.serverPath)) return { ok: false, reason: `không thấy ${config.live.serverPath}` };
    return { ok: true };
  }

  get name() {
    return this.external ? `whisper-server (${new URL(this.external).host})` : 'whisper-server (máy recorder)';
  }

  /** Bảo đảm server sẵn sàng, trả base URL. */
  async ensure(): Promise<string> {
    clearTimeout(this.idleTimer);
    if (this.external) {
      await assertInternalResolved(this.external, 'WHISPER_SERVER_URL');
      return this.external;
    }
    if (this.proc && this.proc.exitCode === null && !this.starting) return this.localUrl;
    if (!this.starting) {
      this.starting = this.spawnLocal().finally(() => { this.starting = null; });
    }
    return this.starting;
  }

  private get localUrl() {
    return `http://127.0.0.1:${config.live.serverPort}`;
  }

  private async alive(url: string): Promise<boolean> {
    try {
      const r = await fetch(url + '/', { signal: AbortSignal.timeout(1500) });
      await r.arrayBuffer();
      return r.status < 500;
    } catch {
      return false;
    }
  }

  private async spawnLocal(): Promise<string> {
    const url = this.localUrl;
    // Có thể đã có whisper-server (của lần chạy trước / người quản trị tự chạy) trên cổng này.
    if (await this.alive(url)) {
      log(`dùng whisper-server đang chạy sẵn ở ${url}`);
      return url;
    }
    const args = [
      '-m', config.live.model,
      '-l', config.transcribe.language || 'vi',
      '-t', String(config.live.threads),
      '-sns',
      '-nth', '0.65',
      '-et', '2.20',
      '--host', '127.0.0.1',
      '--port', String(config.live.serverPort),
    ];
    if (config.transcribe.whisperVadModel && existsSync(config.transcribe.whisperVadModel)) {
      args.push(
        '--vad',
        '--vad-model', config.transcribe.whisperVadModel,
        '--vad-threshold', '0.50',
        '--vad-speech-pad-ms', '120',
      );
    }
    log(`khởi động ${config.live.serverPath} (model ${config.live.model}${config.transcribe.whisperVadModel ? ' + Silero VAD' : ''})`);
    this.lastErr = '';
    const p = spawn(config.live.serverPath, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    this.proc = p;
    p.stderr?.on('data', (d: Buffer) => { this.lastErr = (this.lastErr + d.toString()).slice(-2000); });
    p.on('exit', (code) => {
      if (this.proc === p) this.proc = null;
      log(`whisper-server thoát (mã ${code})`);
    });
    let spawnFailed = false;
    p.on('error', (e) => {
      spawnFailed = true;
      this.lastErr += `\n${e.message}`;
    });
    // Nạp model large-v3-turbo mất vài giây tới vài chục giây.
    const t0 = Date.now();
    while (Date.now() - t0 < 180_000) {
      if (spawnFailed || p.exitCode !== null || p.killed) break;
      if (await this.alive(url)) {
        log(`whisper-server sẵn sàng sau ${Math.round((Date.now() - t0) / 1000)} s`);
        return url;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    try { p.kill(); } catch { /* ignore */ }
    const tail = this.lastErr.trim().split(/\r?\n/).slice(-3).join(' | ');
    throw new Error(`Không khởi động được whisper-server: ${tail || 'quá thời gian chờ nạp model'}`);
  }

  /** Nhận dạng một câu (WAV). */
  async infer(wav: Buffer, prompt: string): Promise<string> {
    const base = await this.ensure();
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'chunk.wav');
    form.append('temperature', '0.0');
    form.append('temperature_inc', '0.2');
    form.append('response_format', 'json');
    form.append('language', config.transcribe.language || 'vi');
    if (prompt) form.append('prompt', prompt);
    const res = await fetch(`${base}/inference`, { method: 'POST', body: form, signal: AbortSignal.timeout(120_000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`whisper-server trả ${res.status}: ${text.slice(0, 200)}`);
    let j: { text?: string; error?: string };
    try { j = JSON.parse(text) as { text?: string; error?: string }; } catch { j = { text }; }
    if (j.error) throw new Error(`whisper-server: ${j.error}`);
    const cleaned = (j.text ?? '').replace(/\s+/g, ' ').trim();
    if (!cleaned || HALLUCINATION_ONLY_RE.test(cleaned)) return '';
    return cleaned;
  }

  /** Gọi khi không còn phiên nào cần transcript trực tiếp. */
  scheduleIdleStop() {
    clearTimeout(this.idleTimer);
    if (this.external || !this.proc) return;
    this.idleTimer = setTimeout(() => this.stop(), Math.max(1, config.live.idleStopMinutes) * 60_000);
    this.idleTimer.unref?.();
  }

  stop() {
    clearTimeout(this.idleTimer);
    if (this.proc && this.proc.exitCode === null) {
      log('tắt whisper-server (rảnh)');
      this.proc.kill();
    }
    this.proc = null;
  }
}
