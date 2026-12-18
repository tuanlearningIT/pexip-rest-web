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
import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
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
            className="ops-cmd-strip min-h-[var(--cmdbar-h)] bg-[var(--surface-sub)] border-b border-[var(--border-default)] px-2 py-[3px] flex items-center justify-end gap-1.5 flex-wrap shrink-0 overflow-visible"
            style={{ zIndex: Z_INDEX.bar }}
        >
            <div className="flex items-center justify-end gap-1 flex-wrap w-full min-w-0">
                {!isEnding && !isConnected && isStandby && onStartRoom && (
                    <>
                        {!isRoomActiveOnCluster ? (
                            <button
                                type="button"
                                disabled={busy || isConnecting}
                                onClick={onStartRoom}
                                className="ops-btn ops-btn--sm ops-btn--success"
                                title={t('room.startRoomTitle')}
                            >
                                {isConnecting ? (
                                    <Loader2 size={12} className="ops-spin" />
                                ) : (
                                    <Play size={12} />
                                )}
                                <span className="ops-cmd-label">
                                    {isConnecting ? t('room.startingRoomBtn') : t('room.startRoomBtn')}
                                </span>
                            </button>
                        ) : isConnecting ? (
                            <span
                                className="ops-badge ops-badge--sky"
                                style={{ height: 'var(--ctrl-sm)', padding: '0 8px', gap: 5 }}
                            >
                                <Loader2 size={12} className="ops-spin" />
                                <span className="ops-cmd-label">{t('common.connecting')}</span>
                            </span>
                        ) : (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={onStartRoom}
                                className="ops-btn ops-btn--sm ops-btn--success"
                                title={t('room.connectSessionTitle')}
                            >
                                <Play size={12} />
                                <span className="ops-cmd-label">{t('room.connectBtn')}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={busy}
                            onClick={onEditConnection}
                            className="ops-icon-btn"
                            title={t('room.editConnectionTitle')}
                            aria-label={t('room.editConnectionBtn')}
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
                            title={t('room.inviteTitleShortcut')}
                            aria-label={t('room.inviteAria')}
                        >
                            <UserPlus size={12} /> <span className="ops-cmd-label">{t('room.inviteShort')}</span>
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleLock(!isLocked)}
                            className={`ops-btn ops-btn--sm ${isLocked ? 'ops-btn--amber' : ''}`}
                            title={isLocked ? t('room.lockTitleLocked') : t('room.lockTitleOpen')}
                            aria-label={isLocked ? t('room.lockAriaUnlock') : t('room.lockAriaLock')}
                        >
                            {isLocked ? <Lock size={12} /> : <LockOpen size={12} />}
                            <span className="ops-cmd-label">
                                {isLocked ? t('room.lockedBtn') : t('room.lockPinBtn')}
                            </span>
                        </button>

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleMuteGuests(!guestsMuted)}
                            className={`ops-btn ops-btn--sm ${guestsMuted ? 'ops-btn--amber' : ''}`}
                            title={guestsMuted ? t('room.unmuteGuestsTitle') : t('room.muteGuestsTitle')}
                            aria-label={guestsMuted ? t('room.muteGuestsAriaUnmute') : t('room.muteGuestsAriaMute')}
                        >
                            {guestsMuted ? <MicOff size={12} /> : <Mic size={12} />}
                            <span className="ops-cmd-label">
                                {guestsMuted ? t('room.unmuteGuestsShort') : t('room.muteGuestsShort')}
                            </span>
                        </button>

                        {backendOnline && (
                            <button
                                type="button"
                                disabled={busy || (!isRecActive && !recorderEnabled)}
                                onClick={isRecActive ? onStopRecording : onStartRecording}
                                className={`ops-btn ops-btn--sm ${isRecActive ? 'ops-btn--danger' : ''}`}
                                aria-label={isRecActive ? t('room.recStopAria') : t('room.recStartAria')}
                                title={
                                    !recorderEnabled && !isRecActive
                                        ? t('room.recNoTokenTitle')
                                        : isRecActive
                                            ? t('room.stopRecordingTitle')
                                            : t('room.startRecordingTitle')
                                }
                            >
                                {isRecActive ? (
                                    <>
                                        <Square size={10} />
                                        <span className="ops-cmd-label">
                                            {recording?.status === 'starting'
                                                ? t('room.recStarting')
                                                : recording?.status === 'reconnecting'
                                                    ? t('room.recReconnecting')
                                                    : t('room.recordingActiveShort')}
                                            {recording?.hasSlides ? ' +Slide' : ''}
                                        </span>
                                    </>
                                ) : (
                                    <>
                                        <CircleDot size={12} color="var(--status-danger)" />
                                        <span className="ops-cmd-label">{t('room.recordShort')}</span>
                                    </>
                                )}
                            </button>
                        )}

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmEnd(true)}
                            className="ops-btn ops-btn--sm ops-btn--red-soft"
                            title={t('room.stopRoomTitle')}
                            aria-label={t('room.stopRoomAria')}
                        >
                            <PhoneOff size={12} /> <span className="ops-cmd-label">{t('room.stopRoomShort')}</span>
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
                                        ? t('room.syncMcuLiveTitle')
                                        : t('room.syncMcuTitle')
                                }
                            >
                                <Radio size={12} />
                                <span className="ops-cmd-label">
                                    {isSyncingMcu ? t('room.syncingMcuBtn') : t('room.syncMcuBtn')}
                                </span>
                            </button>
                        )}
                        {isConnected && canControl && pinnedCount > 0 && onClearSpotlights && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmClearPins(true)}
                                className="ops-btn ops-btn--sm ops-btn--red-soft"
                                title={t('room.clearAllPinsTitle')}
                                aria-label={t('room.clearAllPinsAria', { count: pinnedCount })}
                            >
                                <Trash2 size={12} />
                                <span className="ops-cmd-label">{t('room.clearAllPinsBtn', { count: pinnedCount })}</span>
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
                            className="ops-btn ops-btn--sm w-[28px] p-0 justify-center"
                            aria-haspopup="menu"
                            aria-expanded={modeMenuOpen && !busy && !isEnding}
                            aria-label={t('room.workspaceModeMenuAria')}
                            onClick={() => {
                                if (!busy && !isEnding) setModeMenuOpen((v) => !v);
                            }}
                            title={t('room.workspaceModes.ariaPrefix', {
                                mode:
                                    workspaceMode === 'list'
                                        ? t('room.workspaceModes.listLabel')
                                        : workspaceMode === 'stage'
                                            ? t('room.workspaceModes.stageLabel')
                                            : t('room.workspaceModes.balancedLabel'),
                            })}
                        >
                            {workspaceMode === 'list' ? (
                                <List size={13} />
                            ) : workspaceMode === 'stage' ? (
                                <LayoutTemplate size={13} />
                            ) : (
                                <Rows2 size={13} />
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
                                            label: t('room.workspaceModes.listLabel'),
                                            desc: t('room.workspaceModes.listDesc'),
                                            icon: List,
                                        },
                                        {
                                            id: 'balanced',
                                            label: t('room.workspaceModes.balancedLabel'),
                                            desc: t('room.workspaceModes.balancedDesc'),
                                            icon: Rows2,
                                        },
                                        {
                                            id: 'stage',
                                            label: t('room.workspaceModes.stageLabel'),
                                            desc: t('room.workspaceModes.stageDesc'),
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
                    title={t('room.endConfirmTitle')}
                    message={t('room.endConfirmMsg')}
                    confirmLabel={t('room.endConfirmBtn')}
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
                    title={pinnedCount === 1 ? t('room.unpinOneTitle') : t('room.unpinAllTitle')}
                    message={
                        pinnedCount === 1
                            ? t('room.unpinOneMsg')
                            : t('room.unpinAllMsg', { count: pinnedCount })
                    }
                    confirmLabel={pinnedCount === 1 ? t('room.unpinOneBtn') : t('room.unpinAllBtn')}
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
