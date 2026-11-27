import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    ChevronDown,
    CircleDot,
    Lock,
    LockOpen,
    Mic,
    MicOff,
    PanelRight,
    PhoneOff,
    Square,
    UserPlus,
} from 'lucide-react';
import type { ConferenceRecordingState } from '@contracts/cluster';
import type {
    ConferenceStatusState,
    ConnectTimingMetrics,
    ParticipantSyncState,
} from '@/types/pexip';
import { ConnectionInspectorPopover } from './ConnectionInspectorPopover';
import { SmartLayoutPicker } from './SmartLayoutPicker';

interface RoomCommandStripProps {
    canControl: boolean;
    busy: boolean;
    conferenceAlias: string;
    roomLabel?: string;
    nodeLabel: string;
    role: string;
    selfUuid: string;
    token: string;
    sseConnected: boolean;
    sseRetryCount?: number;
    syncState?: ParticipantSyncState;
    connectTiming?: ConnectTimingMetrics | null;
    lastLayoutSource?: string;
    lastLayoutAt?: string;
    currentLayout: string;
    quickLayouts: string[];
    conferenceStatus: ConferenceStatusState;
    recording: ConferenceRecordingState | null;
    backendOnline: boolean;
    recorderEnabled: boolean;
    rightPanelOpen: boolean;
    liveMonitorActive: boolean;
    onSelectLayout: (layout: string) => void;
    onOpenInvite: () => void;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onStartRecording: () => void;
    onStopRecording: () => void;
    onEndConference: () => void;
    onToggleRightPanel: () => void;
    onResyncSSE?: () => void;
    onEditConnection: () => void;
    onReleaseToken: () => void;
}

