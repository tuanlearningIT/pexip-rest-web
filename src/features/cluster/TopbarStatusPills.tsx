import { memo, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Trash2, X } from 'lucide-react';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import {
    useNodeParticipantCounts,
    useOpsAlerts,
    useOpsAuth,
    useOpsInfra,
} from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import { formatTimeVi } from '@/utils/formatters';

function getAlertBorderColor(level: string): string {
    if (level === 'error') return 'var(--status-danger)';
    if (level === 'warning') return 'var(--status-warning)';
    return 'var(--status-success)';
}

interface AlertsIconTriggerProps {
    onJumpToConference?: (conferenceId: string) => void;
    onAlertsOpenChange?: (open: boolean) => void;
}

const AlertsIconTriggerComponent: FC<AlertsIconTriggerProps> = ({
    onJumpToConference,
    onAlertsOpenChange,
}) => {
    const { backendOnline } = useOpsAuth();
    const { alerts, unreadAlerts, markAlertsRead, clearAlerts } = useOpsAlerts();
    const [showAlerts, setShowAlerts] = useState(false);
    const wrapRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        onAlertsOpenChange?.(showAlerts);
    }, [onAlertsOpenChange, showAlerts]);

    useEffect(() => {
        if (!showAlerts) return;
        const onMouseDown = (e: MouseEvent) => {
            if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) {
                setShowAlerts(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowAlerts(false);
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [showAlerts]);

    const hasErrorAlert = useMemo(() => alerts.some((a) => a.level === 'error'), [alerts]);

    if (!backendOnline) return null;

    const alertActive = unreadAlerts > 0 || hasErrorAlert;

    return (
        <div ref={wrapRef} className="relative">
            <button
                type="button"
                onClick={() => {
                    const next = !showAlerts;
                    setShowAlerts(next);
                    if (next) markAlertsRead();
                }}
                className={`relative w-[26px] h-[26px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
                    alertActive
                        ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                        : 'bg-[var(--rmx-brandbar-btn-bg)] border-[var(--rmx-brandbar-btn-border)] text-[var(--rmx-brandbar-fg)]'
                }`}
                title={`Cảnh báo hệ thống (${alerts.length})`}
                aria-label="Cảnh báo hệ thống"
                aria-expanded={showAlerts}
            >
                <Bell
                    size={14}
                    className={
                        alertActive
                            ? 'shrink-0'
                            : 'text-[var(--rmx-brandbar-emblem-fg)] shrink-0'
                    }
                    aria-hidden="true"
                />
                {unreadAlerts > 0 && (
                    <span
                        aria-live="polite"
                        className="ops-tabular absolute -top-[3px] -right-[3px] min-w-[14px] h-[14px] px-[3px] bg-[var(--status-danger)] text-[var(--status-fg)] text-[9px] font-extrabold leading-[14px] text-center"
                    >
                        {unreadAlerts > 9 ? '9+' : unreadAlerts}
                    </span>
                )}
            </button>

            {showAlerts && (
                <div
                    className="ops-popover absolute right-0 top-[calc(100%+6px)] w-[400px] p-3 flex flex-col gap-2"
                    style={{
                        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
                        maxHeight: 'calc(68dvh / var(--ui-zoom, 1))',
                        zIndex: Z_INDEX.popover + 6,
                    }}
                >
                    <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs text-[var(--text-primary)]">
                            Thông báo hệ thống ({alerts.length})
                        </strong>
                        <div className="flex gap-1">
                            {alerts.length > 0 && (
                                <button
                                    type="button"
                                    onClick={clearAlerts}
                                    className="ops-btn ops-btn--xs"
                                >
                                    <Trash2 size={11} /> Xóa hết
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowAlerts(false)}
                                className="ops-btn ops-btn--xs"
                                aria-label="Đóng cảnh báo"
                            >
                                <X size={12} />
                            </button>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1 max-h-[260px] overflow-y-auto">
                        {alerts.length === 0 ? (
                            <div className="p-3.5 text-center text-xs text-[var(--text-muted)]">
                                Chưa có cảnh báo nào.
                            </div>
                        ) : (
                            alerts.map((a) =>
                                a.conferenceId && onJumpToConference ? (
                                    <button
                                        key={a.id}
                                        type="button"
                                        onClick={() => {
                                            if (a.conferenceId) onJumpToConference(a.conferenceId);
                                            setShowAlerts(false);
                                        }}
                                        className="w-full text-left flex items-center gap-2 px-2 py-1.5 bg-[var(--surface-sub)] border-0 border-l-[3px] cursor-pointer"
                                        style={{ borderLeftColor: getAlertBorderColor(a.level) }}
                                    >
                                        <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                            {formatTimeVi(new Date(a.time))}
                                        </span>
                                        <span className="text-[11.5px] text-[var(--text-primary)]">
                                            {a.text}
                                        </span>
                                    </button>
                                ) : (
                                    <div
                                        key={a.id}
                                        className="flex items-center gap-2 px-2 py-1.5 bg-[var(--surface-sub)] border-l-[3px] cursor-default"
                                        style={{ borderLeftColor: getAlertBorderColor(a.level) }}
                                    >
                                        <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                            {formatTimeVi(new Date(a.time))}
                                        </span>
                                        <span className="text-[11.5px] text-[var(--text-primary)]">
                                            {a.text}
                                        </span>
                                    </div>
                                )
                            )
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export const AlertsIconTrigger = memo(AlertsIconTriggerComponent);

const BottomStatusBarComponent: FC = () => {
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const { wsConnected } = useOpsAlerts();
    const nodeCounts = useNodeParticipantCounts(backendOnline);

    const { anyPlatformConnected, totalNodes, hasHighLoad } = useMemo(() => {
        let connected = false;
        let nodesCount = 0;
        let highLoad = false;
        for (const p of platforms) {
            if (p.connected) connected = true;
            nodesCount += p.nodes.length;
            if (!highLoad) {
                highLoad = p.nodes.some(
                    (n) => n.mediaLoad > LOAD_THRESHOLDS.criticalPct || n.maintenance
                );
            }
        }
        return {
            anyPlatformConnected: connected,
            totalNodes: nodesCount,
            hasHighLoad: highLoad,
        };
    }, [platforms]);

    const usedPorts = license.portsUsed > 0 ? license.portsUsed : nodeCounts.total;
    const licPct =
        anyPlatformConnected && license.portsTotal > 0
            ? Math.min(100, Math.round((usedPorts / license.portsTotal) * 100))
            : 0;
    const licDanger = licPct > LOAD_THRESHOLDS.licenseDangerPct;
    const licWarning = !licDanger && licPct > LOAD_THRESHOLDS.warningPct;

    if (!backendOnline) {
        return (
            <footer
                className="h-6 px-2 bg-[var(--surface-sub)] border-t border-[var(--border-default)] flex items-center justify-end gap-2 text-[11px] text-[var(--text-secondary)] shrink-0 select-none overflow-x-auto"
                aria-label="Thanh trạng thái hệ thống"
            >
                <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="ops-dot ops-dot--sm ops-dot--disconnected" />
                    <span>Chế độ Standalone</span>
                </div>
            </footer>
        );
    }

    const barColor = licDanger
        ? 'var(--status-danger)'
        : licWarning
            ? 'var(--status-warning)'
            : 'var(--status-success)';

    const portsDisplay = !anyPlatformConnected
        ? '—'
        : license.portsTotal > 0
            ? `${usedPorts} / ${license.portsTotal}`
            : `${usedPorts} / —`;

    const portsTitle = !anyPlatformConnected
        ? 'Chưa kết nối tới Pexip Management Node'
        : license.portsTotal > 0
            ? `Giấy phép sử dụng: ${usedPorts}/${license.portsTotal} cổng (${licPct}%)`
            : `Pexip chưa khai báo giới hạn cổng license (port_total = 0) · Đang dùng: ${usedPorts} cổng`;

    const systemStatus = !wsConnected
        ? {
              label: 'Mất kết nối',
              tone: 'danger' as const,
              title: 'Mất kết nối WebSocket tới máy chủ điều hành',
          }
        : !anyPlatformConnected
            ? {
                  label: 'Mất kết nối Pexip',
                  tone: 'danger' as const,
                  title: 'Máy chủ điều hành chưa kết nối được tới Pexip Management Node',
              }
            : totalNodes === 0
                ? {
                      label: 'Không có Node',
                      tone: 'warning' as const,
                      title: 'Chưa ghi nhận Conferencing Node nào hoạt động trên cụm Pexip',
                  }
                : hasHighLoad
                    ? {
                          label: 'Tải cao',
                          tone: 'warning' as const,
                          title: 'Một hoặc nhiều Conferencing Node đang tải cao hoặc ở chế độ bảo trì',
                      }
                    : {
                          label: 'Ổn định',
                          tone: 'success' as const,
                          title: `WebSocket & Pexip Management Node kết nối ổn định (${totalNodes} node)`,
                      };

    return (
        <footer
            className="h-6 px-2 bg-[var(--surface-sub)] border-t border-[var(--border-default)] flex items-center justify-end gap-3 text-[11px] text-[var(--text-primary)] shrink-0 select-none overflow-x-auto"
            aria-label="Thanh trạng thái hệ thống"
        >
            <div
                className="inline-flex items-center gap-1.5 whitespace-nowrap"
                title={portsTitle}
            >
                <span className="text-[var(--text-muted)]">Cổng:</span>
                <div className="relative w-20 h-[16px] bg-[var(--surface-panel)] border border-[var(--border-default)] flex items-center justify-center overflow-hidden">
                    <div
                        className="absolute left-0 top-0 bottom-0 transition-[width] duration-200 opacity-30"
                        style={{ width: `${licPct}%`, backgroundColor: barColor }}
                    />
                    <span className="ops-tabular relative z-[1] text-[10.5px] font-bold text-[var(--text-primary)]">
                        {portsDisplay}
                    </span>
                </div>
            </div>

            <div
                className="inline-flex items-center gap-1 whitespace-nowrap"
                title={systemStatus.title}
            >
                {systemStatus.tone !== 'success' ? (
                    <AlertTriangle
                        size={12}
                        className={
                            systemStatus.tone === 'danger'
                                ? 'text-[var(--status-danger)]'
                                : 'text-[var(--status-warning)]'
                        }
                    />
                ) : (
                    <CheckCircle2 size={12} className="text-[var(--status-success)]" />
                )}
                <span className="text-[var(--text-muted)]">Hệ thống:</span>
                <strong
                    className={
                        systemStatus.tone === 'danger'
                            ? 'text-[var(--badge-red-text)]'
                            : systemStatus.tone === 'warning'
                                ? 'text-[var(--badge-amber-text)]'
                                : 'text-[var(--text-success)]'
                    }
                >
                    {systemStatus.label}
                </strong>
            </div>
        </footer>
    );
};

export const BottomStatusBar = memo(BottomStatusBarComponent);
export const TopbarStatusPills = BottomStatusBar;
