// Đọc / ghi phụ đề SRT và lọc các câu "ảo giác" thường gặp của Whisper khi gặp khoảng lặng.

import type { TranscriptCue } from '../../../shared/recording.ts';

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** 3723.5 → "01:02:03,500" */
export function srtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

export function toSrt(cues: TranscriptCue[]): string {
  return cues
    .map((c, i) => {
      const body = c.speaker ? `${c.speaker}: ${c.text}` : c.text;
      return `${i + 1}\r\n${srtTime(c.start)} --> ${srtTime(c.end)}\r\n${body}\r\n`;
    })
    .join('\r\n');
}

const parseTime = (t: string) => {
  const m = t.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/);
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
};

/** Đọc SRT (hoặc VTT đơn giản) thành danh sách câu. */
export function parseSrt(text: string): TranscriptCue[] {
  const out: TranscriptCue[] = [];
  const blocks = text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n{2,}/);
  for (const b of blocks) {
    const lines = b.split('\n').filter((l) => l.trim() !== '');
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, z] = lines[ti].split('-->');
    const start = parseTime(a);
    const end = parseTime(z.trim().split(/\s+/)[0]);
    const body = lines.slice(ti + 1).join(' ').trim();
    if (Number.isFinite(start) && Number.isFinite(end) && body) out.push({ start, end: Math.max(end, start), text: body });
  }
  return out;
}

/** Câu Whisper hay "bịa" ra ở đoạn im lặng (học từ phụ đề YouTube tiếng Việt). */
const HALLUCINATIONS = [
  /subscribe/i,
  /ghiền mì gõ/i,
  /đăng ký kênh/i,
  /la la school/i,
  /hẹn gặp lại các bạn trong những video tiếp theo/i,
  /^\[(âm nhạc|music|nhạc)\]$/i,
  /^\((âm nhạc|music|nhạc)\)$/i,
];

/** Bỏ câu rỗng, câu ảo giác, và chuỗi câu giống hệt nhau lặp liên tiếp (lỗi vòng lặp của Whisper). */
export function cleanCues(cues: TranscriptCue[]): TranscriptCue[] {
  const out: TranscriptCue[] = [];
  let repeat = 0;
  for (const c of cues) {
    const text = c.text.replace(/\s+/g, ' ').trim();
    if (!text || HALLUCINATIONS.some((re) => re.test(text))) continue;
    const prev = out[out.length - 1];
    if (prev && prev.text === text) {
      repeat++;
      if (repeat >= 2) {
        prev.end = Math.max(prev.end, c.end);
        continue;
      }
    } else {
      repeat = 0;
    }
    out.push({
      start: Math.round(c.start * 1000) / 1000,
      end: Math.round(c.end * 1000) / 1000,
      text,
      ...(c.speaker ? { speaker: c.speaker } : {}),
    });
  }
  return out;
}

/** "[01:02:03] câu nói" — dùng cho transcript.txt và gửi đi tóm tắt. */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}
