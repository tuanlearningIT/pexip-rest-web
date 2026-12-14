import { useCallback, useEffect, useMemo, useState, type FC } from 'react';
import {
    Activity,
    AlertTriangle,
    Check,
    CheckCircle2,
    Copy,
    Info,
    Loader2,
    Network,
    Radio,
    RefreshCw,
    Server,
    ShieldCheck,
    SlidersHorizontal,
    XCircle,
} from 'lucide-react';
import type {
    SystemConfigAdvisory,
    SystemConfigSummary,
    SystemPreflightCheckItem,
    SystemPreflightResult,
} from '@contracts/cluster';
import { ENV_CONFIG } from '@/config/env';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

type EnvPreset = 'dev-3000' | 'lan-4000';

function buildSafeEnvTemplate(summary: SystemConfigSummary | null, preset: EnvPreset): string {
    const port = preset === 'dev-3000' ? '3000' : '4000';
    const backendPort = preset === 'dev-3000' ? 'auto' : '4000';
    const pexipHost = summary?.pexip.host || ENV_CONFIG.mgmtIp || '10.9.30.11';
    const pexipScheme = summary?.pexip.scheme || 'https';
    const pexipName = summary?.pexip.name || 'Pexip Infinity Cluster';
    const fallbackNodes =
        summary?.pexip.fallbackNodes.length
            ? summary.pexip.fallbackNodes.join(',')
            : ENV_CONFIG.fallbackNodes.join(',');
    const firstNode =
        ENV_CONFIG.nodeIp || summary?.pexip.fallbackNodes[0] || '';
    const pexipUser = summary?.pexip.username || ENV_CONFIG.mgmtUser || 'admin';
    const recorderPort = String(summary?.recorder.port || 8090);
    const summaryProvider = summary?.securityAndAi.summaryProvider || 'ollama';
    const summaryModel = summary?.securityAndAi.summaryModel || 'qwen2.5:7b';

    return [
        '# ==============================================================================',
        `# PEXIP OPS CONSOLE — MẪU .env AN TOÀN (${preset === 'dev-3000' ? 'DEV HỢP NHẤT :3000' : 'LAN PRODUCTION :4000'})`,
        '# Điền các trường mật khẩu / token cục bộ trên máy chủ. KHÔNG commit tệp .env.',
        '# ==============================================================================',
        '',
        '# 1. FRONTEND (Vite — chỉ giữ gợi ý không nhạy cảm)',
        `VITE_PEXIP_NODE_IP=${firstNode}`,
        `VITE_PEXIP_CONFERENCE_ALIAS=${ENV_CONFIG.conferenceAlias || ''}`,
        `VITE_PEXIP_DISPLAY_NAME=${ENV_CONFIG.displayName || 'Meeting_Operator'}`,
        `VITE_PEXIP_FALLBACK_NODES=${fallbackNodes}`,
        `VITE_PEXIP_MGMT_IP=${pexipHost}`,
        `VITE_PEXIP_MGMT_USER=${pexipUser}`,
        '',
        '# 2. BACKEND SERVER',
        `HOST=${summary?.network.host || '0.0.0.0'}`,
        `PORT=${port}`,
        'DATA_DIR=./server/data',
        'WEB_DIR=./dist',
        `TRUST_PROXY=${summary?.network.trustProxy ? 'true' : 'false'}`,
        'ALLOWED_ORIGINS=',
        '',
        '# 3. ĐĂNG NHẬP & PHÂN QUYỀN (RBAC)',
        'AUTH_DISABLED=false',
        'ADMIN_INITIAL_PASSWORD=',
        `SESSION_IDLE_HOURS=${summary?.securityAndAi.sessionIdleHours ?? 8}`,
        `COOKIE_SECURE=${summary?.securityAndAi.cookieSecure ? 'true' : 'false'}`,
        '',
        '# 4. PEXIP INFINITY MANAGEMENT & CONFERENCING NODES',
        `PEXIP_HOST=${pexipHost}`,
        `PEXIP_SCHEME=${pexipScheme}`,
        `PEXIP_NAME=${pexipName}`,
        `PEXIP_VERIFY_TLS=${summary?.pexip.verifyTls ? 'true' : 'false'}`,
        'PEXIP_CA_FILE=',
        `PEXIP_NODE_TLS_MAX=${summary?.pexip.nodeTlsMax || 'TLSv1.2'}`,
        `PEXIP_NODE_HTTP_CLIENT=${summary?.pexip.nodeHttpClient || 'auto'}`,
        `PEXIP_AUTH_MODE=${summary?.pexip.authMode || 'basic'}`,
        `PEXIP_USERNAME=${pexipUser}`,
        'PEXIP_PASSWORD=',
        `PEXIP_POLL_MS=${summary?.pexip.pollMs ?? 4000}`,
        `PEXIP_FALLBACK_NODES=${fallbackNodes}`,
        `EVENT_SINK_AUTO_SYNC=${summary?.pexip.eventSinkAutoSync ? 'true' : 'false'}`,
        'EVENT_SINK_USERNAME=',
        'EVENT_SINK_PASSWORD=',
        '',
        '# 5. GHI HÌNH DUAL-STREAM & RECORDER',
        'RECORDER_URL=auto',
        `RECORDER_PORT=${recorderPort}`,
        'RECORDER_API_TOKEN=',
        `RECORDER_MAX_REDIALS=${summary?.recorder.maxRedials ?? 3}`,
        `RECORDER_MAX_MINUTES=${summary?.recorder.maxMinutes ?? 480}`,
        'RECORDER_PUBLIC_IP=auto',
        'SIP_PORT=5060',
        'RTP_PORT_MIN=40000',
        'RTP_PORT_MAX=40999',
        'HTTP_HOST=0.0.0.0',
        `HTTP_PORT=${recorderPort}`,
        `BACKEND_PORT=${backendPort}`,
        'BACKEND_EVENTS_URL=auto',
        `ALLOWED_SIP_SOURCES=${fallbackNodes}`,
        'FFMPEG_PATH=ffmpeg',
        'FFPROBE_PATH=ffprobe',
        'MIN_FREE_PERCENT=10',
        '',
        '# 6. AI TRANSCRIPT & TÓM TẮT NỘI BỘ',
        'ALLOW_EXTERNAL_AI=false',
        `TRANSCRIBE_ENGINE=${summary?.securityAndAi.transcribeEngine || 'auto'}`,
        'TRANSCRIBE_AUTO=true',
        `TRANSCRIBE_LANGUAGE=${summary?.securityAndAi.transcribeLanguage || 'vi'}`,
        `LIVE_TRANSCRIBE=${summary?.securityAndAi.liveTranscribe || 'auto'}`,
        `SUMMARY_PROVIDER=${summaryProvider}`,
        'SUMMARY_API_URL=',
        'SUMMARY_API_KEY=',
        `SUMMARY_MODEL=${summaryModel}`,
        'SUMMARY_MAX_CHARS=24000',
    ].join('\n');
}

