// Composition Root của Recorder (giữ nguyên entrypoint dist/recorder/src/main.js):
// Kiểm tra ffmpeg/ffprobe, nối SessionManager ↔ SipUa qua Ports, mở HTTP API và xử lý graceful shutdown.

import { execFileSync } from 'node:child_process';
import { SessionManager } from './application/sessionManager.ts';
import { config } from './config.ts';
import { startApi } from './http/apiServer.ts';
import { createWebhookEmitter } from './infra/webhookClient.ts';
import { SipUa } from './sip/ua.ts';

for (const [name, bin] of [['ffmpeg', config.ffmpeg], ['ffprobe', config.ffprobe]] as const) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore', timeout: 10_000, windowsHide: true });
  } catch {
    console.error(
      `Không chạy được ${name} ("${bin}"). Cài ffmpeg và đặt ${name === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH'} trong recorder/.env`,
    );
    process.exit(1);
  }
}

const emit = createWebhookEmitter();
const store = new SessionManager(emit);
const ua = new SipUa(store, emit);
store.attachHangupPort(ua);

await ua.listen();
const server = startApi(store);
console.log(
  `[recorder] Sẵn sàng — Public IP: ${config.publicIp}:${config.sipPort} | API Token: đã cấu hình`,
);

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Đang dừng recorder — chốt các phiên đang ghi…');
  const forceExit = setTimeout(() => {
    console.error('[recorder] Hết thời gian chờ chốt phiên (20s) — buộc thoát tiến trình.');
    process.exit(1);
  }, 20_000);
  forceExit.unref();
  await store.stopAll('recorder dừng');
  clearTimeout(forceExit);
  ua.close();
  server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
if (process.platform === 'win32') process.on('SIGBREAK', shutdown);