const RoomCommandStripComponent: FC<RoomCommandStripProps> = ({
    canControl,
    busy,
    conferenceAlias,
    roomLabel,
    nodeLabel,
    role,
    selfUuid,
    token,
    sseConnected,
    sseRetryCount = 0,
    syncState,
    connectTiming,
    lastLayoutSource,
    lastLayoutAt,
    currentLayout,
    quickLayouts,
    conferenceStatus,
    recording,
    backendOnline,
    recorderEnabled,
    rightPanelOpen,
    liveMonitorActive,
    onSelectLayout,
    onOpenInvite,
    onToggleLock,
    onToggleMuteGuests,
    onStartRecording,
    onStopRecording,
    onEndConference,
    onToggleRightPanel,
    onResyncSSE,
    onEditConnection,
    onReleaseToken,
}) => {
    const [inspectorOpen, setInspectorOpen] = useState(false);
    const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
    const [confirmEnd, setConfirmEnd] = useState(false);

    const inspectorRef = useRef<HTMLDivElement | null>(null);
    const layoutRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!inspectorOpen && !layoutMenuOpen) return;
        const onDocClick = (e: MouseEvent) => {
            const target = e.target as Node;
            if (inspectorOpen && inspectorRef.current && !inspectorRef.current.contains(target)) {
                setInspectorOpen(false);
            }
            if (layoutMenuOpen && layoutRef.current && !layoutRef.current.contains(target)) {
                setLayoutMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, [inspectorOpen, layoutMenuOpen]);

    const closeInspector = useCallback(() => setInspectorOpen(false), []);
    const toggleLayoutMenu = useCallback(() => setLayoutMenuOpen((v) => !v), []);
    const closeLayoutMenu = useCallback(() => setLayoutMenuOpen(false), []);

    const isLocked = Boolean(conferenceStatus.locked);
    const guestsMuted = Boolean(conferenceStatus.guestsMuted);
    const isRecActive = Boolean(recording);

    return (
        <div style={styles.strip}>
            {/* Trái: Pill Trạng thái Kết nối + Popover Thông số kỹ thuật */}
            <div ref={inspectorRef} style={{ position: 'relative', flexShrink: 0 }}>
                <button
                    type="button"
                    onClick={() => setInspectorOpen((v) => !v)}
                    style={{
                        ...styles.statusTrigger,
                        borderColor: inspectorOpen
                            ? 'var(--badge-sky-border)'
                            : sseConnected
                                ? 'var(--badge-emerald-border)'
                                : 'var(--badge-amber-border)',
                    }}
                    title="Bấm xem thông số kỹ thuật (UUID, Token, Timing, Re-sync, Ngắt kết nối)"
                >
                    <span
                        className={sseConnected ? 'ops-live-dot' : undefined}
                        style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            backgroundColor: sseConnected ? 'var(--status-success)' : 'var(--status-warning)',
                            flexShrink: 0,
                        }}
                    />
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        {roomLabel || conferenceAlias}
                    </span>
                    <span className="ops-mono" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                        {nodeLabel}
                    </span>
                    <span
                        className={`ops-badge ${role === 'HOST' ? 'ops-badge--amber' : ''}`}
                        style={{ padding: '0 5px', fontSize: 10 }}
                    >
                        {role || 'HOST'}
                    </span>
                    <ChevronDown size={11} color="var(--text-dim)" />
                </button>

                {inspectorOpen && (
                    <ConnectionInspectorPopover
                        conferenceAlias={conferenceAlias}
                        nodeLabel={nodeLabel}
                        selfUuid={selfUuid}
                        token={token}
                        sseConnected={sseConnected}
                        sseRetryCount={sseRetryCount}
                        syncState={syncState}
                        connectTiming={connectTiming}
                        lastLayoutSource={lastLayoutSource}
                        lastLayoutAt={lastLayoutAt}
                        onResyncSSE={onResyncSSE}
                        onEditConnection={onEditConnection}
                        onReleaseToken={onReleaseToken}
                        onClose={closeInspector}
                    />
                )}
            </div>

            {/* Giữa: Smart Layout Picker (5 nút chính + Dropdown "Khác") */}
            {canControl && (
                <>
                    <div className="ops-divider-v" />
                    <div ref={layoutRef} style={styles.layoutZone}>
                        <SmartLayoutPicker
                            busy={busy}
                            currentLayout={currentLayout}
                            quickLayouts={quickLayouts}
                            menuOpen={layoutMenuOpen}
                            onToggleMenu={toggleLayoutMenu}
                            onCloseMenu={closeLayoutMenu}
                            onSelectLayout={onSelectLayout}
                        />
                    </div>
                </>
            )}

            {/* Phải: Hành động cốt lõi */}
            <div style={styles.actionsZone}>
                {canControl && (
                    <>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onOpenInvite}
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            title="Mời điểm cầu (Ctrl+I)"
                        >
                            <UserPlus size={12} /> Mời
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleLock(!isLocked)}
                            className={`ops-btn ops-btn--sm ${isLocked ? 'ops-btn--amber' : ''}`}
                            title={isLocked ? 'Phòng đang khóa — bấm để mở khóa' : 'Khóa phòng họp'}
                        >
                            {isLocked ? <Lock size={12} /> : <LockOpen size={12} />}
                            <span>{isLocked ? 'Đã khóa' : 'Khóa'}</span>
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleMuteGuests(!guestsMuted)}
                            className={`ops-btn ops-btn--sm ${guestsMuted ? 'ops-btn--amber' : ''}`}
                            title={guestsMuted ? 'Đang tắt tiếng tất cả Guest — bấm để mở lại' : 'Tắt tiếng tất cả Guest'}
                        >
                            {guestsMuted ? <MicOff size={12} /> : <Mic size={12} />}
                            <span>{guestsMuted ? 'Mở khách' : 'Tắt khách'}</span>
                        </button>

                        {backendOnline && (
                            <button
                                type="button"
                                disabled={busy || (!isRecActive && !recorderEnabled)}
                                onClick={isRecActive ? onStopRecording : onStartRecording}
                                className={`ops-btn ops-btn--sm ${isRecActive ? 'ops-btn--danger' : ''}`}
                                title={
                                    !recorderEnabled && !isRecActive
                                        ? 'Chưa cấu hình RECORDER_URL / RECORDER_API_TOKEN'
                                        : isRecActive
                                            ? 'Dừng ghi hình Dual-Stream & chốt MP4'
                                            : 'Bắt đầu ghi hình Dual-Stream'
                                }
                            >
                                {isRecActive ? (
                                    <>
                                        <Square size={10} />
                                        <span>
                                            {recording?.status === 'starting'
                                                ? 'Đang gọi REC...'
                                                : recording?.status === 'reconnecting'
                                                    ? 'REC nối lại...'
                                                    : 'Dừng REC'}
                                            {recording?.hasSlides ? ' +Slide' : ''}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <CircleDot size={12} color="var(--status-danger)" />
                                        <span>REC</span>
                                    </>
                                )}
                            </button>
                        )}

                        {!confirmEnd ? (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmEnd(true)}
                                className="ops-btn ops-btn--sm ops-btn--red-soft"
                                title="Ngắt toàn bộ điểm cầu & kết thúc cuộc họp"
                            >
                                <PhoneOff size={12} /> Kết thúc
                            </button>
                        ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        setConfirmEnd(false);
                                        onEndConference();
                                    }}
                                    className="ops-btn ops-btn--sm ops-btn--danger"
                                >
                                    Xác nhận ngắt
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmEnd(false)}
                                    className="ops-btn ops-btn--sm"
                                >
                                    Hủy
                                </button>
                            </span>
                        )}
                    </>
                )}

                <button
                    type="button"
                    onClick={onToggleRightPanel}
                    className={`ops-icon-btn ${rightPanelOpen ? 'ops-icon-btn--active' : ''}`}
                    style={{ position: 'relative' }}
                    title={rightPanelOpen ? 'Ẩn màn hình Giám sát & Danh bạ' : 'Mở màn hình Giám sát & Danh bạ'}
                >
                    <PanelRight size={14} />
                    {liveMonitorActive && <span style={styles.livePipDot} />}
                </button>
            </div>
        </div>
    );
};

export const RoomCommandStrip = memo(RoomCommandStripComponent);

const styles: Record<string, CSSProperties> = {
    strip: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '6px 14px',
        minHeight: 'var(--command-strip-h)',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-panel)',
        flexShrink: 0,
        flexWrap: 'wrap',
    },
    statusTrigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: 'var(--ctrl-sm)',
        padding: '0 9px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        fontSize: 'var(--text-sm)',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
    },
    layoutZone: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
    },
    actionsZone: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        marginLeft: 'auto',
        flexWrap: 'wrap',
    },
    livePipDot: {
        position: 'absolute',
        top: 3,
        right: 3,
        width: 6,
        height: 6,
        borderRadius: '50%',
        backgroundColor: 'var(--status-success)',
    },
};
