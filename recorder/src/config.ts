// Cấu hình recorder đọc từ .env (node --env-file=.env).
// Hỗ trợ RECORDER_PUBLIC_IP=auto (tự nhận diện IPv4 LAN thật của từng máy)
// và BACKEND_EVENTS_URL=auto (tự trỏ về http://127.0.0.1:<BACKEND_PORT>/api/recorder/events).

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { env as readEnv, envBool } from '../../shared/node/env.ts';
import { detectLocalIpv4 } from '../../shared/node/net.ts';

const env = (name: string, fallback?: string): string => readEnv(name, fallback, 'recorder/.env.example');

const allowedSipSources = env('ALLOWED_SIP_SOURCES', '').split(',').map((s) => s.trim()).filter(Boolean);
const rawPublicIp = env('RECORDER_PUBLIC_IP', 'auto').trim();
const resolvedPublicIp =
  !rawPublicIp || rawPublicIp.toLowerCase() === 'auto'
    ? detectLocalIpv4(allowedSipSources)
    : rawPublicIp;

const backendPort = Number(env('BACKEND_PORT', '4000'));
const rawEventsUrl = env('BACKEND_EVENTS_URL', 'auto').trim();
const resolvedEventsUrl =
  !rawEventsUrl || rawEventsUrl.toLowerCase() === 'auto'
    ? `http://127.0.0.1:${backendPort}/api/recorder/events`
    : rawEventsUrl.toLowerCase() === 'auto-lan'
      ? `http://${resolvedPublicIp}:${backendPort}/api/recorder/events`
      : rawEventsUrl.includes('{LAN_IP}')
        ? rawEventsUrl.replaceAll('{LAN_IP}', resolvedPublicIp)
        : rawEventsUrl;

/** Tự tìm ffmpeg.exe / ffprobe.exe trên Windows (WinGet, C:\ffmpeg, Scoop, Chocolatey) khi Terminal chưa nạp lại PATH. */
function resolveMediaBinary(raw: string, baseName: 'ffmpeg' | 'ffprobe'): string {
  // Nếu đường dẫn cấu hình trong .env có thật trên đĩa thì dùng luôn
  if (raw !== baseName && raw !== `${baseName}.exe` && existsSync(raw)) return raw;
  if (process.platform !== 'win32') return raw;

  const exe = `${baseName}.exe`;
  const localApp = process.env.LOCALAPPDATA ?? '';
  const userProf = process.env.USERPROFILE ?? '';
  const directCandidates = [
    localApp ? join(localApp, 'Microsoft', 'WinGet', 'Links', exe) : '',
    join('C:', 'ffmpeg', 'bin', exe),
    join('C:', 'Program Files', 'ffmpeg', 'bin', exe),
    join('C:', 'ProgramData', 'chocolatey', 'bin', exe),
    userProf ? join(userProf, 'scoop', 'shims', exe) : '',
  ].filter(Boolean);

  for (const p of directCandidates) {
    if (existsSync(p)) {
      if (raw !== p) console.log(`[recorder] Tự tìm thấy ${baseName}: ${p}`);
      return p;
    }
  }

  // Quét nhanh thư mục WinGet Packages (VD: Gyan.FFmpeg_.../ffmpeg-.../bin/ffmpeg.exe)
  if (localApp) {
    const pkgRoot = join(localApp, 'Microsoft', 'WinGet', 'Packages');
    if (existsSync(pkgRoot)) {
      try {
        for (const pkg of readdirSync(pkgRoot)) {
          if (!/ffmpeg/i.test(pkg)) continue;
          const pkgDir = join(pkgRoot, pkg);
          for (const sub of readdirSync(pkgDir)) {
            const binPath = join(pkgDir, sub, 'bin', exe);
            if (existsSync(binPath)) {
              console.log(`[recorder] Tự tìm thấy ${baseName}: ${binPath}`);
              return binPath;
            }
          }
        }
      } catch {
        // Bỏ qua nếu không đọc được thư mục
      }
    }
  }

  return raw;
}

if (!rawPublicIp || rawPublicIp.toLowerCase() === 'auto') {
  console.log(`[recorder] Tự nhận diện RECORDER_PUBLIC_IP = ${resolvedPublicIp}`);
}

const resolvedFfmpeg = resolveMediaBinary(env('FFMPEG_PATH', 'ffmpeg'), 'ffmpeg');
const resolvedFfprobe = resolveMediaBinary(env('FFPROBE_PATH', 'ffprobe'), 'ffprobe');

export const config = {
  publicIp: resolvedPublicIp,
  sipPort: Number(env('SIP_PORT', '5060')),
  rtpPortMin: Number(env('RTP_PORT_MIN', '40000')),
  rtpPortMax: Number(env('RTP_PORT_MAX', '40999')),
  httpHost: env('HTTP_HOST', '0.0.0.0').trim(),
  httpPort: Number(env('HTTP_PORT', '8090').trim()),
  apiToken: env('RECORDER_API_TOKEN').trim(),
  eventsUrl: resolvedEventsUrl,
  dataDir: env('DATA_DIR', './data'),
  ffmpeg: resolvedFfmpeg,
  ffprobe: resolvedFfprobe,
  defaultMaxMinutes: Number(env('DEFAULT_MAX_MINUTES', '480')),
  minFreePercent: Number(env('MIN_FREE_PERCENT', '10')),
  allowedSipSources,
  logSip: envBool('LOG_SIP', false),
};
