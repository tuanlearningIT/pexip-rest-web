// Hậu kỳ FFmpeg ghép luồng hình người nói (main) và nội dung trình chiếu (slides)
// thành 01 file MP4 kết hợp duy nhất theo layout cuộc họp (Mục 1.2 & 7.2).

import { spawn } from 'node:child_process';
import { existsSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RecordingFile, RecordingInfo } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import { probeDuration } from './ffmpeg.ts';

function runFfmpeg(args: string[], timeoutMs: number): Promise<{ code: number | null; err: string }> {
  return new Promise((resolve) => {
    const p = spawn(config.ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    let settled = false;
    const done = (code: number | null, errText: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, err: errText });
    };
    const timer = setTimeout(() => {
      try { p.kill('SIGKILL'); } catch { /* ignore */ }
      done(-1, 'Quá thời gian ghép file MP4 kết hợp');
    }, timeoutMs);
    timer.unref();
    p.stderr.on('data', (d: Buffer) => { err = (err + d.toString()).slice(-4000); });
    p.on('close', (code) => done(code, err));
    p.on('error', (e) => done(-1, e.message));
  });
}

export async function composeSegmentDualMp4(params: {
  mainPath: string;
  slidesPath: string;
  outPath: string;
  offsetSec: number;
  slidesDurationSec: number | null;
}): Promise<{ size: number; durationSec: number | null } | null> {
  if (!existsSync(params.mainPath) || !existsSync(params.slidesPath)) return null;
  const slidesDur = params.slidesDurationSec ?? (await probeDuration(params.slidesPath)) ?? 0;
  if (slidesDur <= 0.2) return null;

  const safeOffset = Number.isFinite(params.offsetSec)
    ? Math.max(0, Math.round(params.offsetSec * 1000) / 1000)
    : 0;
  const endT = Math.round((safeOffset + slidesDur) * 1000) / 1000;
  const sizeMb = (statSync(params.mainPath).size + statSync(params.slidesPath).size) / (1024 * 1024);
  const timeoutMs = Math.max(15 * 60_000, Math.min(4 * 3600_000, Math.ceil(sizeMb * 12_000)));

  // Khi chưa có trình chiếu (t < safeOffset) hoặc đã kết thúc trình chiếu (t > endT): hiển thị toàn khung 1280x720 hình người nói.
  // Trong suốt thời gian trình chiếu: ghép 70% khung trái (896x720) cho nội dung trình chiếu + 30% khung phải (384x720) cho hình người nói.
  const filter = [
    '[0:v]fps=25,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x070d19,setsar=1,split=2[base][mainsrc]',
    '[mainsrc]scale=384:720:force_original_aspect_ratio=decrease,pad=384:720:(ow-iw)/2:(oh-ih)/2:color=0x0b1222,setsar=1[pip]',
    '[1:v]fps=25,scale=896:720:force_original_aspect_ratio=decrease,pad=1280:720:(896-iw)/2:(720-ih)/2:color=0x0b1222,setsar=1[slidecanvas]',
    '[base][slidecanvas]overlay=0:0:eof_action=pass:repeatlast=0[stage]',
    `[stage][pip]overlay=896:0:enable='between(t,${safeOffset},${endT})'[vout]`,
  ].join(';');

  const baseArgs = [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', params.mainPath,
    ...(safeOffset > 0 ? ['-itsoffset', String(safeOffset)] : []),
    '-i', params.slidesPath,
    '-filter_complex', filter,
    '-map', '[vout]',
    '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
  ];

  for (const audioArgs of [['-c:a', 'copy'], ['-c:a', 'aac', '-b:a', '96k']]) {
    const r = await runFfmpeg([...baseArgs, ...audioArgs, '-movflags', '+faststart', params.outPath], timeoutMs);
    if (r.code === 0 && existsSync(params.outPath) && statSync(params.outPath).size > 0) {
      return {
        size: statSync(params.outPath).size,
        durationSec: await probeDuration(params.outPath),
      };
    }
    if (existsSync(params.outPath)) {
      try { unlinkSync(params.outPath); } catch { /* ignore */ }
    }
  }
  return null;
}

async function concatSegmentFiles(
  dir: string,
  fileNames: string[],
  outPath: string,
): Promise<{ size: number; durationSec: number | null } | null> {
  const listPath = join(dir, 'concat-segments.txt');
  const listContent = fileNames
    .map((n) => `file '${n.replace(/'/g, "'\\''")}'`)
    .join('\n');
  writeFileSync(listPath, listContent, 'utf8');

  try {
    const copyRes = await runFfmpeg(
      ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', outPath],
      20 * 60_000,
    );
    if (copyRes.code === 0 && existsSync(outPath) && statSync(outPath).size > 0) {
      return { size: statSync(outPath).size, durationSec: await probeDuration(outPath) };
    }
    if (existsSync(outPath)) {
      try { unlinkSync(outPath); } catch { /* ignore */ }
    }

    const reencodeRes = await runFfmpeg(
      [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'concat', '-safe', '0', '-i', listPath,
        '-vf', 'fps=25,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x070d19,setsar=1',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '96k',
        '-movflags', '+faststart',
        outPath,
      ],
      60 * 60_000,
    );
    if (reencodeRes.code === 0 && existsSync(outPath) && statSync(outPath).size > 0) {
      return { size: statSync(outPath).size, durationSec: await probeDuration(outPath) };
    }
    if (existsSync(outPath)) {
      try { unlinkSync(outPath); } catch { /* ignore */ }
    }
    return null;
  } finally {
    if (existsSync(listPath)) {
      try { unlinkSync(listPath); } catch { /* ignore */ }
    }
  }
}

export async function buildSessionComposite(dir: string, info: RecordingInfo): Promise<void> {
  const validSegs = info.segments.filter((s) => Boolean(s.main));
  if (validSegs.length === 0) return;

  for (const seg of validSegs) {
    if (seg.main && seg.slides) {
      const combName = `seg-${String(seg.index).padStart(3, '0')}-combined.mp4`;
      const combPath = join(dir, combName);
      const offsetSec =
        seg.mainStartedAt && seg.slidesStartedAt
          ? (seg.slidesStartedAt - seg.mainStartedAt) / 1000
          : 0;
      const composed = await composeSegmentDualMp4({
        mainPath: join(dir, seg.main.name),
        slidesPath: join(dir, seg.slides.name),
        outPath: combPath,
        offsetSec,
        slidesDurationSec: seg.slides.durationSec,
      });
      if (composed) {
        seg.combined = { name: combName, size: composed.size, durationSec: composed.durationSec };
      }
    }
  }

  const perSegUnified: RecordingFile[] = validSegs
    .map((s) => s.combined ?? s.main)
    .filter((f): f is RecordingFile => Boolean(f));

  if (perSegUnified.length === 1) {
    info.combinedFile = perSegUnified[0];
    return;
  }

  const outName = 'combined.mp4';
  const merged = await concatSegmentFiles(
    dir,
    perSegUnified.map((f) => f.name),
    join(dir, outName),
  );
  if (merged) {
    info.combinedFile = { name: outName, size: merged.size, durationSec: merged.durationSec };
  } else {
    info.combinedFile = perSegUnified[0];
  }
}
