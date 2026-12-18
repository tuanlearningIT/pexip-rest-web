// Cấu hình backend đọc từ biến môi trường (node --env-file=.env).
// Hỗ trợ RECORDER_URL=auto (127.0.0.1) hoặc RECORDER_URL=auto-lan (tự nhận diện IP LAN của máy hiện tại).

import { hostname } from 'node:os';
import { resolve } from 'node:path';
import {
  env as readEnv,
  envBool,
  loadEnvFileIfExists,
  resolveRepoRoot,
} from '../../shared/node/env.ts';
import { detectLocalIpv4 } from '../../shared/node/net.ts';

const repoRoot = resolveRepoRoot(import.meta.url);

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

const adminInitialPassword = env('ADMIN_INITIAL_PASSWORD', 'admin');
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

const isAutomatedTestRun =
  process.env.NODE_ENV === 'test' ||
  process.execArgv.some((arg) => arg === '--test' || arg.startsWith('--test-')) ||
  process.argv.includes('--test');
const pexipSimulatorEnabled =
  process.env.PEXIP_SIMULATOR !== undefined && process.env.PEXIP_SIMULATOR.trim() !== ''
    ? envBool('PEXIP_SIMULATOR', false)
    : !pexipHost && !isAutomatedTestRun;

const isManagedCloudProxy = Boolean(process.env.K_SERVICE || process.env.APP_URL);
const trustProxy = isManagedCloudProxy ? true : envBool('TRUST_PROXY', false);
const appUrlOrigin = (() => {
  const raw = env('APP_URL', '').trim();
  if (!raw) return '';
  try {
    return new URL(raw).origin;
  } catch {
    return '';
  }
})();

export const config = {
  host: env('HOST', '0.0.0.0'),
  port: Number(env('PORT', '3000')),
  dataDir: resolveServerDataDir(env('DATA_DIR', '')),
  webDir: resolveWebDir(env('WEB_DIR', '')),

  security: {
    trustProxy,
    allowedOrigins: Array.from(
      new Set([...splitCsv(env('ALLOWED_ORIGINS', '')), ...(appUrlOrigin ? [appUrlOrigin] : [])]),
    ),
    allowPrivateWebhookHosts: envBool('ALLOW_PRIVATE_WEBHOOK_HOSTS', false),
  },

  pexip: {
    host: pexipHost,
    simulator: pexipSimulatorEnabled,
    scheme: env('PEXIP_SCHEME', 'https') as 'https' | 'http',
    name: env('PEXIP_NAME', pexipSimulatorEnabled ? 'Pexip Infinity (mô phỏng)' : 'Pexip Infinity'),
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
