// Cấu hình backend đọc từ biến môi trường (node --env-file=.env).
// Hỗ trợ RECORDER_URL=auto (127.0.0.1) hoặc RECORDER_URL=auto-lan (tự nhận diện IP LAN của máy hiện tại).

import { existsSync, readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, resolve } from 'node:path';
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

/** Nạp tệp .env nếu tồn tại mà KHÔNG ghi đè các biến môi trường đã đặt sẵn (như PORT). */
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
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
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

loadEnvFileIfExists(resolve(repoRoot, 'server/.env'));
loadEnvFileIfExists(resolve(repoRoot, '.env'));

const env = (name: string, fallback?: string): string => readEnv(name, fallback, '.env.example');

export { detectLocalIpv4, repoRoot };

const pexipHost = env('PEXIP_HOST', '').split(/\s+#/)[0].trim();
const recorderPort = Number(env('RECORDER_PORT', '8090').split(/\s+#/)[0].trim());
const rawRecorderUrl = env('RECORDER_URL', '').split(/\s+#/)[0].trim();

function splitCsv(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const mergedFallbackNodes = Array.from(
  new Set([
    ...splitCsv(env('PEXIP_FALLBACK_NODES', '')),
    ...splitCsv(env('VITE_PEXIP_NODE_IP', '')),
    ...splitCsv(env('VITE_PEXIP_FALLBACK_NODES', '')),
  ]),
);

function resolveRecorderUrl(raw: string): string {
  if (!raw) return '';
  const lower = raw.toLowerCase();
  if (lower === 'auto' || lower === 'localhost' || lower === 'local') {
    return `http://127.0.0.1:${recorderPort}`;
  }
  if (lower === 'auto-lan' || lower === 'lan') {
    return `http://${detectLocalIpv4(pexipHost)}:${recorderPort}`;
  }
  // Hỗ trợ dạng template: http://{LAN_IP}:8090 hoặc http://auto:8090
  if (raw.includes('{LAN_IP}')) {
    return raw.replaceAll('{LAN_IP}', detectLocalIpv4(pexipHost));
  }
  if (/^https?:\/\/auto(?::(\d+))?/i.test(raw)) {
    return raw.replace(/^(https?:\/\/)auto/i, `$1${detectLocalIpv4(pexipHost)}`);
  }
  return raw;
}

const adminInitialPassword = env('ADMIN_INITIAL_PASSWORD', '');
const defaultAuthDisabled =
  !adminInitialPassword &&
  process.env.NODE_ENV !== 'production';
const authDisabled =
  process.env.AUTH_DISABLED !== undefined && process.env.AUTH_DISABLED.trim() !== ''
    ? envBool('AUTH_DISABLED', false)
    : defaultAuthDisabled;

function resolveServerDataDir(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === './data' || trimmed === 'data' || trimmed === './server/data' || trimmed === 'server/data') {
    return resolve(repoRoot, 'server/data');
  }
  return resolve(repoRoot, trimmed);
}

function resolveWebDir(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === './dist' || trimmed === 'dist' || trimmed === '../dist') {
    return resolve(repoRoot, 'dist');
  }
  return resolve(repoRoot, trimmed);
}

export const config = {
  host: env('HOST', '0.0.0.0'),
  port: Number(env('PORT', '3000')),
  dataDir: resolveServerDataDir(env('DATA_DIR', '')),
  webDir: resolveWebDir(env('WEB_DIR', '')),

  security: {
    trustProxy: envBool('TRUST_PROXY', false),
    allowedOrigins: splitCsv(env('ALLOWED_ORIGINS', '')),
  },

  pexip: {
    host: pexipHost,
    scheme: env('PEXIP_SCHEME', 'https') as 'https' | 'http',
    name: env('PEXIP_NAME', 'Pexip Infinity'),
    verifyTls: envBool('PEXIP_VERIFY_TLS', true),
    caFile: env('PEXIP_CA_FILE', ''),
    nodeTlsMax: env('PEXIP_NODE_TLS_MAX', 'TLSv1.2') as 'TLSv1.2' | 'TLSv1.3',
    nodeHttpClient: env('PEXIP_NODE_HTTP_CLIENT', 'auto') as 'auto' | 'curl' | 'node',
    curlPath: env('CURL_PATH', process.platform === 'win32' ? 'curl.exe' : 'curl'),
    authMode: env('PEXIP_AUTH_MODE', 'basic') as 'oauth2' | 'basic',
    oauthClientId: env('PEXIP_OAUTH2_CLIENT_ID', ''),
    oauthPrivateKey: env('PEXIP_OAUTH2_PRIVATE_KEY', ''),
    oauthScope: env('PEXIP_OAUTH2_SCOPE', 'is_admin use_api'),
    username: env('PEXIP_USERNAME', ''),
    password: env('PEXIP_PASSWORD', ''),
    pollMs: Number(env('PEXIP_POLL_MS', '3000')),
    dialLocation: env('PEXIP_DIAL_LOCATION', ''),
    systemLocations: splitCsv(env('PEXIP_SYSTEM_LOCATIONS', '')),
    fallbackNodes: mergedFallbackNodes,
    eventSinkAutoSync: envBool('EVENT_SINK_AUTO_SYNC', false),
    eventSinkName: env('EVENT_SINK_NAME', `Ops_Sink_${hostname()}`),
    eventSinkUsername: env('EVENT_SINK_USERNAME', ''),
    eventSinkPassword: env('EVENT_SINK_PASSWORD', ''),
  },

  auth: {
    disabled: authDisabled,
    adminInitialPassword,
    sessionIdleHours: Number(env('SESSION_IDLE_HOURS', '8')),
    cookieSecure: envBool('COOKIE_SECURE', false),
  },

  recorder: {
    url: resolveRecorderUrl(rawRecorderUrl),
    port: recorderPort,
    token: env('RECORDER_API_TOKEN', '').trim(),
    maxRedials: Number(env('RECORDER_MAX_REDIALS', '3')),
    maxMinutes: Number(env('RECORDER_MAX_MINUTES', '480')),
  },

  wowza: {
    restUrl: env('WOWZA_REST_URL', ''),
    username: env('WOWZA_USERNAME', ''),
    password: env('WOWZA_PASSWORD', ''),
    application: env('WOWZA_APPLICATION', 'live'),
    rtmpBase: env('WOWZA_RTMP_BASE', ''),
  },
};

export type Config = typeof config;
