import { memo, useState, type CSSProperties, type FC } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, LogOut, RefreshCw, Settings2, X } from 'lucide-react';
import type {
    NodeHealthResult,
    ParticipantSyncState,
    SessionDisconnectNotice,
} from '../../../types/pexip';
import { ConnectionForm } from './ConnectionForm';
import { NodeHealthStrip } from './NodeHealthStrip';
import { SessionStatusBar } from './SessionStatusBar';

const EMPTY_HEALTH_RESULTS: NodeHealthResult[] = [];

interface ConnectionBarProps {
    nodeAddress: string;
    setNodeAddress: (val: string) => void;
    conferenceAlias: string;
    setConferenceAlias: (val: string) => void;
    displayName: string;
    setDisplayName: (val: string) => void;
    pin: string;
    setPin: (val: string) => void;
    token: string;
    connectedNode?: string;
    selfUuid: string;
    role: string;
    sseConnected: boolean;
    sseRetryCount?: number;
    reconnectingAttempt?: number;
    syncState?: ParticipantSyncState;
    loading: boolean;
    mgmtNode?: string;
    nodeHealthResults?: NodeHealthResult[];
    checkingHealth?: boolean;
    disconnectNotice?: SessionDisconnectNotice | null;
    onDismissDisconnectNotice?: () => void;
    onCheckHealth?: () => void;
    onRequestToken: () => void;
    onToggleSSE: () => void;
    onResyncSSE?: () => void;
    onReleaseToken: () => void;
}

const ConnectionBarComponent: FC<ConnectionBarProps> = ({
    nodeAddress,
    setNodeAddress,
    conferenceAlias,
    setConferenceAlias,
    displayName,
    setDisplayName,
    pin,
    setPin,
    token,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    sseRetryCount = 0,
    reconnectingAttempt = 0,
    syncState,
    loading,
    mgmtNode,
    nodeHealthResults = EMPTY_HEALTH_RESULTS,
    checkingHealth = false,
    disconnectNotice = null,
    onDismissDisconnectNotice,
    onCheckHealth,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
}) => {
    const [showFormWhenConnected, setShowFormWhenConnected] = useState(false);
    const isConnected = Boolean(token);
    const showFullForm = !isConnected || showFormWhenConnected;

    return (
        <section className="ops-panel" style={{ padding: isConnected && !showFormWhenConnected ? '8px 12px' : '12px 14px', marginBottom: 10 }}>
            {showFullForm && (
                <ConnectionForm
                    nodeAddress={nodeAddress}
                    setNodeAddress={setNodeAddress}
                    conferenceAlias={conferenceAlias}
                    setConferenceAlias={setConferenceAlias}
                    displayName={displayName}
                    setDisplayName={setDisplayName}
                    pin={pin}
                    setPin={setPin}
                    token={token}
                    sseConnected={sseConnected}
                    loading={loading}
                    checkingHealth={checkingHealth}
                    onCheckHealth={onCheckHealth}
                    onRequestToken={onRequestToken}
                    onToggleSSE={onToggleSSE}
                    onResyncSSE={onResyncSSE}
                    onReleaseToken={onReleaseToken}
                />
            )}

            {disconnectNotice && !token && (
                <div style={styles.disconnectBanner}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        <span>
                            <b>
                                {reconnectingAttempt > 0
                                    ? `Đang tự động kết nối lại (${disconnectNotice.at}):`
                                    : `Phiên đã tự động ngắt (${disconnectNotice.at}):`}
                            </b>{' '}
                            {disconnectNotice.reason}
                        </span>
                    </div>
                    {onDismissDisconnectNotice && (
                        <button
                            type="button"
                            onClick={onDismissDisconnectNotice}
                            style={styles.dismissBtn}
                            title="Đóng thông báo"
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>
            )}

            {showFullForm && (
                <NodeHealthStrip
                    results={nodeHealthResults}
                    token={token}
                    mgmtNode={mgmtNode}
                    onSelectNode={setNodeAddress}
                />
            )}

            {isConnected && (
                <div style={showFullForm ? undefined : styles.compactRow}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <SessionStatusBar
                            nodeLabel={connectedNode || nodeAddress}
                            role={role}
                            selfUuid={selfUuid}
                            token={token}
                            sseConnected={sseConnected}
                            sseRetryCount={sseRetryCount}
                            syncState={syncState}
                        />
                    </div>
                    {!showFormWhenConnected && (
                        <div style={styles.compactActions}>
                            {onResyncSSE && (
                                <button
                                    type="button"
                                    onClick={onResyncSSE}
                                    className="ops-btn ops-btn--xs"
                                    title="Re-sync SSE"
                                >
                                    <RefreshCw size={11} /> Re-sync
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={onReleaseToken}
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title="Ngắt phiên kết nối"
                            >
                                <LogOut size={11} /> Ngắt
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowFormWhenConnected(true)}
                                className="ops-btn ops-btn--xs"
                                title="Mở rộng form kết nối & kiểm tra mạng"
                            >
                                <Settings2 size={11} /> <ChevronDown size={11} />
                            </button>
                        </div>
                    )}
                    {showFormWhenConnected && (
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}>
                            <button
                                type="button"
                                onClick={() => setShowFormWhenConnected(false)}
                                className="ops-btn ops-btn--xs"
                            >
                                <ChevronUp size={11} /> Thu gọn thanh kết nối
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export const ConnectionBar = memo(ConnectionBarComponent);

const styles: Record<string, CSSProperties> = {
    compactRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        flexWrap: 'wrap',
    },
    compactActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
    },
    disconnectBanner: {
        marginTop: 10,
        padding: '8px 11px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-amber-bg)',
        border: '1px solid var(--badge-amber-border)',
        color: 'var(--badge-amber-text)',
        fontSize: 12,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
    },
    dismissBtn: {
        background: 'transparent',
        border: 'none',
        color: 'inherit',
        cursor: 'pointer',
        padding: 2,
        display: 'inline-flex',
        flexShrink: 0,
    },
};