function advisoryBadgeClass(level: SystemConfigAdvisory['level']): string {
    if (level === 'error') return 'ops-badge ops-badge--red';
    if (level === 'warning') return 'ops-badge ops-badge--amber';
    return 'ops-badge ops-badge--sky';
}

function advisoryLevelLabel(level: SystemConfigAdvisory['level']): string {
    if (level === 'error') return 'Lỗi cấu hình';
    if (level === 'warning') return 'Cảnh báo';
    return 'Thông tin';
}

function checkStatusBadge(status: SystemPreflightCheckItem['status']) {
    if (status === 'ok') {
        return (
            <span className="ops-badge ops-badge--emerald inline-flex items-center gap-1">
                <CheckCircle2 size={11} /> Đạt
            </span>
        );
    }
    if (status === 'warning') {
        return (
            <span className="ops-badge ops-badge--amber inline-flex items-center gap-1">
                <AlertTriangle size={11} /> Cảnh báo
            </span>
        );
    }
    if (status === 'error') {
        return (
            <span className="ops-badge ops-badge--red inline-flex items-center gap-1">
                <XCircle size={11} /> Lỗi
            </span>
        );
    }
    return (
        <span className="ops-badge inline-flex items-center gap-1">
            <Info size={11} /> Bỏ qua
        </span>
    );
}

