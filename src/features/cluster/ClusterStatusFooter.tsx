import { memo, useState, type CSSProperties, type FC } from 'react';
import { Bell, Trash2, Wifi, WifiOff, X } from 'lucide-react';
import { useOpsAlerts, useOpsAuth } from '../../context/OpsBackendContext';
import { Z_INDEX } from '../../styles/zIndex';
import { formatTimeVi } from '../../utils/formatters';

interface ClusterStatusFooterProps {
    onJumpToConference?: (conferenceId: string) => void;
}

const ClusterStatusFooterComponent: FC<ClusterStatusFooterProps> = ({ onJumpToConference }) => {
    const { backendOnline } = useOpsAuth();
    const {
        wsConnected,
        alerts,
        unreadAlerts,
        markAlertsRead,
        clearAlerts,
    } = useOpsAlerts();

    const [showAlerts, setShowAlerts] = useState(false);
    const latestAlert = alerts[0];

    return (
        <footer style={styles.footer}>
            {showAlerts && backendOnline && (
                <div className="ops-popover" style={styles.alertsPopover}>
                    <div style={styles.alertsHeader}>
                        <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                            Nhật ký Cảnh báo Cụm ({alerts.length})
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
                        <span
                            style={{
                                ...styles.statusDotLabel,
                                color: wsConnected ? 'var(--text-success)' : 'var(--badge-red-text)',
                            }}
                        >
                            {wsConnected ? <Wifi size={11} /> : <WifiOff size={11} />}
                            {wsConnected ? 'Backend Live' : 'Mất kết nối WS'}
                        </span>

                        <div className="ops-divider-v" style={{ height: 12 }} />

                        <button
                            type="button"
                            onClick={() => {
                                setShowAlerts((v) => !v);
                                markAlertsRead();
                            }}
                            style={{
                                ...styles.alertTrigger,
                                color: unreadAlerts > 0 ? 'var(--badge-amber-text)' : 'var(--text-muted)',
                            }}
                        >
                            <Bell size={11} />
                            <span>Cảnh báo</span>
                            {unreadAlerts > 0 && (
                                <span style={styles.unreadCount} className="ops-tabular">
                                    {unreadAlerts}
                                </span>
                            )}
                        </button>

                        {latestAlert && (
                            <span style={styles.tickerText} title={latestAlert.text}>
                                · {formatTimeVi(new Date(latestAlert.time))} — {latestAlert.text}
                            </span>
                        )}
                    </>
                ) : (
                    <span style={{ fontSize: 11, color: 'var(--badge-amber-text)', fontWeight: 600 }}>
                        Standalone Dev Mode (Client API v2)
                    </span>
                )}
            </div>

            <div style={styles.rightGroup}>
                <span style={styles.shortcutHint}>
                    Ctrl+I Mời · Ctrl+F Tìm · F5 Gọi lại · Kéo thả SVG Ghim Slot
                </span>
            </div>
        </footer>
    );
};

export const ClusterStatusFooter = memo(ClusterStatusFooterComponent);

const styles: Record<string, CSSProperties> = {
    footer: {
        position: 'relative',
        height: 'var(--footer-h)',
        padding: '0 12px',
        backgroundColor: 'var(--surface-topbar)',
        borderTop: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        fontSize: 11,
        zIndex: Z_INDEX.footer,
    },
    leftGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minWidth: 0,
        flex: 1,
    },
    rightGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexShrink: 0,
    },
    statusDotLabel: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontWeight: 600,
        whiteSpace: 'nowrap',
    },
    alertTrigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        border: 'none',
        background: 'transparent',
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
        cursor: 'pointer',
        padding: '2px 5px',
        borderRadius: 'var(--radius-sm)',
        whiteSpace: 'nowrap',
    },
    unreadCount: {
        backgroundColor: 'var(--status-danger)',
        color: 'var(--status-fg)',
        fontSize: 'var(--text-2xs)',
        fontWeight: 800,
        padding: '0 5px',
        borderRadius: 'var(--radius-full)',
        lineHeight: '15px',
    },
    tickerText: {
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        minWidth: 0,
    },
    shortcutHint: {
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
    },
    alertsPopover: {
        position: 'absolute',
        left: 10,
        bottom: 'calc(100% + 6px)',
        width: 460,
        maxWidth: 'calc(100vw - 24px)',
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
