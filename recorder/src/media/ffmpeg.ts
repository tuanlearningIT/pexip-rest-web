// Chạy ffmpeg ghi RTP (127.0.0.1) sang MPEG-TS an toàn mất điện, rồi remux sang MP4 faststart.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, statSync, unlinkSync } from 'node:fs';
import { config } from '../config.ts';

/** Lọc nhiễu nền + cân bằng âm lượng thời gian thực (độ trễ thấp) cho luồng PCM gửi whisper-server. */
const LIVE_VOICE_FILTER = 'highpass=f=80,lowpass=f=7600,dynaudnorm=f=150:g=11:p=0.9:m=5';

export class Capture {
  private proc: ChildProcess | null = null;
  private stderr = '';
  private exited: Promise<number | null> | null = null;
  private stopping = false;

  constructor(
    public readonly label: string,
    private sdpPath: string,
    public readonly outPath: string,
    private withAudio: boolean,
    /** Nhận thêm tiếng PCM s16le 16 kHz mono qua stdout (cho transcript trực tiếp). */
    private onPcm?: (pcm: Buffer) => void,
  ) {}

  start() {
    const isWin = process.platform === 'win32';
    const args = [
      '-hide_banner', '-loglevel', 'warning', ...(isWin ? [] : ['-nostdin']),
      '-protocol_whitelist', 'file,udp,rtp',
      '-fflags', '+genpts+discardcorrupt',
      '-analyzeduration', this.withAudio ? '3000000' : '1500000', '-probesize', '5000000',
      '-reorder_queue_size', '500',
      '-buffer_size', '8388608',
      '-i', this.sdpPath,
      ...(this.withAudio ? ['-map', '0:v?', '-map', '0:a?', '-c:a', 'aac', '-b:a', '96k', '-ar', '48000'] : ['-map', '0:v']),
      '-c:v', 'copy',
      '-flush_packets', '1',
      '-f', 'mpegts', '-y', this.outPath,
      // Đầu ra phụ: tiếng thô đã lọc nhiễu & cân bằng âm lượng cho transcript trực tiếp (không ảnh hưởng file ghi)
      ...(this.withAudio && this.onPcm
        ? ['-map', '0:a', '-af', LIVE_VOICE_FILTER, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 's16le', 'pipe:1']
        : []),
    ];
    const p = spawn(config.ffmpeg, args, {
      stdio: [isWin ? 'pipe' : 'ignore', this.onPcm && this.withAudio ? 'pipe' : 'ignore', 'pipe'],
      windowsHide: true,
    });
    this.proc = p;
    p.stdin?.on('error', () => {});
    if (p.stdout && this.onPcm) {
      const sink = this.onPcm;
      // Luôn đọc hết stdout (kể cả khi transcript lỗi) để ffmpeg không bị nghẽn và làm hỏng file ghi.
      p.stdout.on('data', (d: Buffer) => {
        try { sink(d); } catch { /* bỏ qua lỗi transcript, không ảnh hưởng ghi hình */ }
      });
      p.stdout.on('error', () => {});
    }
    p.stderr?.on('data', (d: Buffer) => {
      this.stderr = (this.stderr + d.toString()).slice(-4000);
    });
    this.exited = new Promise((resolve) => {
      p.on('exit', (code, sig) => {
        if (code !== 0 && sig !== 'SIGKILL' && !this.stopping) {
          console.error(`ffmpeg ${this.label} thoát mã ${code ?? sig}: ${this.lastError()}`);
        }
        if (this.stderr.trim()) console.log(`ffmpeg ${this.label}: ${this.lastError()}`);
        resolve(code);
      });
      p.on('error', (e) => {
        this.stderr += `\n${e.message}`;
        resolve(-1);
      });
    });
  }

  async stop(): Promise<void> {
    if (!this.proc || !this.exited) return;
    this.stopping = true;
    if (this.proc.exitCode === null) {
      if (process.platform === 'win32' && this.proc.stdin && !this.proc.stdin.destroyed) {
        try {
          this.proc.stdin.write('q\n');
          this.proc.stdin.end();
        } catch {
          this.proc.kill();
        }
      } else {
        this.proc.kill(process.platform === 'win32' ? undefined : 'SIGINT');
      }
      const t = setTimeout(() => this.proc?.kill('SIGKILL'), 2000);
      await this.exited;
      clearTimeout(t);
    }
  }

