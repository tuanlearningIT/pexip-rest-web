// Composition Root của Recorder (giữ nguyên entrypoint dist/recorder/src/main.js):
// Kiểm tra ffmpeg/ffprobe, nối SessionManager ↔ SipUa qua Ports, mở HTTP API và xử lý graceful shutdown.

import { execFileSync } from 'node:child_process';
import { SessionManager } from './application/sessionManager.ts';
import { TranscriptService } from './application/transcriptService.ts';
import { LiveTranscriptService } from './application/liveTranscriptService.ts';
import { config } from './config.ts';
import { startApi } from './http/apiServer.ts';
import { createWebhookEmitter } from './infra/webhookClient.ts';
import { SipUa } from './sip/ua.ts';
import { shutdownTranscribeProcesses } from './transcript/engines.ts';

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
const live = new LiveTranscriptService(emit);
store.attachLiveTranscript((id, seg) => live.sinkFor(id, seg), (id) => live.end(id));
const transcripts = new TranscriptService(store, emit, () => live.releaseIfIdle());
store.attachPostProcessing((info) => transcripts.onFinalized(info), (id) => transcripts.forget(id));
transcripts.recover();
{
  const t = transcripts.status();
  const l = live.status();
  console.log(`[recorder] Transcript trực tiếp: ${l.enabled ? l.engine : `tắt (${l.reason})`}`);
  console.log(`[recorder] Transcript: ${t.engine ?? 'tắt (TRANSCRIBE_ENGINE=none)'}${t.engine ? ` · tự động: ${t.auto ? 'bật' : 'tắt'} · ngôn ngữ: ${t.language}` : ''} | Tóm tắt: ${t.summarizer ?? 'tắt'}`);
}

await ua.listen();
const server = startApi(store, transcripts, live);
console.log(
  `[recorder] Sẵn sàng — Public IP: ${config.publicIp}:${config.sipPort} | API Token: đã cấu hình (${config.apiToken.length} ký tự)`,
);

process.on('unhandledRejection', (reason) => {
  console.error('[recorder] Unhandled promise rejection:', reason);
});

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Đang dừng recorder — chốt các phiên đang ghi…');
  await Promise.all(store.activeSessions().map((s) => store.stop(s.id, 'recorder dừng').catch(() => {})));
  shutdownTranscribeProcesses();
  live.shutdown();
  ua.close();
  server.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
if (process.platform === 'win32') process.on('SIGBREAK', shutdown);
