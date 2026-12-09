import { memo, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Bell, Trash2, X } from 'lucide-react';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import { useOpsAlerts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import { formatTimeVi } from '@/utils/formatters';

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
                    setShowAlerts((prev) => {
                        const next = !prev;
                        if (next) markAlertsRead();
                        return next;
                    });
                }}
                className={`relative w-8 h-8 border inline-flex items-center justify-center cursor-pointer shrink-0 ${
                    alertActive
                        ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                        : 'bg-[var(--rmx-brandbar-btn-bg)] border-[var(--rmx-brandbar-btn-border)] text-[var(--rmx-brandbar-fg)]'
                }`}
                title={`Cảnh báo hệ thống (${alerts.length})`}
                aria-label="Cảnh báo hệ thống"
                aria-expanded={showAlerts}
            >
                <Bell size={16} className="shrink-0" />
                {unreadAlerts > 0 && (
                    <span className="ops-tabular absolute -top-[3px] -right-[3px] min-w-[14px] h-[14px] px-[3px] bg-[var(--status-danger)] text-[var(--status-fg)] text-[9px] font-extrabold leading-[14px] text-center">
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
                            Nhật ký Cảnh báo Hệ thống ({alerts.length})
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
                            alerts.map((a) => (
                                <div
                                    key={a.id}
                                    onClick={() => {
                                        if (a.conferenceId && onJumpToConference) {
                                            onJumpToConference(a.conferenceId);
                                            setShowAlerts(false);
                                        }
                                    }}
                                    className={`flex items-center gap-2 px-2 py-1.5 bg-[var(--surface-sub)] border-l-2 ${
                                        a.conferenceId ? 'cursor-pointer' : 'cursor-default'
                                    }`}
                                    style={{
                                        borderLeftColor:
                                            a.level === 'error'
                                                ? 'var(--status-danger)'
                                                : a.level === 'warning'
                                                    ? 'var(--status-warning)'
                                                    : 'var(--status-info)',
                                    }}
                                >
                                    <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                        {formatTimeVi(new Date(a.time))}
                                    </span>
                                    <span className="text-[11.5px] text-[var(--text-primary)]">
                                        {a.text}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export const AlertsIconTrigger = memo(AlertsIconTriggerComponent);

const TopbarStatusPillsComponent: FC = () => {
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const { wsConnected } = useOpsAlerts();

    const hasHighLoad = useMemo(
        () =>
            platforms.some((p) =>
                p.nodes.some((n) => n.mediaLoad > LOAD_THRESHOLDS.criticalPct || n.maintenance)
            ),
        [platforms]
    );
    const licPct =
        license.portsTotal > 0
            ? Math.min(100, Math.round((license.portsUsed / license.portsTotal) * 100))
            : 0;

    if (!backendOnline) {
        return (
            <div className="flex items-center justify-start gap-1.5 min-w-0 shrink overflow-hidden">
                <span className="inline-flex items-center gap-1.5 h-6 px-2 text-[length:var(--text-xs)] font-medium whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--surface-sub)] text-[var(--text-secondary)]">
                    <span className="ops-dot ops-dot--sm ops-dot--disconnected" />
                    <span>Chế độ Standalone</span>
                </span>
            </div>
        );
    }

    const licDanger = licPct > LOAD_THRESHOLDS.licenseDangerPct;
    const sysAlert = !wsConnected || hasHighLoad;

    return (
        <div className="flex items-center justify-start gap-1.5 min-w-0 shrink overflow-hidden">
            {license.portsTotal > 0 && (
                <span
                    className={`ops-hide-tablet ops-tabular inline-flex items-center gap-1.5 h-6 px-2 text-[length:var(--text-xs)] font-medium whitespace-nowrap border ${
                        licDanger
                            ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                            : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    }`}
                    title={`Giấy phép sử dụng: ${license.portsUsed}/${license.portsTotal} cổng (${licPct}%)`}
                >
                    <span className="text-[var(--text-muted)]">Cổng:</span>
                    <strong className="text-[var(--text-primary)]">
                        {license.portsUsed}/{license.portsTotal}
                    </strong>
                </span>
            )}

            <span
                className={`inline-flex items-center gap-1.5 h-6 px-2 text-[length:var(--text-xs)] font-medium whitespace-nowrap border ${
                    sysAlert
                        ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                        : 'bg-[var(--surface-sub)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                }`}
                title={
                    wsConnected
                        ? 'WebSocket đang đồng bộ thời gian thực'
                        : 'Mất kết nối WebSocket tới máy chủ điều hành'
                }
            >
                <span
                    className={`ops-dot ops-dot--sm ${
                        !wsConnected
                            ? 'ops-dot--error'
                            : hasHighLoad
                                ? 'ops-dot--warning'
                                : 'ops-dot--connected'
                    }`}
                />
                <span className="ops-hide-mobile text-[var(--text-muted)]">Hệ thống:</span>
                <strong
                    className={
                        !wsConnected
                            ? 'text-[var(--badge-red-text)]'
                            : hasHighLoad
                                ? 'text-[var(--badge-amber-text)]'
                                : 'text-[var(--text-success)]'
                    }
                >
                    {!wsConnected ? 'Mất kết nối' : hasHighLoad ? 'Tải cao' : 'Ổn định'}
                </strong>
            </span>
        </div>
    );
};

export const TopbarStatusPills = memo(TopbarStatusPillsComponent);