  waitReady(settleMs = 350): Promise<boolean> {
    if (!this.proc || this.stopping) return Promise.resolve(false);
    if (this.proc.exitCode !== null) return Promise.resolve(false);
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        this.proc?.off('exit', onExit);
        this.proc?.off('error', onExit);
        resolve(ok);
      };
      const onExit = () => finish(false);
      this.proc?.once('exit', onExit);
      this.proc?.once('error', onExit);
      const timer = setTimeout(() => {
        finish(Boolean(this.proc && !this.stopping && this.proc.exitCode === null));
      }, settleMs);
      timer.unref?.();
    });
  }

  lastError() {
    return this.stderr.trim().split('\n').slice(-3).join(' | ');
  }
}

const run = (bin: string, args: string[], timeoutMs: number) =>
  new Promise<{ code: number | null; out: string; err: string }>((resolve) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    let settled = false;
    const done = (code: number | null, errText: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, out, err: errText });
    };
    const timer = setTimeout(() => {
      try { p.kill('SIGKILL'); } catch { /* ignore */ }
      done(-1, `Quá thời gian xử lý (${Math.round(timeoutMs / 1000)}s)`);
    }, timeoutMs);
    timer.unref();
    p.stdout.on('data', (d: Buffer) => { out = (out + d.toString()).slice(-64_000); });
    p.stderr.on('data', (d: Buffer) => { err = (err + d.toString()).slice(-4000); });
    p.on('close', (code) => done(code, err));
    p.on('error', (e) => done(-1, e.message));
  });

export async function probeDuration(path: string): Promise<number | null> {
  const r = await run(
    config.ffprobe,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
    30_000,
  );
  const d = Number(r.out.trim());
  return Number.isFinite(d) && d > 0 ? Math.round(d * 10) / 10 : null;
}

export async function finalizeTs(tsPath: string, mp4Path: string): Promise<{ size: number; durationSec: number | null } | null> {
  if (!existsSync(tsPath) || statSync(tsPath).size < 1000) {
    if (existsSync(tsPath)) unlinkSync(tsPath);
    return null;
  }
  const sizeMb = statSync(tsPath).size / (1024 * 1024);
  const attempts: Array<{ args: string[]; timeoutMs: number }> = [
    {
      args: ['-hide_banner', '-loglevel', 'error', '-y', '-i', tsPath, '-map', '0:v?', '-map', '0:a?', '-c', 'copy', '-movflags', '+faststart', mp4Path],
      timeoutMs: Math.max(5 * 60_000, Math.min(30 * 60_000, Math.ceil(sizeMb * 500))),
    },
    {
      args: ['-hide_banner', '-loglevel', 'error', '-y', '-i', tsPath, '-map', '0:v?', '-map', '0:a?', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', mp4Path],
      timeoutMs: Math.max(10 * 60_000, Math.min(60 * 60_000, Math.ceil(sizeMb * 1500))),
    },
    {
      args: ['-hide_banner', '-loglevel', 'error', '-y', '-i', tsPath, '-map', '0:v?', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', mp4Path],
      timeoutMs: Math.max(30 * 60_000, Math.min(6 * 3600_000, Math.ceil(sizeMb * 15_000))),
    },
  ];
  let lastErr = '';
  let ok = false;
  for (const attempt of attempts) {
    const r = await run(config.ffmpeg, attempt.args, attempt.timeoutMs);
    if (r.code === 0 && existsSync(mp4Path) && statSync(mp4Path).size > 0) {
      ok = true;
      break;
    }
    lastErr = r.err.trim().split('\n').pop() || lastErr;
    if (existsSync(mp4Path)) {
      try { unlinkSync(mp4Path); } catch { /* ignore */ }
    }
  }
  if (!ok) {
    throw new Error(`Chuyển ${tsPath} sang MP4 lỗi: ${lastErr}`);
  }
  unlinkSync(tsPath);
  return { size: statSync(mp4Path).size, durationSec: await probeDuration(mp4Path) };
}
