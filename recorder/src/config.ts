// Cấu hình recorder đọc từ .env (node --env-file=.env).
// Hỗ trợ RECORDER_PUBLIC_IP=auto (tự nhận diện IPv4 LAN thật của từng máy)
// và BACKEND_EVENTS_URL=auto (tự trỏ về http://127.0.0.1:<BACKEND_PORT>/api/recorder/events).

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { env as readEnv, envBool } from '../../shared/node/env.ts';
import { detectLocalIpv4 } from '../../shared/node/net.ts';

function resolveRepoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(dir, 'index.html')) && existsSync(resolve(dir, 'package.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

const repoRoot = resolveRepoRoot();

function loadEnvFileIfExists(filePath: string): void {
  if (!existsSync(filePath)) return;
  try {
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (process.env[key] !== undefined && process.env[key] !== '') continue;
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      } else {
        val = val.replace(/\s+#.*$/, '').trim();
      }
      if (val !== '') process.env[key] = val;
    }
  } catch {
    // Bỏ qua lỗi đọc tệp .env cục bộ
  }
}

loadEnvFileIfExists(resolve(repoRoot, 'recorder/.env'));
loadEnvFileIfExists(resolve(repoRoot, '.env'));

function resolveRecorderDataDir(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === './data' || trimmed === 'data' || trimmed === './server/data' || trimmed === 'server/data') {
    return resolve(repoRoot, 'recorder/data');
  }
  return resolve(repoRoot, trimmed);
}

function resolveRecorderAssetPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || existsSync(trimmed)) return trimmed;
  const underRecorder = resolve(repoRoot, 'recorder', trimmed);
  if (existsSync(underRecorder)) return underRecorder;
  return trimmed;
}

const env = (name: string, fallback?: string): string => readEnv(name, fallback, '.env.example');

const allowedSipSources = env('ALLOWED_SIP_SOURCES', '').split(',').map((s) => s.trim()).filter(Boolean);
const rawPublicIp = env('RECORDER_PUBLIC_IP', 'auto').trim();
const resolvedPublicIp =
  !rawPublicIp || rawPublicIp.toLowerCase() === 'auto'
    ? detectLocalIpv4(allowedSipSources)
    : rawPublicIp;

const backendPort = Number(env('BACKEND_PORT', '4000'));
const rawEventsUrl = env('BACKEND_EVENTS_URL', 'auto').trim();
const resolvedEventsUrl =
  rawEventsUrl.toLowerCase() === 'auto'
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

