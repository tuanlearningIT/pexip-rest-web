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
    PhoneOff,
    Play,
    Radio,
    Rows2,
    SlidersHorizontal,
    Square,
    Trash2,
    UserPlus,
} from 'lucide-react';
import type { ConferenceRecordingState } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Z_INDEX } from '@/styles/zIndex';
import type { ConferenceStatusState } from '@/types/pexip';

export type WorkspaceMode = 'list' | 'balanced' | 'stage';

interface RoomCommandStripProps {
    isConnected: boolean;
    isStandby?: boolean;
    isRoomActiveOnCluster?: boolean;
    isConnecting?: boolean;
    isEnding?: boolean;
    canControl: boolean;
    busy: boolean;
    conferenceStatus: ConferenceStatusState;
    recording: ConferenceRecordingState | null;
    backendOnline: boolean;
    recorderEnabled: boolean;
    workspaceMode?: WorkspaceMode;
    stageLayoutPickerSlot?: ReactNode;
    isSyncingMcu?: boolean;
    liveMonitorActive?: boolean;
    onSyncMcuLayout?: () => void;
    pinnedCount?: number;
    onClearSpotlights?: () => void;
    onOpenInvite: () => void;
    onToggleLock: (lock: boolean) => void;
    onToggleMuteGuests: (mute: boolean) => void;
    onStartRecording: () => void;
    onStopRecording: () => void;
    onEndConference: () => void;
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
    canControl,
    busy,
    conferenceStatus,
    recording,
    backendOnline,
    recorderEnabled,
    workspaceMode = 'balanced',
    stageLayoutPickerSlot,
    isSyncingMcu = false,
    liveMonitorActive = false,
    onSyncMcuLayout,
    pinnedCount = 0,
    onClearSpotlights,
    onOpenInvite,
    onToggleLock,
    onToggleMuteGuests,
    onStartRecording,
    onStopRecording,
    onEndConference,
    onChangeWorkspaceMode,
    onEditConnection,
    onStartRoom,
}) => {
    const [confirmEnd, setConfirmEnd] = useState(false);
    const [confirmClearPins, setConfirmClearPins] = useState(false);
    const [modeMenuOpen, setModeMenuOpen] = useState(false);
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

    const isLocked = Boolean(conferenceStatus.locked);
    const guestsMuted = Boolean(conferenceStatus.guestsMuted);
    const isRecActive = Boolean(recording);

    return (
        <div
            className="ops-cmd-strip relative flex items-center justify-end gap-1.5 px-2 h-[32px] border-b border-[var(--border-default)] bg-[var(--surface-sub)] shrink-0 flex-nowrap overflow-visible"
            style={{ zIndex: Z_INDEX.bar }}
        >
            <div className="flex items-center gap-1 shrink-0 flex-nowrap">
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
                        ) : (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={onStartRoom}
                                className="ops-btn ops-btn--sm ops-btn--success"
                                title="Kết nối vào phiên điều hành phòng họp"
                            >
                                <Play size={12} />
                                <span className="ops-cmd-label">Kết nối</span>
                            </button>
                        )}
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

                        <div className="ops-divider-v" />
                    </>
                )}

                {stageLayoutPickerSlot && (
                    <div className="inline-flex items-center gap-1 shrink-0">
                        {stageLayoutPickerSlot}
                        {onSyncMcuLayout && (
                            <button
                                type="button"
                                disabled={isSyncingMcu || liveMonitorActive}
                                onClick={onSyncMcuLayout}
                                className="ops-btn ops-btn--sm rmx-sync-mcu-btn"
                                title={
                                    liveMonitorActive
                                        ? 'Live Monitor đang bật — vị trí đang đồng bộ trực tiếp từ MCU'
                                        : 'Đồng bộ vị trí thật từ MCU (1-shot, tự ngắt WebRTC ngay)'
                                }
                            >
                                <Radio size={12} />
                                <span className="ops-cmd-label">
                                    {isSyncingMcu ? 'Đang đồng bộ...' : 'Đồng bộ MCU'}
                                </span>
                            </button>
                        )}
                        {isConnected && canControl && pinnedCount > 0 && onClearSpotlights && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmClearPins(true)}
                                className="ops-btn ops-btn--sm ops-btn--red-soft"
                                title="Bỏ ghim toàn bộ ô để hệ thống tự động sắp xếp"
                                aria-label={`Bỏ ghim ${pinnedCount} ô`}
                            >
                                <Trash2 size={12} />
                                <span className="ops-cmd-label">Bỏ ghim ({pinnedCount})</span>
                            </button>
                        )}
                        <div className="ops-divider-v" />
                    </div>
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
            </div>

            {showConfirmEnd && (
                <ConfirmDialog
                    title="Kết thúc cuộc họp"
                    message="Ngắt toàn bộ điểm cầu và kết thúc cuộc họp đang diễn ra? Thao tác này sẽ đóng phiên họp của tất cả thành viên."
                    confirmLabel="Kết thúc cuộc họp"
                    danger
                    onConfirm={() => {
                        setConfirmEnd(false);
                        onEndConference();
                    }}
                    onCancel={() => setConfirmEnd(false)}
                />
            )}

            {confirmClearPins && onClearSpotlights && (
                <ConfirmDialog
                    title={pinnedCount === 1 ? 'Bỏ ghim ô bố cục' : 'Bỏ ghim tất cả các ô'}
                    message={
                        pinnedCount === 1
                            ? 'Bạn có chắc muốn bỏ ghim ô đang cố định để hệ thống tự động sắp xếp lại bố cục?'
                            : `Bạn có chắc muốn bỏ ghim tất cả ${pinnedCount} ô đang cố định & Spotlight để hệ thống tự động sắp xếp lại bố cục?`
                    }
                    confirmLabel={pinnedCount === 1 ? 'Bỏ ghim' : 'Bỏ ghim tất cả'}
                    danger
                    onConfirm={() => {
                        setConfirmClearPins(false);
                        onClearSpotlights();
                    }}
                    onCancel={() => setConfirmClearPins(false)}
                />
            )}
        </div>
    );
};

export const RoomCommandStrip = memo(RoomCommandStripComponent);
