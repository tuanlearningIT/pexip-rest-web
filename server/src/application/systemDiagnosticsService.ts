// Dịch vụ chẩn đoán cấu hình môi trường & kiểm tra kết nối tiền kiểm (chỉ đọc, ẩn hoàn toàn bí mật).

import type {
  SystemConfigAdvisory,
  SystemConfigSummary,
  SystemPreflightCheckItem,
  SystemPreflightResult,
} from '../../../shared/cluster.ts';
import { config, type Config } from '../config.ts';
import { recorder } from '../infra/gateways/recorderClient.ts';
import { rawRequest } from '../infra/pexip/https.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';

export interface SystemDiagnosticsEnvView {
  backendPort?: string;
  allowExternalAi?: string;
  transcribeEngine?: string;
  transcribeLanguage?: string;
  liveTranscribe?: string;
  summaryProvider?: string;
  summaryModel?: string;
}

function readRuntimeEnvView(): SystemDiagnosticsEnvView {
  return {
    backendPort: process.env.BACKEND_PORT,
    allowExternalAi: process.env.ALLOW_EXTERNAL_AI,
    transcribeEngine: process.env.TRANSCRIBE_ENGINE,
    transcribeLanguage: process.env.TRANSCRIBE_LANGUAGE,
    liveTranscribe: process.env.LIVE_TRANSCRIBE,
    summaryProvider: process.env.SUMMARY_PROVIDER,
    summaryModel: process.env.SUMMARY_MODEL,
  };
}

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (!raw || !raw.trim()) return fallback;
  return /^(1|true|yes|on)$/i.test(raw.trim());
}

const COMMON_WEAK_PASSWORDS = new Set([
  'admin',
  'admin123',
  '123456',
  '12345678',
  'password',
  'pexip',
  'root',
  'qwerty',
]);

/**
 * Dựng bản tóm tắt cấu hình đã lọc sạch toàn bộ mật khẩu, token và khóa riêng.
 * Tuyệt đối không đưa giá trị secret vào đối tượng trả về.
 */
