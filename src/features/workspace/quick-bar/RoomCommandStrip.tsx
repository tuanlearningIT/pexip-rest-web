import { memo, useEffect, useRef, useState, type CSSProperties, type FC, type ReactNode } from 'react';
import {
    CircleDot,
    LayoutTemplate,
    Loader2,
    Lock,
    LockOpen,
    Mic,
    MicOff,
    PanelRight,
    PhoneOff,
    Play,
    SlidersHorizontal,
    Square,
    UserPlus,
} from 'lucide-react';
import type { ConferenceRecordingState } from '@contracts/cluster';
import type { LayoutGeometry } from '@/types/layout';
import type {
    ConferenceStatusState,
    ConnectTimingMetrics,
    ParticipantSyncState,
} from '@/types/pexip';
import { ConnectionInspectorPopover } from './ConnectionInspectorPopover';
import { SmartLayoutPicker } from './SmartLayoutPicker';

interface RoomCommandStripProps {
    isConnected: boolean;
    isStandby?: boolean;
    isRoomActiveOnCluster?: boolean;
    isConnecting?: boolean;
    leftTabsSlot: ReactNode;
    inspectorOpen: boolean;
    onCloseInspector: () => void;
    canControl: boolean;
    busy: boolean;
    conferenceAlias: string;
    nodeLabel: string;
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
    layoutGeometries?: Record<string, LayoutGeometry>;
    conferenceStatus: ConferenceStatusState;
    recording: ConferenceRecordingState | null;
    backendOnline: boolean;
    recorderEnabled: boolean;
    rightPanelOpen: boolean;
    stageVisible?: boolean;
    liveMonitorStatus: 'idle' | 'connecting' | 'live' | 'error';
    onSelectLayout: (layout: string) => void;
    onOpenInvite: () => void;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onStartRecording: () => void;
    onStopRecording: () => void;
    onEndConference: () => void;
    onToggleRightPanel: () => void;
    onToggleStage?: () => void;
    onResyncSSE?: () => void;
    onEditConnection: () => void;
    onReleaseToken: () => void;
    onStartRoom?: () => void;
}

