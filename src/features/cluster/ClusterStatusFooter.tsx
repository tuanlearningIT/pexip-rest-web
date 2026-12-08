import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Trash2, Wifi, WifiOff, X } from 'lucide-react';
import { useOpsAlerts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import { formatTimeVi } from '@/utils/formatters';

interface ClusterStatusFooterProps {
    onJumpToConference?: (conferenceId: string) => void;
}

const ClusterStatusFooterComponent: FC<ClusterStatusFooterProps> = ({ onJumpToConference }) => {
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const {
        wsConnected,
        alerts,
        unreadAlerts,
        markAlertsRead,
        clearAlerts,
    } = useOpsAlerts();

    const [showAlerts, setShowAlerts] = useState(false);
    const footerRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (!showAlerts) return;
        const onMouseDown = (e: MouseEvent) => {
            if (
                footerRef.current &&
                e.target instanceof Node &&
                !footerRef.current.contains(e.target)
            ) {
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

    const latestAlert = alerts[0];
    const hasErrorAlert = useMemo(() => alerts.some((a) => a.level === 'error'), [alerts]);
    const hasHighLoad = useMemo(
        () => platforms.some((p) => p.nodes.some((n) => n.mediaLoad > 80 || n.maintenance)),
        [platforms]
    );
    const licPct =
        license.portsTotal > 0
            ? Math.min(100, Math.round((license.portsUsed / license.portsTotal) * 100))
            : 0;

    return (
        <footer ref={footerRef} style={styles.footer}>
            {showAlerts && backendOnline && (
                <div className="ops-popover" style={styles.alertsPopover}>
                    <div style={styles.alertsHeader}>
                        <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                            Nhật ký Cảnh báo Hệ thống ({alerts.length})
                        </strong>
                        <div style={{ display: 'flex', gap: 5 }}>
                            {alerts.length > 0 && (
                                <button type="button" onClick={clearAlerts} className="ops-btn ops-btn--xs">
                                    <Trash2 size={11} /> Xóa hết
                                </button>
                            )}
                            <button type="button" onClick={() => setShowAlerts(false)} className="ops-btn ops-btn--xs">
                                <X size={12} />
                            </button>
                        </div>
                    </div>
                    <div style={styles.alertsList}>
                        {alerts.length === 0 ? (
                            <div style={{ padding: 14, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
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
                                    <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-dim)', flexShrink: 0 }}>
                                        {formatTimeVi(new Date(a.time))}
                                    </span>
                                    <span style={{ fontSize: 11.5, color: 'var(--text-primary)' }}>{a.text}</span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            <div style={styles.leftGroup}>
                {backendOnline ? (
                    <>
                        <button
                            type="button"
                            onClick={() => {
                                setShowAlerts((v) => !v);
                                markAlertsRead();
                            }}
                            style={{
                                ...styles.alertPill,
                                ...(unreadAlerts > 0 || hasErrorAlert
                                    ? styles.alertPillDanger
                                    : styles.alertPillNormal),
                            }}
                        >
                            <Bell size={10.5} />
                            <span>Cảnh báo Hệ thống</span>
                            {unreadAlerts > 0 && (
                                <span style={styles.unreadCount} className="ops-tabular">
                                    {unreadAlerts}
                                </span>
                            )}
                        </button>

                        <span
                            style={{
                                ...styles.statusDotLabel,
                                color: wsConnected ? 'var(--text-success)' : 'var(--badge-red-text)',
                            }}
                        >
                            {wsConnected ? <Wifi size={10.5} /> : <WifiOff size={10.5} />}
                            {wsConnected ? 'Backend đã kết nối' : 'Mất kết nối WS'}
                        </span>

                        {latestAlert && (
                            <span style={styles.tickerText} title={latestAlert.text}>
                                · {formatTimeVi(new Date(latestAlert.time))} — {latestAlert.text}
                            </span>
                        )}
                    </>
                ) : (
                    <span style={{ fontSize: 11, color: 'var(--badge-amber-text)', fontWeight: 600 }}>
                        Chế độ Độc lập (Client API v2)
                    </span>
                )}
            </div>

            <div className="ops-hide-mobile" style={styles.rightGroup}>
                {backendOnline && license.portsTotal > 0 && (
                    <div
                        style={styles.portGaugeWrap}
                        title={`Sử dụng cổng License: ${license.portsUsed}/${license.portsTotal} (${licPct}%)`}
                    >
                        <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Cổng:</span>
                        <div style={styles.portGaugeBox}>
                            <div
                                style={{
                                    ...styles.portGaugeFill,
                                    width: `${licPct}%`,
                                    backgroundColor:
                                        licPct > 85
                                            ? 'var(--status-danger)'
                                            : licPct > 65
                                                ? 'var(--status-warning)'
                                                : 'var(--accent-primary)',
                                }}
                            />
                            <span className="ops-mono ops-tabular" style={styles.portGaugeLabel}>
                                {license.portsUsed} / {license.portsTotal}
                            </span>
                        </div>
                    </div>
                )}

                {backendOnline && (
                    <span
                        style={{
                            ...styles.clusterStateBadge,
                            color:
                                !wsConnected || hasHighLoad
                                    ? 'var(--badge-amber-text)'
                                    : 'var(--text-success)',
                        }}
                    >
                        {!wsConnected || hasHighLoad ? (
                            <AlertTriangle size={11} />
                        ) : (
                            <CheckCircle2 size={11} />
                        )}
                        <span>
                            Hệ thống: {!wsConnected ? 'Mất kết nối' : hasHighLoad ? 'Tải cao' : 'Ổn định'}
                        </span>
                    </span>
                )}
            </div>
        </footer>
    );
};

export const ClusterStatusFooter = memo(ClusterStatusFooterComponent);

const styles: Record<string, CSSProperties> = {
    footer: {
        position: 'relative',
        height: 'var(--footer-h)',
        minWidth: 0,
        maxWidth: '100%',
        padding: '0 8px',
        backgroundColor: 'var(--surface-sub)',
        borderTop: '1px solid var(--border-default)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        fontSize: 10.5,
        zIndex: Z_INDEX.footer,
    },
    leftGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
        flex: 1,
        overflow: 'hidden',
    },
    rightGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        flexShrink: 0,
    },
    alertPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        height: 18,
        padding: '0 7px',
        borderRadius: 'var(--radius-sm)',
        border: '1px solid var(--border-default)',
        fontSize: 10.5,
        fontWeight: 700,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
    },
    alertPillNormal: {
        backgroundColor: 'var(--surface-panel)',
        color: 'var(--text-secondary)',
    },
    alertPillDanger: {
        backgroundColor: 'var(--status-danger-end)',
        borderColor: 'var(--status-danger)',
        color: 'var(--status-fg)',
    },
    statusDotLabel: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontWeight: 600,
        whiteSpace: 'nowrap',
    },
    unreadCount: {
        backgroundColor: 'rgba(255, 255, 255, 0.25)',
        color: 'var(--status-fg)',
        fontSize: 9.5,
        fontWeight: 800,
        padding: '0 4px',
        borderRadius: 'var(--radius-xs)',
        lineHeight: '13px',
    },
    tickerText: {
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        minWidth: 0,
    },
    portGaugeWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        whiteSpace: 'nowrap',
    },
    portGaugeBox: {
        position: 'relative',
        width: 72,
        height: 15,
        borderRadius: 'var(--radius-xs)',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-panel)',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    portGaugeFill: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        opacity: 0.28,
    },
    portGaugeLabel: {
        position: 'relative',
        zIndex: 1,
        fontSize: 10,
        fontWeight: 700,
        color: 'var(--text-primary)',
    },
    clusterStateBadge: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontWeight: 700,
        whiteSpace: 'nowrap',
    },
    alertsPopover: {
        position: 'absolute',
        left: 8,
        bottom: 'calc(100% + 6px)',
        width: 460,
        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
        maxHeight: 'calc(70vh / var(--ui-zoom, 1))',
        padding: 'var(--space-3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-2)',
        zIndex: Z_INDEX.popover,
    },
    alertsHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
    alertsList: { display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 260, overflowY: 'auto' },
    alertItem: {
        display: 'flex',
        alignItems: 'center',
        gap: 'var(--space-2)',
        padding: '6px 9px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-sub)',
        borderLeft: '3px solid var(--status-info)',
    },
};
