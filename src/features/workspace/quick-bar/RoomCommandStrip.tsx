import { memo, useEffect, useRef, useState, type CSSProperties, type FC, type ReactNode } from 'react';
import {
    Check,
    ChevronDown,
    CircleDot,
    LayoutTemplate,
    List,
    Loader2,
    Lock,
    LockOpen,
    Mic,
    MicOff,
    PanelRight,
    PhoneOff,
    Play,
    Rows2,
    SlidersHorizontal,
    Square,
    UserPlus,
} from 'lucide-react';
import type { ConferenceRecordingState } from '@contracts/cluster';
import { Z_INDEX } from '@/styles/zIndex';
import type {
    ConferenceStatusState,
    ConnectTimingMetrics,
    ParticipantSyncState,
} from '@/types/pexip';
import { ConnectionInspectorPopover } from './ConnectionInspectorPopover';

export type WorkspaceMode = 'list' | 'balanced' | 'stage';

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
    conferenceStatus: ConferenceStatusState;
    recording: ConferenceRecordingState | null;
    backendOnline: boolean;
    recorderEnabled: boolean;
    rightPanelOpen: boolean;
    workspaceMode?: WorkspaceMode;
    liveMonitorStatus: 'idle' | 'connecting' | 'live' | 'error';
    onOpenInvite: () => void;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onStartRecording: () => void;
    onStopRecording: () => void;
    onEndConference: () => void;
    onToggleRightPanel: () => void;
    onChangeWorkspaceMode?: (mode: WorkspaceMode) => void;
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
    conferenceStatus,
    recording,
    backendOnline,
    recorderEnabled,
    rightPanelOpen,
    workspaceMode = 'balanced',
    liveMonitorStatus,
    onOpenInvite,
    onToggleLock,
    onToggleMuteGuests,
    onStartRecording,
    onStopRecording,
    onEndConference,
    onToggleRightPanel,
    onChangeWorkspaceMode,
    onResyncSSE,
    onEditConnection,
    onReleaseToken,
    onStartRoom,
}) => {
    const [confirmEnd, setConfirmEnd] = useState(false);
    const [modeMenuOpen, setModeMenuOpen] = useState(false);
    const inspectorRef = useRef<HTMLDivElement | null>(null);
    const confirmEndRef = useRef<HTMLSpanElement | null>(null);
    const modeMenuRef = useRef<HTMLDivElement | null>(null);
    const showConfirmEnd = confirmEnd && isConnected && canControl;

    useEffect(() => {
        if (!modeMenuOpen) return;
        const onDocClick = (e: MouseEvent) => {
            if (
                modeMenuRef.current &&
                e.target instanceof Node &&
                !modeMenuRef.current.contains(e.target)
            ) {
                setModeMenuOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setModeMenuOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [modeMenuOpen]);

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
                    </>
                )}

                {(isConnected || isStandby) && onChangeWorkspaceMode && (
                    <div ref={modeMenuRef} style={{ position: 'relative' }}>
                        <button
                            type="button"
                            className="ops-btn ops-btn--sm"
                            aria-haspopup="menu"
                            aria-expanded={modeMenuOpen}
                            onClick={() => setModeMenuOpen((v) => !v)}
                            title="Chế độ hiển thị phòng họp"
                        >
                            {workspaceMode === 'list' ? (
                                <List size={12} />
                            ) : workspaceMode === 'stage' ? (
                                <LayoutTemplate size={12} />
                            ) : (
                                <Rows2 size={12} />
                            )}
                            <span>
                                {workspaceMode === 'list'
                                    ? 'Danh sách'
                                    : workspaceMode === 'stage'
                                        ? 'Sân khấu'
                                        : 'Cân bằng'}
                            </span>
                            <ChevronDown size={11} style={{ opacity: 0.7 }} />
                        </button>

                        {modeMenuOpen && (
                            <div
                                role="menu"
                                className="ops-panel ops-popover"
                                style={{
                                    position: 'absolute',
                                    top: 'calc(100% + 4px)',
                                    right: 0,
                                    minWidth: 205,
                                    padding: 4,
                                    zIndex: Z_INDEX.popover,
                                    boxShadow: 'var(--shadow-popover)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 2,
                                }}
                            >
                                {(
                                    [
                                        {
                                            id: 'list',
                                            label: 'Danh sách',
                                            desc: 'Thu gọn sân khấu thành 1 dòng',
                                            icon: List,
                                        },
                                        {
                                            id: 'balanced',
                                            label: 'Cân bằng',
                                            desc: 'Sân khấu + Bảng điểm cầu',
                                            icon: Rows2,
                                        },
                                        {
                                            id: 'stage',
                                            label: 'Sân khấu',
                                            desc: 'Mở rộng toàn bộ sân khấu',
                                            icon: LayoutTemplate,
                                        },
                                    ] as const
                                ).map(({ id, label, desc, icon: Icon }) => {
                                    const active = workspaceMode === id;
                                    return (
                                        <button
                                            key={id}
                                            type="button"
                                            role="menuitemradio"
                                            aria-checked={active}
                                            className={`ops-btn ops-btn--sm${active ? ' ops-btn--sky-soft' : ' ops-btn--ghost'}`}
                                            style={{
                                                border: 'none',
                                                justifyContent: 'space-between',
                                                height: 'auto',
                                                padding: '5px 8px',
                                                textAlign: 'left',
                                            }}
                                            onClick={() => {
                                                onChangeWorkspaceMode(id);
                                                setModeMenuOpen(false);
                                            }}
                                        >
                                            <span
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 7,
                                                    minWidth: 0,
                                                }}
                                            >
                                                <Icon size={13} style={{ flexShrink: 0 }} />
                                                <span
                                                    style={{
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        lineHeight: 1.25,
                                                    }}
                                                >
                                                    <span style={{ fontSize: 12, fontWeight: 600 }}>
                                                        {label}
                                                    </span>
                                                    <span
                                                        style={{
                                                            fontSize: 10.5,
                                                            fontWeight: 400,
                                                            color: 'var(--text-muted)',
                                                        }}
                                                    >
                                                        {desc}
                                                    </span>
                                                </span>
                                            </span>
                                            {active && <Check size={12} style={{ flexShrink: 0 }} />}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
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
