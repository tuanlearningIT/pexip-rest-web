import { memo, useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import {
    Check,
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
import type { ConferenceStatusState } from '@/types/pexip';

export type WorkspaceMode = 'list' | 'balanced' | 'stage';

interface RoomCommandStripProps {
    isConnected: boolean;
    isStandby?: boolean;
    isRoomActiveOnCluster?: boolean;
    isConnecting?: boolean;
    isEnding?: boolean;
    leftTabsSlot: ReactNode;
    canControl: boolean;
    busy: boolean;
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
    onEditConnection: () => void;
    onStartRoom?: () => void;
}

const RoomCommandStripComponent: FC<RoomCommandStripProps> = ({
    isConnected,
    isStandby = false,
    isRoomActiveOnCluster = false,
    isConnecting = false,
    isEnding = false,
    leftTabsSlot,
    canControl,
    busy,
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
    onEditConnection,
    onStartRoom,
}) => {
    const [confirmEnd, setConfirmEnd] = useState(false);
    const [modeMenuOpen, setModeMenuOpen] = useState(false);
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
        <div
            className="ops-cmd-strip relative flex items-end justify-between gap-x-2 gap-y-1 px-2 pt-1 pb-0 min-h-[var(--cmdbar-h)] border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] shrink-0 flex-wrap"
            style={{ zIndex: Z_INDEX.bar }}
        >
            {/* Trái: Tab phòng họp */}
            <div className="relative flex items-end min-w-0 flex-[1_1_200px]">
                {leftTabsSlot}
            </div>

            {/* Phải: Hành động cốt lõi & Bố cục */}
            <div className="flex items-center gap-1 ml-auto shrink-0 flex-nowrap pb-1">
                {!isEnding && !isConnected && isStandby && onStartRoom && (
                    <>
                        {!isRoomActiveOnCluster ? (
                            <button
                                type="button"
                                disabled={busy || isConnecting}
                                onClick={onStartRoom}
                                className="ops-btn ops-btn--sm ops-btn--success"
                                title="Bật phòng họp và kết nối điều hành"
                            >
                                {isConnecting ? (
                                    <Loader2 size={12} className="ops-spin" />
                                ) : (
                                    <Play size={12} />
                                )}
                                <span className="ops-cmd-label">{isConnecting ? 'Đang bật phòng...' : 'Bật phòng'}</span>
                            </button>
                        ) : isConnecting ? (
                            <span
                                className="ops-badge ops-badge--sky"
                                style={{ height: 'var(--ctrl-sm)', padding: '0 8px', gap: 5 }}
                            >
                                <Loader2 size={12} className="ops-spin" />
                                <span className="ops-cmd-label">Đang kết nối...</span>
                            </span>
                        ) : null}
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onEditConnection}
                            className="ops-icon-btn"
                            title="Chỉnh thông số kết nối (Node IP, PIN, Tên hiển thị)"
                            aria-label="Chỉnh thông số kết nối"
                        >
                            <SlidersHorizontal size={14} />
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
                            aria-label="Mời điểm cầu"
                        >
                            <UserPlus size={12} /> <span className="ops-cmd-label">Mời</span>
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleLock(!isLocked)}
                            className={`ops-btn ops-btn--sm ${isLocked ? 'ops-btn--amber' : ''}`}
                            title={isLocked ? 'Phòng đang khóa — bấm để mở khóa' : 'Khóa phòng họp'}
                            aria-label={isLocked ? 'Mở khóa phòng họp' : 'Khóa phòng họp'}
                        >
                            {isLocked ? <Lock size={12} /> : <LockOpen size={12} />}
                            <span className="ops-cmd-label">{isLocked ? 'Đã khóa' : 'Khóa'}</span>
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleMuteGuests(!guestsMuted)}
                            className={`ops-btn ops-btn--sm ${guestsMuted ? 'ops-btn--amber' : ''}`}
                            title={guestsMuted ? 'Đang tắt tiếng tất cả Guest — bấm để mở lại' : 'Tắt tiếng tất cả Guest'}
                            aria-label={guestsMuted ? 'Mở tiếng tất cả Guest' : 'Tắt tiếng tất cả Guest'}
                        >
                            {guestsMuted ? <MicOff size={12} /> : <Mic size={12} />}
                            <span className="ops-cmd-label">{guestsMuted ? 'Mở khách' : 'Tắt khách'}</span>
                        </button>

                        {backendOnline && (
                            <button
                                type="button"
                                disabled={busy || (!isRecActive && !recorderEnabled)}
                                onClick={isRecActive ? onStopRecording : onStartRecording}
                                className={`ops-btn ops-btn--sm ${isRecActive ? 'ops-btn--danger' : ''}`}
                                aria-label={isRecActive ? 'Dừng ghi hình' : 'Bắt đầu ghi hình REC'}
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
                                        <span className="ops-cmd-label">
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
                                        <span className="ops-cmd-label">REC</span>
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
                                aria-label="Kết thúc cuộc họp"
                            >
                                <PhoneOff size={12} /> <span className="ops-cmd-label">Kết thúc</span>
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
                                    className="ops-btn ops-btn--sm ops-btn--danger whitespace-nowrap"
                                >
                                    Xác nhận
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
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
                            disabled={busy}
                            className="ops-icon-btn"
                            aria-haspopup="menu"
                            aria-expanded={modeMenuOpen && !busy && !isEnding}
                            aria-label="Chế độ hiển thị phòng họp"
                            onClick={() => {
                                if (!busy && !isEnding) setModeMenuOpen((v) => !v);
                            }}
                            title={`Chế độ hiển thị: ${workspaceMode === 'list'
                                ? 'Danh sách'
                                : workspaceMode === 'stage'
                                    ? 'Sân khấu'
                                    : 'Cân bằng'
                                }`}
                        >
                            {workspaceMode === 'list' ? (
                                <List size={14} />
                            ) : workspaceMode === 'stage' ? (
                                <LayoutTemplate size={14} />
                            ) : (
                                <Rows2 size={14} />
                            )}
                        </button>

                        {modeMenuOpen && !busy && !isEnding && (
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
                    disabled={busy}
                    onClick={onToggleRightPanel}
                    className={`ops-icon-btn ${rightPanelOpen ? 'ops-icon-btn--active' : ''}`}
                    style={{ position: 'relative' }}
                    title={rightPanelOpen ? 'Ẩn màn hình Giám sát & Danh bạ' : 'Mở màn hình Giám sát & Danh bạ'}
                    aria-label={rightPanelOpen ? 'Ẩn màn hình Giám sát & Danh bạ' : 'Mở màn hình Giám sát & Danh bạ'}
                >
                    <PanelRight size={14} aria-hidden="true" />
                    {isConnected && liveMonitorStatus !== 'idle' && (
                        <span
                            aria-hidden="true"
                            className={`absolute top-[3px] right-[3px] ${liveMonitorStatus === 'error'
                                ? 'ops-dot ops-dot--sm ops-dot--error'
                                : liveMonitorStatus === 'connecting'
                                    ? 'ops-dot ops-dot--sm ops-dot--connecting'
                                    : 'ops-dot ops-dot--sm ops-dot--connected'
                                }`}
                        />
                    )}
                </button>
            </div>
        </div>
    );
};

export const RoomCommandStrip = memo(RoomCommandStripComponent);