const RoomCommandStripComponent: FC<RoomCommandStripProps> = ({
    isConnected,
    isStandby = false,
    isRoomActiveOnCluster = false,
    isConnecting = false,
    leftTabsSlot,
    inspectorOpen,
    onCloseInspector,
    canControl,
    busy,
    conferenceAlias,
    nodeLabel,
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
    layoutGeometries,
    conferenceStatus,
    recording,
    backendOnline,
    recorderEnabled,
    rightPanelOpen,
    stageVisible = true,
    liveMonitorStatus,
    onSelectLayout,
    onOpenInvite,
    onToggleLock,
    onToggleMuteGuests,
    onStartRecording,
    onStopRecording,
    onEndConference,
    onToggleRightPanel,
    onToggleStage,
    onResyncSSE,
    onEditConnection,
    onReleaseToken,
    onStartRoom,
}) => {
    const [confirmEnd, setConfirmEnd] = useState(false);
    const inspectorRef = useRef<HTMLDivElement | null>(null);
    const confirmEndRef = useRef<HTMLSpanElement | null>(null);
    const showConfirmEnd = confirmEnd && isConnected && canControl;

    useEffect(() => {
        if (!inspectorOpen) return;
        const onDocClick = (e: MouseEvent) => {
            if (
                inspectorRef.current &&
                e.target instanceof Node &&
                !inspectorRef.current.contains(e.target)
            ) {
                onCloseInspector();
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onCloseInspector();
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [inspectorOpen, onCloseInspector]);

    useEffect(() => {
        if (!showConfirmEnd) return;
        const onDocClick = (e: MouseEvent) => {
            if (
                confirmEndRef.current &&
                e.target instanceof Node &&
                !confirmEndRef.current.contains(e.target)
            ) {
                setConfirmEnd(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setConfirmEnd(false);
        };
        const timer = window.setTimeout(() => setConfirmEnd(false), 6000);
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [showConfirmEnd]);

    const isLocked = Boolean(conferenceStatus.locked);
    const guestsMuted = Boolean(conferenceStatus.guestsMuted);
    const isRecActive = Boolean(recording);

    return (
        <div style={styles.strip}>
            {/* Trái: Gộp Tab phòng họp + Popover Chi tiết phiên kết nối */}
            <div ref={inspectorRef} style={styles.leftTabsZone}>
                {leftTabsSlot}

                {isConnected && inspectorOpen && (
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
                        onClose={onCloseInspector}
                    />
                )}
            </div>

            {/* Phải: Hành động cốt lõi & Bố cục */}
            <div style={styles.actionsZone}>
                {!isConnected && isStandby && onStartRoom && (
                    <>
                        <button
                            type="button"
                            disabled={busy || isConnecting}
                            onClick={onStartRoom}
                            className="ops-btn ops-btn--sm ops-btn--success"
                            title={
                                isRoomActiveOnCluster
                                    ? 'Phòng đang hoạt động — bấm để vào điều hành'
                                    : 'Bật phòng họp và kết nối điều hành'
                            }
                        >
                            {isConnecting ? (
                                <Loader2 size={12} className="ops-spin" />
                            ) : (
                                <Play size={12} />
                            )}
                            <span>
                                {isConnecting
                                    ? isRoomActiveOnCluster
                                        ? 'Đang vào phòng...'
                                        : 'Đang bật phòng...'
                                    : isRoomActiveOnCluster
                                        ? 'Vào điều hành'
                                        : 'Bật phòng'}
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={onEditConnection}
                            className="ops-icon-btn"
                            title="Chỉnh thông số kết nối (Node IP, PIN, Tên hiển thị)"
                        >
                            <SlidersHorizontal size={13} />
                        </button>
                    </>
                )}

                {isConnected && canControl && (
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

                        {!showConfirmEnd ? (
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
                            <span ref={confirmEndRef} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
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

                        <div className="ops-divider-v" />

                        {!stageVisible && (
                            <SmartLayoutPicker
                                busy={busy}
                                currentLayout={currentLayout}
                                quickLayouts={quickLayouts}
                                layoutGeometries={layoutGeometries}
                                onSelectLayout={onSelectLayout}
                            />
                        )}
                    </>
                )}

                {(isConnected || isStandby) && onToggleStage && (
                    <button
                        type="button"
                        onClick={onToggleStage}
                        className={`ops-icon-btn ${stageVisible ? 'ops-icon-btn--active' : ''}`}
                        title={stageVisible ? 'Thu gọn Sơ đồ Sân khấu SVG' : 'Hiển thị lại Sơ đồ Sân khấu SVG'}
                    >
                        <LayoutTemplate size={14} />
                    </button>
                )}

                <button
                    type="button"
                    onClick={onToggleRightPanel}
                    className={`ops-icon-btn ${rightPanelOpen ? 'ops-icon-btn--active' : ''}`}
                    style={{ position: 'relative' }}
                    title={rightPanelOpen ? 'Ẩn màn hình Giám sát & Danh bạ' : 'Mở màn hình Giám sát & Danh bạ'}
                >
                    <PanelRight size={14} />
                    {isConnected && liveMonitorStatus !== 'idle' && (
                        <span
                            aria-hidden="true"
                            className={
                                liveMonitorStatus === 'error'
                                    ? 'ops-dot ops-dot--sm ops-dot--error'
                                    : liveMonitorStatus === 'connecting'
                                        ? 'ops-dot ops-dot--sm ops-dot--connecting'
                                        : 'ops-dot ops-dot--sm ops-dot--connected'
                            }
                            style={styles.livePipDot}
                        />
                    )}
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
        columnGap: 8,
        rowGap: 4,
        padding: '4px 10px',
        minHeight: 'var(--cmdbar-h)',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-panel)',
        flexShrink: 0,
        flexWrap: 'wrap',
    },
    leftTabsZone: {
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        minWidth: 0,
        flexShrink: 1,
    },
    actionsZone: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        marginLeft: 'auto',
        flexWrap: 'wrap',
    },
    livePipDot: {
        position: 'absolute',
        top: 3,
        right: 3,
    },
};
