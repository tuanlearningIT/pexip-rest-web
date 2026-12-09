import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { Bell, Trash2, X } from 'lucide-react';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import { useOpsAlerts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import { formatTimeVi } from '@/utils/formatters';

interface TopbarStatusPillsProps {
    onJumpToConference?: (conferenceId: string) => void;
    onAlertsOpenChange?: (open: boolean) => void;
}

const TopbarStatusPillsComponent: FC<TopbarStatusPillsProps> = ({
    onJumpToConference,
    onAlertsOpenChange,
}) => {
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const { wsConnected, alerts, unreadAlerts, markAlertsRead, clearAlerts } = useOpsAlerts();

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
            <div style={styles.centerRow}>
                <span style={styles.neutralPill}>
                    <span className="ops-dot ops-dot--sm ops-dot--disconnected" />
                    <span>Chế độ Standalone</span>
                </span>
            </div>
        );
    }

    const alertActive = unreadAlerts > 0 || hasErrorAlert;

    return (
        <div ref={wrapRef} style={styles.centerRow}>
            {/* Pill 1: Cảnh báo Hệ thống */}
            <div style={{ position: 'relative' }}>
                <button
                    type="button"
                    onClick={() => {
                        setShowAlerts((prev) => {
                            const next = !prev;
                            if (next) markAlertsRead();
                            return next;
                        });
                    }}
                    style={{
                        ...styles.pill,
                        ...(alertActive ? styles.dangerPill : styles.neutralPill),
                        cursor: 'pointer',
                    }}
                    title="Xem nhật ký cảnh báo hệ thống"
                    aria-expanded={showAlerts}
                >
                    <Bell size={11} />
                    <span className="ops-hide-tablet">Cảnh báo</span>
                    {unreadAlerts > 0 && (
                        <span className="ops-tabular" style={styles.countTag}>
                            {unreadAlerts}
                        </span>
                    )}
                </button>

                {showAlerts && (
                    <div className="ops-popover" style={styles.alertsPopover}>
                        <div style={styles.alertsHeader}>
                            <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                                Nhật ký Cảnh báo Hệ thống ({alerts.length})
                            </strong>
                            <div style={{ display: 'flex', gap: 4 }}>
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
                        <div style={styles.alertsList}>
                            {alerts.length === 0 ? (
                                <div style={styles.emptyAlerts}>Chưa có cảnh báo nào.</div>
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
                                        style={{
                                            ...styles.alertItem,
                                            cursor: a.conferenceId ? 'pointer' : 'default',
                                            borderLeftColor:
                                                a.level === 'error'
                                                    ? 'var(--status-danger)'
                                                    : a.level === 'warning'
                                                        ? 'var(--status-warning)'
                                                        : 'var(--status-info)',
                                        }}
                                    >
                                        <span
                                            className="ops-mono ops-tabular"
                                            style={{ fontSize: 10.5, color: 'var(--text-dim)', flexShrink: 0 }}
                                        >
                                            {formatTimeVi(new Date(a.time))}
                                        </span>
                                        <span style={{ fontSize: 11.5, color: 'var(--text-primary)' }}>
                                            {a.text}
                                        </span>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Pill 2: Cổng License */}
            {license.portsTotal > 0 && (
                <span
                    className="ops-hide-tablet ops-tabular"
                    style={{
                        ...styles.pill,
                        ...(licPct > LOAD_THRESHOLDS.licenseDangerPct
                            ? styles.dangerPill
                            : styles.neutralPill),
                    }}
                    title={`Giấy phép sử dụng: ${license.portsUsed}/${license.portsTotal} cổng (${licPct}%)`}
                >
                    <span style={{ color: 'var(--text-muted)' }}>Cổng:</span>
                    <strong style={{ color: 'var(--text-primary)' }}>
                        {license.portsUsed}/{license.portsTotal}
                    </strong>
                </span>
            )}

            {/* Pill 3: Trạng thái Hệ thống (gộp trạng thái WS) */}
            <span
                style={{
                    ...styles.pill,
                    ...(!wsConnected || hasHighLoad ? styles.dangerPill : styles.neutralPill),
                }}
                title={wsConnected ? 'WebSocket đang đồng bộ thời gian thực' : 'Mất kết nối WebSocket tới máy chủ điều hành'}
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
                <span className="ops-hide-mobile" style={{ color: 'var(--text-muted)' }}>
                    Hệ thống:
                </span>
                <strong
                    style={{
                        color: !wsConnected
                            ? 'var(--badge-red-text)'
                            : hasHighLoad
                                ? 'var(--badge-amber-text)'
                                : 'var(--text-success)',
                    }}
                >
                    {!wsConnected ? 'Mất kết nối' : hasHighLoad ? 'Tải cao' : 'Ổn định'}
                </strong>
            </span>
        </div>
    );
};

export const TopbarStatusPills = memo(TopbarStatusPillsComponent);

const styles: Record<string, CSSProperties> = {
    centerRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        minWidth: 0,
        flexShrink: 1,
    },
    pill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 24,
        padding: '0 8px',
        fontSize: 'var(--text-xs)',
        fontWeight: 500,
        whiteSpace: 'nowrap',
        border: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-secondary)',
        cursor: 'default',
    },
    neutralPill: {
        backgroundColor: 'var(--surface-sub)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-secondary)',
    },
    dangerPill: {
        backgroundColor: 'var(--badge-red-bg)',
        borderColor: 'var(--badge-red-border)',
        color: 'var(--badge-red-text)',
    },
    countTag: {
        backgroundColor: 'var(--status-danger)',
        color: 'var(--status-fg)',
        fontSize: 10,
        fontWeight: 700,
        padding: '0 4px',
        lineHeight: '14px',
    },
    alertsPopover: {
        position: 'absolute',
        left: '50%',
        transform: 'translateX(-50%)',
        top: 'calc(100% + 6px)',
        width: 400,
        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
        maxHeight: 'calc(68dvh / var(--ui-zoom, 1))',
        padding: 'var(--space-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
        zIndex: Z_INDEX.popover + 6,
    },
    alertsHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },
    alertsList: {
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        maxHeight: 260,
        overflowY: 'auto',
    },
    emptyAlerts: {
        padding: 14,
        textAlign: 'center',
        fontSize: 12,
        color: 'var(--text-muted)',
    },
    alertItem: {
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-2)',
        padding: '6px 8px',
        backgroundColor: 'var(--surface-sub)',
        borderLeft: '2px solid var(--status-info)',
    },
};
