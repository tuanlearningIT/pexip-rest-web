import { memo, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { Check, Clock, Copy, LogOut, RefreshCw, Settings2, Wifi, WifiOff } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConnectTimingMetrics, ParticipantSyncState } from '@/types/pexip';

interface ConnectionInspectorPopoverProps {
    conferenceAlias: string;
    nodeLabel: string;
    selfUuid: string;
    token: string;
    sseConnected: boolean;
    sseRetryCount: number;
    syncState?: ParticipantSyncState;
    connectTiming?: ConnectTimingMetrics | null;
    lastLayoutSource?: string;
    lastLayoutAt?: string;
    onResyncSSE?: () => void;
    onEditConnection: () => void;
    onReleaseToken: () => void;
    onClose: () => void;
}

const ConnectionInspectorPopoverComponent: FC<ConnectionInspectorPopoverProps> = ({
    conferenceAlias,
    nodeLabel,
    selfUuid,
    token,
    sseConnected,
    sseRetryCount,
    syncState,
    connectTiming,
    lastLayoutSource,
    lastLayoutAt,
    onResyncSSE,
    onEditConnection,
    onReleaseToken,
    onClose,
}) => {
    const [copiedField, setCopiedField] = useState<'uuid' | 'token' | null>(null);
    const copyTimerRef = useRef<number | null>(null);

    useEffect(
        () => () => {
            if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        },
        []
    );

    const copyValue = (field: 'uuid' | 'token', val: string) => {
        if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(val).catch(() => undefined);
        }
        setCopiedField(field);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
            copyTimerRef.current = null;
            setCopiedField((prev) => (prev === field ? null : prev));
        }, 1500);
    };

    return (
        <div className="ops-popover" style={styles.inspectorPopover}>
            <div style={styles.inspectorHead}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {sseConnected ? (
                        <Wifi size={13} color="var(--text-success)" />
                    ) : (
                        <WifiOff size={13} color="var(--badge-amber-text)" />
                    )}
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                        Chi tiết phiên kết nối
                    </strong>
                </div>
                <span className={`ops-badge ${sseConnected ? 'ops-badge--emerald' : 'ops-badge--amber'}`}>
                    {sseConnected
                        ? 'SSE Live'
                        : sseRetryCount > 0
                            ? `Đang nối lại #${sseRetryCount}`
                            : 'SSE Tạm dừng'}
                </span>
            </div>

            <div style={styles.inspectorGrid}>
                <div style={styles.kvRow}>
                    <span style={styles.kvLabel}>Phòng / Alias</span>
                    <span className="ops-mono" style={styles.kvVal}>{conferenceAlias}</span>
                </div>
                <div style={styles.kvRow}>
                    <span style={styles.kvLabel}>Node xử lý</span>
                    <span className="ops-mono" style={styles.kvVal}>{nodeLabel}</span>
                </div>
                <div style={styles.kvRow}>
                    <span style={styles.kvLabel}>Self UUID</span>
                    <div style={styles.kvCopyWrap}>
                        <span className="ops-mono" style={styles.kvMonoCut} title={selfUuid}>
                            {selfUuid || '—'}
                        </span>
                        {selfUuid && (
                            <button
                                type="button"
                                onClick={() => copyValue('uuid', selfUuid)}
                                className="ops-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="Sao chép UUID"
                            >
                                {copiedField === 'uuid' ? (
                                    <Check size={11} color="var(--status-success)" />
                                ) : (
                                    <Copy size={11} />
                                )}
                            </button>
                        )}
                    </div>
                </div>
                <div style={styles.kvRow}>
                    <span style={styles.kvLabel}>Session Token</span>
                    <div style={styles.kvCopyWrap}>
                        <span className="ops-mono" style={styles.kvMonoCut}>
                            {token ? `${token.slice(0, 14)}…` : '—'}
                        </span>
                        {token && (
                            <button
                                type="button"
                                onClick={() => copyValue('token', token)}
                                className="ops-icon-btn"
                                style={{ width: 22, height: 22 }}
                                title="Sao chép Token"
                            >
                                {copiedField === 'token' ? (
                                    <Check size={11} color="var(--status-success)" />
                                ) : (
                                    <Copy size={11} />
                                )}
                            </button>
                        )}
                    </div>
                </div>
                {syncState && syncState.syncCount > 0 && (
                    <div style={styles.kvRow}>
                        <span style={styles.kvLabel}>SSE Sync</span>
                        <span className="ops-tabular" style={styles.kvVal}>
                            #{syncState.syncCount} · {syncState.lastSummary?.total ?? syncState.inFlightCount} điểm ({syncState.lastSyncAt || '—'})
                        </span>
                    </div>
                )}
                {lastLayoutSource && (
                    <div style={styles.kvRow}>
                        <span style={styles.kvLabel}>Nguồn đổi bố cục</span>
                        <span className="ops-mono" style={styles.kvVal}>
                            {lastLayoutSource} {lastLayoutAt ? `(${lastLayoutAt})` : ''}
                        </span>
                    </div>
                )}
                {connectTiming && (
                    <div style={styles.timingBox}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, color: 'var(--text-success)', fontSize: 11 }}>
                            <Clock size={11} />
                            Đo độ trễ kết nối ({connectTiming.mcuLayoutMs ?? connectTiming.lastLayoutMs ?? connectTiming.firstLayoutMs ?? '—'} ms)
                        </div>
                        <div className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 3 }}>
                            token: {connectTiming.tokenMs ?? '—'}ms · init: {connectTiming.initialDataMs ?? '—'}ms · SSE: {connectTiming.sseOpenMs ?? '—'}ms · MCU: {connectTiming.mcuLayoutMs ?? '—'}ms
                        </div>
                    </div>
                )}
            </div>

            <div style={styles.inspectorActions}>
                {onResyncSSE && (
                    <button
                        type="button"
                        onClick={() => {
                            onResyncSSE();
                            onClose();
                        }}
                        className="ops-btn ops-btn--xs"
                    >
                        <RefreshCw size={11} /> Đồng bộ lại SSE
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => {
                        onEditConnection();
                        onClose();
                    }}
                    className="ops-btn ops-btn--xs"
                >
                    <Settings2 size={11} /> Sửa kết nối
                </button>
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        onReleaseToken();
                    }}
                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                    style={{ marginLeft: 'auto' }}
                >
                    <LogOut size={11} /> Ngắt phiên
                </button>
            </div>
        </div>
    );
};

export const ConnectionInspectorPopover = memo(ConnectionInspectorPopoverComponent);

const styles: Record<string, CSSProperties> = {
    inspectorPopover: {
        position: 'absolute',
        left: 0,
        top: 'calc(100% + 6px)',
        width: 340,
        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
        maxHeight: 'calc(75vh / var(--ui-zoom, 1))',
        overflowY: 'auto',
        padding: 12,
        zIndex: Z_INDEX.popover,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    inspectorHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        paddingBottom: 8,
        borderBottom: '1px solid var(--border-subtle)',
    },
    inspectorGrid: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    kvRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        fontSize: 11.5,
    },
    kvLabel: { color: 'var(--text-muted)', flexShrink: 0 },
    kvVal: { color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' },
    kvCopyWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        minWidth: 0,
        maxWidth: 210,
    },
    kvMonoCut: {
        fontSize: 11,
        color: 'var(--text-secondary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    timingBox: {
        marginTop: 4,
        padding: '7px 9px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
    },
    inspectorActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        paddingTop: 8,
        borderTop: '1px solid var(--border-subtle)',
    },
};