export function buildSystemConfigSummary(
  cfg: Config = config,
  envView: SystemDiagnosticsEnvView = readRuntimeEnvView(),
): SystemConfigSummary {
  const rawBackendPort = (envView.backendPort ?? '').trim();
  const parsedBackendPort =
    rawBackendPort && rawBackendPort.toLowerCase() !== 'auto'
      ? Number(rawBackendPort)
      : null;
  const portsAligned =
    parsedBackendPort === null ||
    !Number.isFinite(parsedBackendPort) ||
    parsedBackendPort === cfg.port;

  const credentialsConfigured =
    cfg.pexip.authMode === 'oauth2'
      ? Boolean(cfg.pexip.oauthClientId && cfg.pexip.oauthPrivateKey)
      : Boolean(cfg.pexip.username && cfg.pexip.password);

  const eventSinkAuthConfigured = Boolean(
    cfg.pexip.eventSinkUsername && cfg.pexip.eventSinkPassword,
  );
  const recorderTokenConfigured = cfg.recorder.token.length > 0;
  const recorderEnabled = Boolean(cfg.recorder.url && recorderTokenConfigured);
  const wowzaEnabled = Boolean(cfg.wowza.restUrl && cfg.wowza.rtmpBase);
  const allowExternalAi = parseBoolEnv(envView.allowExternalAi, false);

  const advisories: SystemConfigAdvisory[] = [];

  if (!cfg.pexip.host) {
    advisories.push({
      id: 'missing-pexip-host',
      level: 'error',
      title: 'Chưa cấu hình Pexip Management Node (PEXIP_HOST)',
      detail: 'Đặt PEXIP_HOST trong tệp .env cục bộ hoặc biến môi trường máy chủ để đồng bộ cụm phòng họp.',
    });
  } else if (!credentialsConfigured) {
    advisories.push({
      id: 'missing-pexip-credentials',
      level: 'error',
      title: 'Thiếu thông tin xác thực Management Node',
      detail:
        cfg.pexip.authMode === 'oauth2'
          ? 'Bổ sung PEXIP_OAUTH2_CLIENT_ID và PEXIP_OAUTH2_PRIVATE_KEY cho chế độ OAuth2.'
          : 'Bổ sung PEXIP_USERNAME và PEXIP_PASSWORD trong môi trường máy chủ.',
    });
  }

  if (!portsAligned && parsedBackendPort !== null) {
    advisories.push({
      id: 'port-mismatch',
      level: 'warning',
      title: `Cổng Backend (${cfg.port}) khác với BACKEND_PORT (${parsedBackendPort})`,
      detail:
        'Nếu Backend và Recorder chạy chung một máy, hãy đặt BACKEND_PORT=auto (hoặc trùng PORT) để webhook ghi hình không bị lệch cổng.',
    });
  }

  if (cfg.pexip.host && !cfg.pexip.verifyTls) {
    advisories.push({
      id: 'tls-verify-disabled',
      level: 'warning',
      title: 'Đang tắt xác thực chứng chỉ TLS (PEXIP_VERIFY_TLS=false)',
      detail: 'Phù hợp cho mạng lab nội bộ; khi triển khai production nên bật true và khai báo PEXIP_CA_FILE.',
    });
  }

  if (cfg.auth.disabled) {
    advisories.push({
      id: 'auth-disabled',
      level: 'warning',
      title: 'Đang tắt xác thực đăng nhập (AUTH_DISABLED=true)',
      detail: 'Chỉ dùng khi thử nghiệm cục bộ. Nên đặt AUTH_DISABLED=false để bật phân quyền 4 vai trò RBAC.',
    });
  } else {
    const initialPw = (cfg.auth.adminInitialPassword ?? '').trim();
    if (initialPw && (initialPw.length < 8 || COMMON_WEAK_PASSWORDS.has(initialPw.toLowerCase()))) {
      advisories.push({
        id: 'weak-admin-password',
        level: 'warning',
        title: 'Mật khẩu khởi tạo quản trị đang yếu (ADMIN_INITIAL_PASSWORD)',
        detail:
          'Nên đặt mật khẩu tối thiểu 8 ký tự có chữ hoa, chữ thường, số và ký tự đặc biệt trước khi triển khai thực tế, đồng thời đổi ngay sau lần đăng nhập đầu tiên.',
      });
    }
  }

  if (!cfg.auth.cookieSecure) {
    advisories.push({
      id: 'cookie-http-mode',
      level: 'info',
      title: 'Cookie phiên đang chạy ở chế độ HTTP nội bộ (COOKIE_SECURE=false)',
      detail: 'Khi đưa lên HTTPS hoặc qua reverse proxy, bật COOKIE_SECURE=true và TRUST_PROXY=true.',
    });
  }

  if (cfg.pexip.host && !eventSinkAuthConfigured) {
    advisories.push({
      id: 'event-sink-ip-only',
      level: 'info',
      title: 'Event Sink đang xác thực theo danh sách IP nút Pexip',
      detail: 'Có thể đặt thêm EVENT_SINK_USERNAME và EVENT_SINK_PASSWORD để tăng lớp bảo vệ Basic Auth.',
    });
  }

  if (cfg.recorder.url && !recorderTokenConfigured) {
    advisories.push({
      id: 'recorder-missing-token',
      level: 'warning',
      title: 'Đã cấu hình RECORDER_URL nhưng chưa có RECORDER_API_TOKEN',
      detail: 'Sinh chuỗi hex 64 ký tự cho RECORDER_API_TOKEN và cấu hình đồng nhất cho cả Backend và Recorder.',
    });
  }

  if (allowExternalAi) {
    advisories.push({
      id: 'external-ai-enabled',
      level: 'warning',
      title: 'Đang cho phép kết nối dịch vụ AI bên ngoài (ALLOW_EXTERNAL_AI=true)',
      detail: 'Nếu yêu cầu âm thanh và biên bản chỉ xử lý nội bộ, đặt ALLOW_EXTERNAL_AI=false.',
    });
  }

  return {
    generatedAt: Date.now(),
    network: {
      host: cfg.host,
      port: cfg.port,
      backendPortEnv: rawBackendPort || null,
      portsAligned,
      trustProxy: cfg.security.trustProxy,
      allowedOriginsCount: cfg.security.allowedOrigins.length,
    },
    pexip: {
      host: cfg.pexip.host,
      scheme: cfg.pexip.scheme,
      name: cfg.pexip.name,
      authMode: cfg.pexip.authMode,
      username: cfg.pexip.authMode === 'basic' ? cfg.pexip.username : cfg.pexip.oauthClientId,
      credentialsConfigured,
      verifyTls: cfg.pexip.verifyTls,
      caFileConfigured: Boolean(cfg.pexip.caFile),
      nodeTlsMax: cfg.pexip.nodeTlsMax,
      nodeHttpClient: cfg.pexip.nodeHttpClient,
      pollMs: cfg.pexip.pollMs,
      fallbackNodes: [...cfg.pexip.fallbackNodes],
      eventSinkAutoSync: cfg.pexip.eventSinkAutoSync,
      eventSinkAuthConfigured,
    },
    recorder: {
      enabled: recorderEnabled,
      url: cfg.recorder.url,
      port: cfg.recorder.port,
      tokenConfigured: recorderTokenConfigured,
      tokenLength: cfg.recorder.token.length,
      maxRedials: cfg.recorder.maxRedials,
      maxMinutes: cfg.recorder.maxMinutes,
      wowzaEnabled,
    },
    securityAndAi: {
      authDisabled: cfg.auth.disabled,
      cookieSecure: cfg.auth.cookieSecure,
      sessionIdleHours: cfg.auth.sessionIdleHours,
      allowExternalAi,
      transcribeEngine: (envView.transcribeEngine ?? 'auto').trim() || 'auto',
      transcribeLanguage: (envView.transcribeLanguage ?? 'vi').trim() || 'vi',
      liveTranscribe: (envView.liveTranscribe ?? 'auto').trim() || 'auto',
      summaryProvider: (envView.summaryProvider ?? 'none').trim() || 'none',
      summaryModel: (envView.summaryModel ?? '').trim(),
    },
    advisories,
  };
}