export const SystemConfigView: FC = () => {
    const [summary, setSummary] = useState<SystemConfigSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [preflight, setPreflight] = useState<SystemPreflightResult | null>(null);
    const [checking, setChecking] = useState(false);
    const [checkError, setCheckError] = useState<string | null>(null);
    const [preset, setPreset] = useState<EnvPreset>('dev-3000');
    const [copied, setCopied] = useState(false);

    const loadSummary = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await opsApi.getSystemConfig();
            setSummary(data);
            setPreset(data.network.port === 4000 ? 'lan-4000' : 'dev-3000');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .getSystemConfig()
            .then((data) => {
                if (cancelled) return;
                setSummary(data);
                setError(null);
                setPreset(data.network.port === 4000 ? 'lan-4000' : 'dev-3000');
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const handleRunPreflight = async () => {
        setChecking(true);
        setCheckError(null);
        try {
            const res = await opsApi.runSystemPreflightCheck();
            setPreflight(res);
        } catch (err) {
            setCheckError(getErrorMessage(err));
        } finally {
            setChecking(false);
        }
    };

    const envTemplate = useMemo(
        () => buildSafeEnvTemplate(summary, preset),
        [preset, summary]
    );

    const handleCopyTemplate = async () => {
        try {
            await navigator.clipboard?.writeText(envTemplate);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2200);
        } catch {
            setCopied(false);
        }
    };

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            {/* Thanh tiêu đề & hành động */}
            <div className="flex items-center justify-between gap-2 flex-wrap pb-2 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal size={14} className="text-[var(--text-accent)] shrink-0" />
                    <strong className="text-[13px] text-[var(--text-primary)]">
                        Chẩn đoán Cấu hình Môi trường (.env) — Chỉ đọc &amp; Ẩn bí mật
                    </strong>
                </div>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => void loadSummary()}
                        disabled={loading}
                        className="ops-btn ops-btn--sm"
                    >
                        <RefreshCw size={12} className={loading ? 'ops-spin' : undefined} />
                        Làm mới
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleRunPreflight()}
                        disabled={checking}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        {checking ? (
                            <Loader2 size={12} className="ops-spin" />
                        ) : (
                            <Activity size={12} />
                        )}
                        {checking ? 'Đang kiểm tra...' : 'Kiểm tra kết nối trực tiếp'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="px-3 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs flex items-center justify-between gap-2">
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={() => void loadSummary()}
                        className="ops-btn ops-btn--xs"
                    >
                        Thử lại
                    </button>
                </div>
            )}

            {loading && !summary ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={15} className="ops-spin text-[var(--text-accent)]" />
                    <span>Đang đọc cấu hình máy chủ...</span>
                </div>
            ) : summary ? (
                <>
                    {/* 4 Thẻ tóm tắt hạ tầng */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {/* 1. Mạng & Cổng */}
                        <section className="ops-subpanel p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)]">
                                    <Network size={13} className="text-[var(--text-accent)]" />
                                    <span>Mạng &amp; Cổng vận hành</span>
                                </div>
                                <span
                                    className={`ops-badge ${
                                        summary.network.portsAligned
                                            ? 'ops-badge--emerald'
                                            : 'ops-badge--amber'
                                    }`}
                                >
                                    {summary.network.portsAligned ? 'Cổng đồng bộ' : 'Lệch BACKEND_PORT'}
                                </span>
                            </div>
                            <dl className="grid grid-cols-[130px_1fr] gap-y-1 text-[11.5px]">
                                <dt className="text-[var(--text-muted)]">Địa chỉ lắng nghe</dt>
                                <dd className="ops-mono text-[var(--text-primary)]">
                                    {summary.network.host}:{summary.network.port}
                                </dd>
                                <dt className="text-[var(--text-muted)]">BACKEND_PORT</dt>
                                <dd className="ops-mono text-[var(--text-secondary)]">
                                    {summary.network.backendPortEnv ?? 'auto (kế thừa PORT)'}
                                </dd>
                                <dt className="text-[var(--text-muted)]">Reverse Proxy</dt>
                                <dd className="text-[var(--text-secondary)]">
                                    {summary.network.trustProxy ? 'TRUST_PROXY=true' : 'Trực tiếp (LAN)'}
                                    {summary.network.allowedOriginsCount > 0
                                        ? ` · ${summary.network.allowedOriginsCount} origin cho phép`
                                        : ' · Same-origin mặc định'}
                                </dd>
                            </dl>
                        </section>

                        {/* 2. Pexip Infinity */}
                        <section className="ops-subpanel p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)]">
                                    <Server size={13} className="text-[var(--text-accent)]" />
                                    <span>Cụm Pexip Infinity</span>
                                </div>
                                <span
                                    className={`ops-badge ${
                                        summary.pexip.host && summary.pexip.credentialsConfigured
                                            ? 'ops-badge--emerald'
                                            : 'ops-badge--red'
                                    }`}
                                >
                                    {summary.pexip.host && summary.pexip.credentialsConfigured
                                        ? 'Đã cấu hình'
                                        : 'Thiếu cấu hình'}
                                </span>
                            </div>
                            <dl className="grid grid-cols-[130px_1fr] gap-y-1 text-[11.5px]">
                                <dt className="text-[var(--text-muted)]">Management Node</dt>
                                <dd className="ops-mono text-[var(--text-primary)] truncate">
                                    {summary.pexip.host
                                        ? `${summary.pexip.scheme}://${summary.pexip.host}`
                                        : '(chưa đặt)'}
                                </dd>
                                <dt className="text-[var(--text-muted)]">Xác thực &amp; TLS</dt>
                                <dd className="text-[var(--text-secondary)]">
                                    <span className="ops-mono uppercase">{summary.pexip.authMode}</span>
                                    {summary.pexip.username ? ` (${summary.pexip.username})` : ''} ·{' '}
                                    {summary.pexip.verifyTls ? 'Verify TLS: Bật' : 'Verify TLS: Tắt (Lab)'} ·{' '}
                                    {summary.pexip.nodeTlsMax}
                                </dd>
                                <dt className="text-[var(--text-muted)]">Fallback Nodes</dt>
                                <dd className="ops-mono text-[var(--text-secondary)] truncate">
                                    {summary.pexip.fallbackNodes.length > 0
                                        ? summary.pexip.fallbackNodes.join(', ')
                                        : 'Tự đồng bộ từ Management Node'}
                                </dd>
                                <dt className="text-[var(--text-muted)]">Event Sink</dt>
                                <dd className="text-[var(--text-secondary)]">
                                    {summary.pexip.eventSinkAuthConfigured
                                        ? 'Basic Auth đã bật'
                                        : 'Xác thực theo IP nút Pexip'}
                                    {summary.pexip.eventSinkAutoSync ? ' · Auto-sync' : ''}
                                </dd>
                            </dl>
                        </section>

                        {/* 3. Ghi hình Dual-Stream */}
                        <section className="ops-subpanel p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)]">
                                    <Radio size={13} className="text-[var(--text-accent)]" />
                                    <span>Ghi hình Dual-Stream (Recorder)</span>
                                </div>
                                <span
                                    className={`ops-badge ${
                                        summary.recorder.enabled ? 'ops-badge--emerald' : ''
                                    }`}
                                >
                                    {summary.recorder.enabled ? 'Đã kích hoạt' : 'Chưa kích hoạt'}
                                </span>
                            </div>
                            <dl className="grid grid-cols-[130px_1fr] gap-y-1 text-[11.5px]">
                                <dt className="text-[var(--text-muted)]">Recorder URL</dt>
                                <dd className="ops-mono text-[var(--text-primary)] truncate">
                                    {summary.recorder.url || '(chưa đặt)'}
                                </dd>
                                <dt className="text-[var(--text-muted)]">API Token</dt>
                                <dd className="text-[var(--text-secondary)]">
                                    {summary.recorder.tokenConfigured
                                        ? `Đã ẩn (${summary.recorder.tokenLength} ký tự)`
                                        : 'Chưa cấu hình'}
                                </dd>
                                <dt className="text-[var(--text-muted)]">Giới hạn ghi hình</dt>
                                <dd className="ops-tabular text-[var(--text-secondary)]">
                                    Tối đa {summary.recorder.maxMinutes} phút · Auto-redial{' '}
                                    {summary.recorder.maxRedials} lần
                                    {summary.recorder.wowzaEnabled ? ' · Có Wowza dự phòng' : ''}
                                </dd>
                            </dl>
                        </section>

                        {/* 4. Bảo mật & AI Nội bộ */}
                        <section className="ops-subpanel p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)]">
                                    <ShieldCheck size={13} className="text-[var(--text-accent)]" />
                                    <span>Bảo mật &amp; AI Nội bộ</span>
                                </div>
                                <span
                                    className={`ops-badge ${
                                        !summary.securityAndAi.allowExternalAi
                                            ? 'ops-badge--emerald'
                                            : 'ops-badge--amber'
                                    }`}
                                >
                                    {summary.securityAndAi.allowExternalAi
                                        ? 'Cho phép AI ngoài'
                                        : 'AI chỉ nội bộ'}
                                </span>
                            </div>
                            <dl className="grid grid-cols-[130px_1fr] gap-y-1 text-[11.5px]">
                                <dt className="text-[var(--text-muted)]">Phiên &amp; RBAC</dt>
                                <dd className="text-[var(--text-secondary)]">
                                    {summary.securityAndAi.authDisabled ? 'Tắt đăng nhập' : 'RBAC 4 vai trò'} ·{' '}
                                    {summary.securityAndAi.cookieSecure ? 'Cookie HTTPS' : 'Cookie HTTP'} ·{' '}
                                    {summary.securityAndAi.sessionIdleHours} giờ
                                </dd>
                                <dt className="text-[var(--text-muted)]">Whisper Transcript</dt>
                                <dd className="ops-mono text-[var(--text-secondary)]">
                                    engine={summary.securityAndAi.transcribeEngine} · lang=
                                    {summary.securityAndAi.transcribeLanguage} · live=
                                    {summary.securityAndAi.liveTranscribe}
                                </dd>
                                <dt className="text-[var(--text-muted)]">AI Tóm tắt</dt>
                                <dd className="ops-mono text-[var(--text-secondary)] truncate">
                                    {summary.securityAndAi.summaryProvider}
                                    {summary.securityAndAi.summaryModel
                                        ? ` (${summary.securityAndAi.summaryModel})`
                                        : ''}
                                </dd>
                            </dl>
                        </section>
                    </div>

                    {/* Kết quả kiểm tra kết nối trực tiếp */}
                    {(preflight || checkError) && (
                        <section className="ops-subpanel p-3 flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                                <strong className="text-[12px] text-[var(--text-primary)]">
                                    Kết quả kiểm tra kết nối từ phía máy chủ
                                </strong>
                                {preflight && (
                                    <span className="ops-tabular text-[11px] text-[var(--text-muted)]">
                                        Lúc {new Date(preflight.checkedAt).toLocaleTimeString('vi-VN')}
                                    </span>
                                )}
                            </div>
                            {checkError && (
                                <div className="px-2.5 py-1.5 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs">
                                    {checkError}
                                </div>
                            )}
                            {preflight && (
                                <div className="rmx-table-wrap">
                                    <table className="rmx-table">
                                        <thead>
                                            <tr>
                                                <th>Hạng mục</th>
                                                <th>Trạng thái</th>
                                                <th>Độ trễ</th>
                                                <th>Chi tiết</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {preflight.items.map((item) => (
                                                <tr key={item.id}>
                                                    <td className="font-medium whitespace-nowrap">
                                                        {item.label}
                                                    </td>
                                                    <td className="whitespace-nowrap">
                                                        {checkStatusBadge(item.status)}
                                                    </td>
                                                    <td className="ops-mono ops-tabular whitespace-nowrap text-[var(--text-muted)]">
                                                        {item.latencyMs !== undefined
                                                            ? `${item.latencyMs} ms`
                                                            : '—'}
                                                    </td>
                                                    <td className="text-[var(--text-secondary)]">
                                                        {item.detail}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    )}

                    {/* Khuyến nghị & Cảnh báo */}
                    <section className="ops-subpanel p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                            <strong className="text-[12px] text-[var(--text-primary)]">
                                Khuyến nghị vận hành &amp; rà soát cấu hình
                            </strong>
                            <span className="ops-badge ops-tabular">
                                {summary.advisories.length} mục
                            </span>
                        </div>
                        {summary.advisories.length === 0 ? (
                            <div className="flex items-center gap-2 text-xs text-[var(--text-success)] py-1">
                                <CheckCircle2 size={14} />
                                <span>
                                    Không phát hiện cảnh báo cấu hình nào. Mọi thông số đều đồng bộ và đạt chuẩn bảo mật.
                                </span>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-1.5">
                                {summary.advisories.map((adv) => (
                                    <div
                                        key={adv.id}
                                        className="p-2 bg-[var(--surface-panel)] border border-[var(--border-subtle)] flex items-start gap-2.5 text-xs"
                                    >
                                        <span className={`${advisoryBadgeClass(adv.level)} shrink-0`}>
                                            {advisoryLevelLabel(adv.level)}
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="font-semibold text-[var(--text-primary)]">
                                                {adv.title}
                                            </div>
                                            <div className="text-[11.5px] text-[var(--text-secondary)] mt-0.5">
                                                {adv.detail}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Trình xuất mẫu .env sạch (không chứa bí mật) */}
                    <section className="ops-subpanel p-3 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex flex-col">
                                <strong className="text-[12px] text-[var(--text-primary)]">
                                    Xuất mẫu tệp .env an toàn (giữ trống mật khẩu &amp; token)
                                </strong>
                                <span className="text-[11px] text-[var(--text-muted)]">
                                    Chọn kịch bản cổng để sao chép sang máy chủ mới rồi điền các trường bí mật cục bộ.
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                                <div className="ops-segmented">
                                    <button
                                        type="button"
                                        onClick={() => setPreset('dev-3000')}
                                        className={`ops-segmented__btn text-[11px] px-2 py-1${
                                            preset === 'dev-3000'
                                                ? ' ops-segmented__btn--active'
                                                : ''
                                        }`}
                                    >
                                        Dev hợp nhất (:3000)
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setPreset('lan-4000')}
                                        className={`ops-segmented__btn text-[11px] px-2 py-1${
                                            preset === 'lan-4000'
                                                ? ' ops-segmented__btn--active'
                                                : ''
                                        }`}
                                    >
                                        LAN Production (:4000)
                                    </button>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => void handleCopyTemplate()}
                                    className="ops-btn ops-btn--sm"
                                >
                                    {copied ? (
                                        <>
                                            <Check size={12} className="text-[var(--text-success)]" />
                                            Đã sao chép
                                        </>
                                    ) : (
                                        <>
                                            <Copy size={12} />
                                            Sao chép mẫu .env
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                        <pre className="ops-mono text-[11px] leading-[1.45] p-2.5 m-0 bg-[var(--surface-code)] text-[var(--text-secondary)] border border-[var(--border-subtle)] max-h-[210px] overflow-auto whitespace-pre">
                            {envTemplate}
                        </pre>
                    </section>
                </>
            ) : null}
        </div>
    );
};
