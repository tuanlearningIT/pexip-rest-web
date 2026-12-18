// Composition Root duy nhất của Backend hợp nhất (giữ nguyên entrypoint dist/server/src/server.js).
// Khởi tạo hạ tầng, dịch vụ nghiệp vụ, bộ định tuyến HTTP, Pexip Proxy, WebSocket /ws và vòng đời shutdown.

import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { clientIp, sendJson } from '../../shared/node/http.ts';
import { flushAudit } from './application/auditService.ts';
import { Auth } from './application/auth/authService.ts';
import { sessionToken } from './application/auth/cookie.ts';
import { OpsState } from './application/opsState.ts';
import { MeetingScheduler } from './application/scheduler.ts';
import { config, repoRoot } from './config.ts';
import { handleHttpError } from './http/errorHandler.ts';
import { assertSafeOrigin } from './http/originPolicy.ts';
import { handlePexipProxy } from './http/pexipProxy.ts';
import { ApiRouter } from './http/router.ts';
import { registerAdminRoutes } from './http/routes/adminRoutes.ts';
import { registerAuthRoutes } from './http/routes/authRoutes.ts';
import { registerClusterRoutes } from './http/routes/clusterRoutes.ts';
import { registerConferenceRoutes } from './http/routes/conferenceRoutes.ts';
import { registerDirectoryRoutes } from './http/routes/directoryRoutes.ts';
import { handleRecordingFileStream, registerRecordingRoutes } from './http/routes/recordingRoutes.ts';
import { registerScheduleRoutes } from './http/routes/scheduleRoutes.ts';
import { tryHandleSystemEndpoint } from './http/routes/webhookRoutes.ts';
import { applySecurityHeaders } from './http/securityHeaders.ts';
import { serveBrandingLogo, serveStatic } from './http/staticSpa.ts';
import { DiskBrandingLogoStore } from './infra/storage/brandingStorage.ts';
import { JsonFileRepository } from './infra/storage/jsonRepository.ts';
import { createWsHub } from './ws/wsHub.ts';

const repo = new JsonFileRepository();
const logoStore = new DiskBrandingLogoStore();
const state = new OpsState(repo, logoStore);
const scheduler = new MeetingScheduler(repo, state);
const auth = new Auth();
await auth.init();

const router = new ApiRouter();
registerAuthRoutes(router, auth, state);
registerClusterRoutes(router, state);
registerAdminRoutes(router, auth, state);
registerRecordingRoutes(router);
registerConferenceRoutes(router, state);
registerDirectoryRoutes(router, state);
registerScheduleRoutes(router, scheduler);

const isCompiledJs = fileURLToPath(import.meta.url).endsWith('.js');
const isProd =
  process.env.NODE_ENV === 'production' ||
  (isCompiledJs && process.env.NODE_ENV !== 'development');
let viteDevServer: {
  middlewares: (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;
  close: () => Promise<void>;
} | null = null;

if (!isProd) {
  process.env.PEXIP_UNIFIED_BACKEND = '1';
  const { createServer: createViteServer } = await import('vite');
  viteDevServer = await createViteServer({
    root: repoRoot,
    server: {
      middlewareMode: true,
      hmr: false,
    },
    appType: 'spa',
  });
}

const server = http.createServer(async (req, res) => {
  applySecurityHeaders(res, isProd);
  let path = '/';
  try {
    const url = new URL(req.url ?? '/', 'http://local');
    path = url.pathname;
    if (await tryHandleSystemEndpoint(req, res, path, state)) return;

    // Phục vụ logo & hình nền Branding công khai (hiển thị cả trên trang Login)
    const logoMatch = path.match(/^\/api\/branding\/logo\/((?:logo|background)\.(?:png|jpg|webp|svg))$/);
    if (logoMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      serveBrandingLogo(logoMatch[1], state, res, req.method === 'HEAD', req.headers['accept-encoding']);
      return;
    }

    const token = sessionToken(req.headers.cookie);
    const user = auth.resolve(token);

    // Unified Pexip Proxy (REST + Streaming SSE) và Monitor Proxy tương thích ngược
    const pexProxy = path.match(/^\/api\/(?:pexip-proxy|monitor\/proxy)\/([^/]+)(\/.*)$/);
    if (pexProxy) {
      assertSafeOrigin(req, {
        allowedOrigins: config.security.allowedOrigins,
        trustProxy: config.security.trustProxy,
      });
      const authed = auth.require(user, 'console');
      let targetNode: string;
      try {
        targetNode = decodeURIComponent(pexProxy[1]);
      } catch {
        sendJson(res, 400, { message: 'Tên node không hợp lệ' });
        return;
      }
      await handlePexipProxy(
        req,
        res,
        state,
        authed,
        targetNode,
        pexProxy[2] + url.search,
        clientIp(req, config.security.trustProxy),
      );
      return;
    }

    // Stream file bản ghi hình (HTTP Range)
    const recFile = path.match(/^\/api\/recordings\/([\w-]+)\/files\/([\w.-]+)$/);
    if (recFile && (req.method === 'GET' || req.method === 'HEAD')) {
      await handleRecordingFileStream(req, res, auth, user, recFile[1], recFile[2], url.searchParams.get('download') === '1');
      return;
    }

    if (path.startsWith('/api/')) {
      await router.dispatch(req, res, url, auth, state, user, token);
      return;
    }

    if (path === '/pexip-proxy' || path.startsWith('/pexip-proxy/')) {
      sendJson(res, 404, { message: 'Not found' });
      return;
    }

    if (viteDevServer) {
      viteDevServer.middlewares(req, res, () => {
        if (!res.writableEnded) {
          sendJson(res, 404, { message: 'Not found' });
        }
      });
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(path, res, req.method === 'HEAD', req.headers['accept-encoding']);
      return;
    }
    sendJson(res, 405, { message: 'Method not allowed' });
  } catch (e) {
    handleHttpError(req, res, path, e);
  }
});

const wsHub = createWsHub(server, auth, state);

server.headersTimeout = 30_000;
server.keepAliveTimeout = 65_000;
server.requestTimeout = 0;

const rawDevPort = Number(process.env.DEV_PORT);
const listenPort = !isProd
  ? Number.isFinite(rawDevPort) && rawDevPort > 0
    ? rawDevPort
    : 3000
  : config.port;

server.listen(listenPort, config.host, () => {
  const pexipMode = config.pexip.host || (config.pexip.simulator ? 'SIMULATOR (258 devices / 195 live)' : 'chưa đặt');
  console.log(
    `Pexip Ops Unified Backend: http://${config.host}:${listenPort}  (Pexip: ${pexipMode}, Recorder: ${config.recorder.url || 'tắt'}, auth: ${config.auth.disabled ? 'DISABLED' : 'RBAC'})`,
  );
  state.start(wsHub.broadcast);
  scheduler.start();
});

process.on('unhandledRejection', (reason) => {
  console.error('[backend] Unhandled promise rejection:', reason);
});

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Đang dừng backend…');
  scheduler.stop();
  await state.stop();
  await Promise.allSettled([auth.flush(), repo.waitForPendingWrites(), flushAudit()]);
  wsHub.close();
  if (viteDevServer) {
    await viteDevServer.close().catch(() => {});
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