/**
 * Kiểm tra kết nối trực tiếp từ phía máy chủ tới Pexip Management Node và Recorder đã cấu hình.
 * Không nhận URL tùy ý từ client để đảm bảo chỉ gọi đích hạ tầng đã định nghĩa trong config.
 */
export async function runSystemPreflightCheck(): Promise<SystemPreflightResult> {
  const items: SystemPreflightCheckItem[] = [];

  // 1. Pexip Management Node TCP/HTTPS reachability
  if (!config.pexip.host) {
    items.push({
      id: 'pexip-reach',
      label: 'Kết nối Pexip Management Node',
      status: 'skipped',
      detail: 'Chưa cấu hình PEXIP_HOST.',
    });
  } else {
    const t0 = Date.now();
    try {
      const r = await rawRequest(`${config.pexip.scheme}://${config.pexip.host}/admin/login/`, {
        timeoutMs: 6000,
      });
      items.push({
        id: 'pexip-reach',
        label: 'Kết nối Pexip Management Node',
        status: 'ok',
        detail: `${config.pexip.scheme}://${config.pexip.host} phản hồi HTTP ${r.status}`,
        latencyMs: Date.now() - t0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      items.push({
        id: 'pexip-reach',
        label: 'Kết nối Pexip Management Node',
        status: 'error',
        detail: `Không thể kết nối tới ${config.pexip.host}: ${msg}`,
        latencyMs: Date.now() - t0,
      });
    }
  }

  // 2. Pexip Admin API authentication check
  if (!mgmt.configured()) {
    items.push({
      id: 'pexip-auth',
      label: 'Xác thực Pexip Admin API',
      status: 'skipped',
      detail: 'Chưa cấu hình đủ thông tin xác thực Management Node.',
    });
  } else {
    const t0 = Date.now();
    try {
      const confs = await mgmt.list<{ name: string }>('/api/admin/status/v1/conference/');
      items.push({
        id: 'pexip-auth',
        label: 'Xác thực Pexip Admin API',
        status: 'ok',
        detail: `Xác thực thành công (${confs.length} cuộc họp đang diễn ra)`,
        latencyMs: Date.now() - t0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      items.push({
        id: 'pexip-auth',
        label: 'Xác thực Pexip Admin API',
        status: 'error',
        detail: msg,
        latencyMs: Date.now() - t0,
      });
    }
  }

  // 3. Dual-Stream Recorder HTTP API health check
  if (!recorder.enabled()) {
    items.push({
      id: 'recorder-health',
      label: 'Máy chủ Ghi hình Dual-Stream (Recorder)',
      status: 'skipped',
      detail: 'Chưa cấu hình đủ RECORDER_URL và RECORDER_API_TOKEN.',
    });
  } else {
    const t0 = Date.now();
    try {
      const h = await recorder.health();
      items.push({
        id: 'recorder-health',
        label: 'Máy chủ Ghi hình Dual-Stream (Recorder)',
        status: h.freePercent < 15 ? 'warning' : 'ok',
        detail: `Sẵn sàng (${config.recorder.url}) · Trống ${h.freePercent}% đĩa · ${h.activeSessions.length} phiên đang ghi`,
        latencyMs: Date.now() - t0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      items.push({
        id: 'recorder-health',
        label: 'Máy chủ Ghi hình Dual-Stream (Recorder)',
        status: 'error',
        detail: `Không kết nối được ${config.recorder.url}: ${msg}`,
        latencyMs: Date.now() - t0,
      });
    }
  }

  return {
    checkedAt: Date.now(),
    items,
  };
}