/** Tìm whisper-cli (whisper.cpp), model ggml và Silero VAD khi chưa khai báo: tools/whisper cạnh recorder, C:\\whisper, PATH. */
function resolveWhisper(rawBin: string, rawModel: string, rawVad: string) {
  const exe = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
  const roots = [join(process.cwd(), 'tools', 'whisper'), ...(process.platform === 'win32' ? [join('C:', 'whisper')] : ['/opt/whisper.cpp', '/usr/local/whisper.cpp'])];
  let bin = rawBin;
  if (!bin) {
    bin = exe;
    for (const r of roots) {
      for (const c of [join(r, exe), join(r, 'Release', exe), join(r, 'build', 'bin', exe), join(r, 'build', 'bin', 'Release', exe)]) {
        if (existsSync(c)) { bin = c; break; }
      }
      if (bin !== exe) break;
    }
  }
  let model = rawModel;
  if (!model) {
    // Ưu tiên PhoWhisper chuyên tiếng Việt nếu có, sau đó tới các bản Whisper lớn
    const prefer = [
      'ggml-PhoWhisper-large.bin',
      'ggml-PhoWhisper-large-q5_0.bin',
      'ggml-PhoWhisper-medium.bin',
      'ggml-PhoWhisper-medium-q5_0.bin',
      'ggml-large-v3-turbo.bin',
      'ggml-large-v3-turbo-q8_0.bin',
      'ggml-large-v3-turbo-q5_0.bin',
      'ggml-large-v3.bin',
      'ggml-large-v3-q5_0.bin',
      'ggml-medium.bin',
      'ggml-medium-q5_0.bin',
      'ggml-small.bin',
    ];
    outer: for (const r of roots) {
      for (const dir of [join(r, 'models'), r]) {
        for (const f of prefer) if (existsSync(join(dir, f))) { model = join(dir, f); break outer; }
      }
    }
  }
  let vadModel = rawVad;
  if (!vadModel) {
    const preferVad = ['ggml-silero-v5.1.2.bin', 'ggml-silero-v6.2.0.bin', 'silero-vad.bin'];
    outerVad: for (const r of roots) {
      for (const dir of [join(r, 'models'), r]) {
        for (const f of preferVad) if (existsSync(join(dir, f))) { vadModel = join(dir, f); break outerVad; }
      }
    }
  }
  return { bin, model, vadModel };
}
const whisper = resolveWhisper(
  resolveRecorderAssetPath(env('WHISPER_CPP_PATH', '')),
  resolveRecorderAssetPath(env('WHISPER_MODEL', '')),
  resolveRecorderAssetPath(env('WHISPER_VAD_MODEL', '')),
);
const rawEngine = env('TRANSCRIBE_ENGINE', 'auto').trim().toLowerCase();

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
  dataDir: resolveRecorderDataDir(env('RECORDER_DATA_DIR', '') || env('DATA_DIR', '')),
  ffmpeg: resolvedFfmpeg,
  ffprobe: resolvedFfprobe,
  defaultMaxMinutes: Number(env('DEFAULT_MAX_MINUTES', '480')),
  minFreePercent: Number(env('MIN_FREE_PERCENT', '10')),
  allowedSipSources,
  logSip: envBool('LOG_SIP', false),

  /** false (mặc định) = chỉ cho phép AI chạy nội bộ (localhost / IP LAN), chặn gửi âm thanh, transcript ra dịch vụ ngoài. */
  allowExternalAi: envBool('ALLOW_EXTERNAL_AI', false),

  /** Chuyển giọng nói thành văn bản sau khi chốt bản ghi. */
  transcribe: {
    /** none | whisper-cpp (chạy trên máy này) | openai (API tương thích OpenAI: OpenAI, Groq, speaches/faster-whisper-server…) */
    /** auto = dùng whisper.cpp nếu tìm thấy model trên máy này. */
    engine: (rawEngine === 'auto' ? (whisper.model ? 'whisper-cpp' : 'none') : rawEngine) as 'none' | 'whisper-cpp' | 'openai',
    /** Tự chạy khi bản ghi vừa chốt xong. */
    auto: envBool('TRANSCRIBE_AUTO', true),
    language: env('TRANSCRIBE_LANGUAGE', 'vi').trim(),
    /** Gợi ý ngữ cảnh / từ chuyên môn cho Whisper (tùy chọn). */
    /** Câu mồi giúp Whisper viết tiếng Việt có dấu câu, đúng thuật ngữ (tên riêng, từ chuyên môn của đơn vị). */
    prompt: env('TRANSCRIBE_PROMPT', 'Biên bản cuộc họp bằng tiếng Việt, có dấu câu đầy đủ.'),
    whisperPath: whisper.bin,
    whisperModel: whisper.model,
    /** Model VAD Silero (ggml-silero-v5.1.2.bin) — tự tìm trong tools/whisper/models nếu để trống. */
    whisperVadModel: whisper.vadModel,
    whisperThreads: Number(env('WHISPER_THREADS', String(Math.max(1, availableParallelism() - 1)))),
    /** Tham số thêm cho whisper-cli, cách nhau bằng khoảng trắng (vd: "-bs 5 -fa"). */
    whisperExtraArgs: env('WHISPER_EXTRA_ARGS', '').split(/\s+/).filter(Boolean),
    apiUrl: env('TRANSCRIBE_API_URL', 'https://api.openai.com/v1').replace(/\/+$/, ''),
    apiKey: env('TRANSCRIBE_API_KEY', ''),
    apiModel: env('TRANSCRIBE_MODEL', 'whisper-1'),
    /** Cắt âm thanh thành từng khúc (phút) khi gửi API — giới hạn dung lượng mỗi lần gửi. */
    chunkMinutes: Number(env('TRANSCRIBE_CHUNK_MINUTES', '10')),
  },

  /** Transcript trực tiếp trong lúc họp: cắt tiếng theo khoảng lặng, gửi từng câu cho whisper-server (model nạp sẵn). */
  live: {
    /** auto = bật khi có whisper-server cạnh whisper-cli (hoặc khai báo WHISPER_SERVER_URL) và có model. */
    mode: env('LIVE_TRANSCRIBE', 'auto').trim().toLowerCase() as 'auto' | 'true' | 'false',
    /** Dùng whisper-server có sẵn (vd http://127.0.0.1:8178). Trống = recorder tự chạy whisper-server. */
    serverUrl: env('WHISPER_SERVER_URL', '').trim().replace(/\/+$/, ''),
    serverPath: env('WHISPER_SERVER_PATH', '') ||
      join(dirname(whisper.bin), process.platform === 'win32' ? 'whisper-server.exe' : 'whisper-server'),
    serverPort: Number(env('WHISPER_SERVER_PORT', '8178')),
    /** Model riêng cho trực tiếp (vd bản nhỏ hơn khi chỉ có CPU). Trống = dùng WHISPER_MODEL. */
    model: resolveRecorderAssetPath(env('WHISPER_LIVE_MODEL', '')) || whisper.model,
    threads: Number(env('WHISPER_LIVE_THREADS', String(Math.max(1, Math.min(8, availableParallelism() - 1))))),
    /** Câu dài nhất (giây) trước khi buộc cắt. */
    maxChunkSec: Number(env('LIVE_MAX_CHUNK_SEC', '12')),
    /** Khoảng lặng (ms) coi là hết câu. */
    silenceMs: Number(env('LIVE_SILENCE_MS', '700')),
    /** Tối đa số câu chờ xử lý; vượt thì bỏ câu cũ nhất để chữ không trễ mãi. */
    maxBacklog: Number(env('LIVE_MAX_BACKLOG', '6')),
    /** Tắt whisper-server tự chạy sau bao nhiêu phút không còn cuộc họp nào (giải phóng RAM/VRAM). */
    idleStopMinutes: Number(env('LIVE_IDLE_STOP_MINUTES', '10')),
  },

  /** Tóm tắt nội dung cuộc họp từ transcript. */
  summary: {
    /** none | anthropic (Claude API) | openai (API tương thích OpenAI: OpenAI, Ollama http://localhost:11434/v1, LM Studio…) */
    provider: env('SUMMARY_PROVIDER', 'none').trim().toLowerCase().replace(/^ollama$/, 'openai') as 'none' | 'anthropic' | 'openai',
    apiUrl: env('SUMMARY_API_URL', ''),
    apiKey: env('SUMMARY_API_KEY', ''),
    model: env('SUMMARY_MODEL', ''),
    /** Transcript dài hơn số ký tự này thì tóm tắt từng phần rồi gộp. */
    maxChars: Number(env('SUMMARY_MAX_CHARS', '24000')),
  },
};
