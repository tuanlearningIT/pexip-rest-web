import { memo, useRef, useState, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import {
    AudioLines,
    Clock,
    DoorOpen,
    GripVertical,
    Hand,
    Mic,
    MicOff,
    Monitor,
    PhoneOff,
    Pin,
    ShieldCheck,
    SlidersHorizontal,
    Star,
    Video,
    VideoOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Role } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { QOS_BADGE_STYLES } from '@/constants/qos';
import { setActiveSlotDrag, setEndpointDragBadge, SLOT_DRAG_MIME } from '@/constants/dnd';
import { useSharedSecondClock } from '@/hooks/useSharedSecondClock';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction, ParticipantQosSummary, QosQualityLevel } from '@/types/pexip';
import { formatDuration } from '@/utils/formatters';
import { resolveParticipantQuality } from './participantQuality';

interface ParticipantGroupRowProps {
    participant: PexipParticipant;
    slotItem?: ActiveSlotItem;
    totalSlots?: number;
    isAdaptive?: boolean;
    isTabActive?: boolean;
    nodeName?: string;
    packetLoss?: number;
    isChecked: boolean;
    transferringTarget?: string;
    isRecentlyArrived?: boolean;
    canControl: boolean;
    canDragToSlot?: boolean;
    busy: boolean;
    qos?: ParticipantQosSummary;
    onToggleSelect: (uuid: string, shiftKey?: boolean) => void;
    onSingleAction: (uuids: string[], action: BatchParticipantAction) => void;
    onToggleRole?: (uuid: string, nextRole: Role) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onOpenPinMenu?: (uuid: string, label: string, rect: DOMRect) => void;
    onOpenProperties?: (uuid: string) => void;
    onRowContextMenu?: (e: ReactMouseEvent<HTMLTableRowElement>, uuid: string) => void;
}

function formatKbpsCompact(kbps: number): string {
    if (!Number.isFinite(kbps) || kbps <= 0) return '0';
    if (kbps >= 1000) return `${(kbps / 1000).toFixed(1)}M`;
    return `${Math.round(kbps)}k`;
}

const QUALITY_DOT_STATE: Readonly<Record<QosQualityLevel, DotState>> = {
    good: 'online',
    ok: 'warning',
    bad: 'warning',
    terrible: 'error',
};

const ICON_ACTION_CLASS = 'ops-btn ops-btn--xs w-[21px] h-[21px] p-0';

const DurationCell: FC<{ startTime?: number; paused: boolean }> = memo(({ startTime, paused }) => {
    const nowSec = useSharedSecondClock(!startTime || paused);
    const durationSec = startTime ? Math.max(0, Math.round(nowSec - startTime)) : 0;
    return (
        <span className="ops-mono ops-tabular text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
            {durationSec > 0 ? formatDuration(durationSec) : '—'}
        </span>
    );
});

function areSlotFieldsEqual(a?: ActiveSlotItem, b?: ActiveSlotItem): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.slot === b.slot &&
        a.reason === b.reason &&
        a.start_time === b.start_time &&
        a.hand_raised === b.hand_raised &&
        a.is_speaking === b.is_speaking &&
        a.is_presenting === b.is_presenting &&
        a.is_spotlighted === b.is_spotlighted &&
        a.spotlight_state === b.spotlight_state &&
        a.spotlight_queue_position === b.spotlight_queue_position
    );
}

function areRowPropsEqual(
    prev: ParticipantGroupRowProps,
    next: ParticipantGroupRowProps
): boolean {
    return (
        prev.participant === next.participant &&
        prev.totalSlots === next.totalSlots &&
        prev.isAdaptive === next.isAdaptive &&
        prev.isTabActive === next.isTabActive &&
        prev.nodeName === next.nodeName &&
        prev.packetLoss === next.packetLoss &&
        prev.isChecked === next.isChecked &&
        prev.transferringTarget === next.transferringTarget &&
        prev.isRecentlyArrived === next.isRecentlyArrived &&
        prev.canControl === next.canControl &&
        prev.canDragToSlot === next.canDragToSlot &&
        prev.busy === next.busy &&
        prev.qos === next.qos &&
        prev.onToggleSelect === next.onToggleSelect &&
        prev.onSingleAction === next.onSingleAction &&
        prev.onToggleRole === next.onToggleRole &&
        prev.onToggleSpotlight === next.onToggleSpotlight &&
        prev.onOpenPinMenu === next.onOpenPinMenu &&
        prev.onOpenProperties === next.onOpenProperties &&
        prev.onRowContextMenu === next.onRowContextMenu &&
        areSlotFieldsEqual(prev.slotItem, next.slotItem)
    );
}

export const ParticipantGroupRow: FC<ParticipantGroupRowProps> = memo(
    ({
        participant: p,
        slotItem,
        totalSlots = 0,
        isAdaptive = false,
        isTabActive = true,
        nodeName,
        packetLoss,
        isChecked,
        transferringTarget,
        isRecentlyArrived = false,
        canControl,
        canDragToSlot = false,
        busy,
        qos,
        onToggleSelect,
        onSingleAction,
        onToggleRole,
        onToggleSpotlight,
        onOpenPinMenu,
        onOpenProperties,
        onRowContextMenu,
    }) => {
        const { t } = useTranslation();
        const lastShiftRef = useRef(false);
        const startTime = slotItem?.start_time ?? p.start_time;

        const isWaiting = String(p.service_type ?? '').toLowerCase() === 'waiting_room';
        const isMuted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
        const isVideoMuted = Boolean(p.is_video_muted);
        const isHost = p.role === 'chair';
        const isHandRaised = (p.buzz_time ?? 0) > 0 || Boolean(slotItem?.hand_raised);
        const isSpeaking = !isMuted && (Boolean(slotItem?.is_speaking) || Number(p.vad ?? 0) > 0);
        const isPresenting = Boolean(slotItem?.is_presenting);
        const isSpotlighted = Boolean(slotItem?.is_spotlighted || (p.spotlight ?? 0) > 0);
        const isQueuedSpotlight = !isAdaptive && slotItem?.spotlight_state === 'queued_pip';

        const qualityLevel = resolveParticipantQuality(qos, packetLoss);
        const qualityStyle = qualityLevel ? QOS_BADGE_STYLES[qualityLevel] : null;
        const qualityLabel = qualityLevel ? t(`qos.${qualityLevel}`) : '';
        const qualityDotState: DotState = qualityLevel ? QUALITY_DOT_STATE[qualityLevel] : 'online';
        const qualityTooltip =
            qos && qualityStyle
                ? t('participants.qosTooltipFull', {
                      label: qualityLabel,
                      tx: qos.txBitrateKbps,
                      rx: qos.rxBitrateKbps,
                      loss: qos.maxPacketLossPct,
                      jitter: qos.maxJitterMs,
                  })
                : typeof packetLoss === 'number' && qualityStyle
                    ? t('participants.qosTooltipLoss', {
                          label: qualityLabel,
                          loss: packetLoss,
                      })
                    : t('participants.qosTooltipNone');

        const displayName = p.overlay_text || p.display_name || p.uri || t('participants.endpointFallback');
        const [confirmDisconnect, setConfirmDisconnect] = useState(false);
        const rowBusy = busy || Boolean(transferringTarget);

        const rowClass = transferringTarget
            ? 'rmx-row--transferring'
            : isRecentlyArrived
                ? 'rmx-row--arrived'
                : isChecked
                    ? 'rmx-row--selected'
                    : isSpeaking
                        ? 'rmx-row--speaking'
                        : isWaiting
                            ? 'rmx-row--waiting'
                            : undefined;

        return (
            <tr
                className={`h-[31px] ${rowClass ?? ''}`}
                onContextMenu={onRowContextMenu ? (e) => onRowContextMenu(e, p.uuid) : undefined}
            >
                {canControl && (
                    <td className="w-[30px] text-center">
                        <input
                            type="checkbox"
                            checked={isChecked}
                            onClick={(e) => {
                                lastShiftRef.current = e.shiftKey;
                            }}
                            onChange={() => {
                                const shiftKey = lastShiftRef.current;
                                lastShiftRef.current = false;
                                onToggleSelect(p.uuid, shiftKey);
                            }}
                            className="w-[13px] h-[13px] accent-[var(--accent-primary)] cursor-pointer align-middle"
                            aria-label={t('participants.selectRowAria', { name: displayName })}
                        />
                    </td>
                )}

                {/* Tên điểm cầu + kéo thả vào ô sân khấu + icon trạng thái nhanh */}
                <td>
                    <div
                        draggable={canDragToSlot}
                        onDragStart={(e) => {
                            if (!canDragToSlot) return;
                            e.stopPropagation();
                            setActiveSlotDrag(p.uuid);
                            e.dataTransfer.setData(SLOT_DRAG_MIME, p.uuid);
                            e.dataTransfer.setData('text/plain', p.uuid);
                            e.dataTransfer.effectAllowed = 'move';
                            setEndpointDragBadge(e.dataTransfer, displayName);
                        }}
                        onDragEnd={() => setActiveSlotDrag(null)}
                        className={`flex items-center gap-[5px] min-w-0 ${
                            canDragToSlot ? 'cursor-grab select-none' : ''
                        }`}
                        title={
                            canDragToSlot
                                ? t('participants.dragPinTitle', { name: displayName })
                                : displayName
                        }
                    >
                        {canDragToSlot && (
                            <GripVertical size={11} className="text-[var(--text-dim)] shrink-0" />
                        )}
                        <strong
                            className="text-[12px] font-bold text-[var(--text-primary)] whitespace-nowrap"
                            title={displayName}
                        >
                            {displayName}
                        </strong>
                        {isSpeaking && (
                            <span title={t('participants.badgeSpeaking')} className="inline-flex text-[var(--badge-emerald-text)]">
                                <AudioLines size={11} />
                            </span>
                        )}
                        {isQueuedSpotlight && (
                            <span
                                title={t('room.stage.queuedSpotlightTag', {
                                    pos: slotItem?.spotlight_queue_position ? ` #${slotItem.spotlight_queue_position}` : '',
                                })}
                                className="inline-flex text-[var(--badge-orange-text)]"
                            >
                                <Clock size={11} />
                            </span>
                        )}
                        {isPresenting && (
                            <span title={t('participants.presentingTitle')} className="inline-flex text-[var(--text-accent)]">
                                <Monitor size={11} />
                            </span>
                        )}
                        {isHandRaised && (
                            <span title={t('participants.handRaisedTitle')} className="inline-flex text-[var(--badge-amber-text)]">
                                <Hand size={11} />
                            </span>
                        )}
                    </div>
                </td>

                {/* Thời gian gọi (chỉ ô này re-render mỗi 1 giây) */}
                <td className="ops-col-hide-sm">
                    <DurationCell startTime={startTime} paused={!isTabActive} />
                </td>

                {/* Trạng thái đường truyền: gọn, tối giản (chấm màu + chữ) */}
                <td>
                    {transferringTarget ? (
                        <span
                            className="ops-transfer-pill inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--text-accent)]"
                            title={t('participants.transferringStatus', { target: transferringTarget })}
                        >
                            <StatusDot
                                state="connecting"
                                size={6}
                                title={t('participants.transferringStatus', { target: transferringTarget })}
                            />
                            {t('participants.transferringStatus', { target: transferringTarget })}
                        </span>
                    ) : isRecentlyArrived ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--badge-emerald-text)]">
                            <StatusDot state="online" size={6} title={t('participants.arrivedStatus')} />
                            {t('participants.arrivedStatus')}
                        </span>
                    ) : isWaiting ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--badge-amber-text)]">
                            <StatusDot state="warning" size={6} title={t('participants.waitingRoomTitle')} />
                            {t('participants.badgeWaiting')}
                        </span>
                    ) : qualityStyle ? (
                        <span
                            className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap"
                            style={{ color: qualityStyle.color }}
                            title={qualityTooltip}
                        >
                            <StatusDot state={qualityDotState} size={6} title={qualityTooltip} />
                            {qualityLabel}
                        </span>
                    ) : (
                        <span
                            className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--text-secondary)]"
                            title={qualityTooltip}
                        >
                            <StatusDot state="online" size={6} title={qualityTooltip} />
                            {t('participants.statusConnected')}
                        </span>
                    )}
                </td>

                {/* Vai trò */}
                <td className="ops-col-hide-sm">
                    <span
                        className={`text-[11px] whitespace-nowrap ${
                            isHost
                                ? 'font-bold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-muted)]'
                        }`}
                    >
                        {isHost ? t('roles.host') : t('roles.guest')}
                    </span>
                </td>

                {/* Địa chỉ */}
                <td className="ops-col-hide-md">
                    <span
                        className="ops-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap align-middle"
                        title={p.uri || p.uuid}
                    >
                        {p.uri || p.uuid}
                    </span>
                </td>

                {/* Giao thức */}
                <td className="ops-col-hide-md">
                    <span className="ops-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                        {(p.protocol || '—').toUpperCase()}
                    </span>
                </td>

                {/* Bitrate (TX / RX) */}
                <td className="ops-col-hide-md">
                    <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-secondary)] whitespace-nowrap">
                        {qos && (qos.txBitrateKbps > 0 || qos.rxBitrateKbps > 0)
                            ? `${formatKbpsCompact(qos.txBitrateKbps)}/${formatKbpsCompact(qos.rxBitrateKbps)}`
                            : '—'}
                    </span>
                </td>

                {/* Mất gói (%) */}
                <td className="ops-col-hide-md">
                    {(() => {
                        const lossVal =
                            qos !== undefined
                                ? qos.maxPacketLossPct
                                : typeof packetLoss === 'number'
                                  ? packetLoss
                                  : null;
                        if (lossVal === null) {
                            return <span className="text-[var(--text-dim)]">—</span>;
                        }
                        const lossColor =
                            lossVal >= 5
                                ? 'text-[var(--badge-red-text)] font-bold'
                                : lossVal >= 1
                                  ? 'text-[var(--badge-amber-text)] font-semibold'
                                  : 'text-[var(--badge-emerald-text)]';
                        return (
                            <span className={`ops-mono ops-tabular text-[10.5px] whitespace-nowrap ${lossColor}`}>
                                {lossVal.toFixed(lossVal >= 10 || lossVal === 0 ? 0 : 1)}%
                            </span>
                        );
                    })()}
                </td>

                {/* Codec / Độ phân giải */}
                <td className="ops-col-hide-md">
                    <span
                        className="ops-mono text-[10.5px] text-[var(--text-muted)] whitespace-nowrap"
                        title={
                            qos
                                ? `${qos.videoCodec || '—'} · ${qos.videoResolution || '—'}${qos.maxJitterMs ? ` · Jitter ${qos.maxJitterMs}ms` : ''}`
                                : undefined
                        }
                    >
                        {qos && (qos.videoCodec || qos.videoResolution)
                            ? [qos.videoCodec, qos.videoResolution].filter(Boolean).join(' · ')
                            : '—'}
                    </span>
                </td>

                {/* Node */}
                <td className="ops-col-hide-md">
                    <span
                        className="text-[11px] font-medium text-[var(--text-secondary)] whitespace-nowrap align-middle"
                        title={nodeName || undefined}
                    >
                        {nodeName || '—'}
                    </span>
                </td>

                {/* Ô sân khấu & Ghim nhanh */}
                <td className="text-center">
                    {!isAdaptive && totalSlots > 0 && canControl && onOpenPinMenu ? (
                        <button
                            type="button"
                            disabled={busy}
                            className={
                                slotItem
                                    ? 'ops-badge ops-badge--sky ops-tabular cursor-pointer px-[5px] py-[1px] h-5 text-[10px]'
                                    : 'ops-btn ops-btn--xs ops-btn--ghost cursor-pointer px-1 py-0 h-5 text-[10px]'
                            }
                            title={
                                slotItem?.reason === 'pinned'
                                    ? t('participants.pinMenuPinnedTitle', { slot: slotItem.slot + 1 })
                                    : t('participants.pinMenuAddTitle')
                            }
                            aria-label={
                                slotItem
                                    ? t('participants.pinChangeAria', {
                                          name: displayName,
                                          slot: slotItem.slot + 1,
                                      })
                                    : t('participants.pinAddAria', { name: displayName })
                            }
                            onClick={(e) => {
                                e.stopPropagation();
                                onOpenPinMenu(p.uuid, displayName, e.currentTarget.getBoundingClientRect());
                            }}
                        >
                            {slotItem ? (
                                <>
                                    {slotItem.reason === 'pinned' && <Pin size={9} aria-hidden="true" />}
                                    #{slotItem.slot + 1}
                                </>
                            ) : (
                                <Pin size={10} aria-hidden="true" />
                            )}
                        </button>
                    ) : slotItem ? (
                        <span className="ops-badge ops-badge--sky ops-tabular">
                            {slotItem.reason === 'pinned' && <Pin size={9} aria-hidden="true" />}
                            #{slotItem.slot + 1}
                        </span>
                    ) : (
                        <span className="text-[var(--text-dim)]">—</span>
                    )}
                </td>

                {/* Thao tác: nút vuông phẳng, icon mang màu ngữ nghĩa */}
                {canControl && (
                    <td>
                        <div className="flex items-center justify-end gap-[3px]">
                            {isWaiting && (
                                <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => onSingleAction([p.uuid], 'unlock')}
                                    className="ops-btn ops-btn--xs text-[var(--badge-emerald-text)]"
                                >
                                    <DoorOpen size={11} className="text-[var(--badge-emerald-text)]" /> {t('participants.admitBtn')}
                                </button>
                            )}
                            {!isAdaptive && onToggleSpotlight && (
                                <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => onToggleSpotlight(p.uuid, !isSpotlighted)}
                                    className={`${ICON_ACTION_CLASS} ${
                                        isSpotlighted
                                            ? '!border-[var(--badge-amber-border)] !text-[var(--badge-amber-text)] !bg-[var(--surface-panel)]'
                                            : 'text-[var(--text-muted)]'
                                    }`}
                                    title={
                                        isSpotlighted
                                            ? t('participants.spotlightOnTitle')
                                            : t('participants.spotlightOffTitle')
                                    }
                                    aria-label={
                                        isSpotlighted
                                            ? t('participants.spotlightOnAria', { name: displayName })
                                            : t('participants.spotlightOffAria', { name: displayName })
                                    }
                                >
                                    <Star size={12} fill="none" strokeWidth={1.8} aria-hidden="true" />
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => onSingleAction([p.uuid], isMuted ? 'unmute' : 'mute')}
                                className={`${ICON_ACTION_CLASS} ${
                                    isMuted
                                        ? 'text-[var(--badge-red-text)]'
                                        : 'text-[var(--text-secondary)]'
                                }`}
                                title={
                                    isMuted
                                        ? t('participants.micUnmuteTitle')
                                        : t('participants.micMuteTitle')
                                }
                                aria-label={
                                    isMuted
                                        ? t('participants.micUnmuteAria', { name: displayName })
                                        : t('participants.micMuteAria', { name: displayName })
                                }
                            >
                                {isMuted ? <MicOff size={11} aria-hidden="true" /> : <Mic size={11} aria-hidden="true" />}
                            </button>
                            <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() =>
                                    onSingleAction(
                                        [p.uuid],
                                        isVideoMuted ? 'video_unmuted' : 'video_muted'
                                    )
                                }
                                className={`${ICON_ACTION_CLASS} ${
                                    isVideoMuted
                                        ? 'text-[var(--badge-red-text)]'
                                        : 'text-[var(--text-secondary)]'
                                }`}
                                title={
                                    isVideoMuted
                                        ? t('participants.camShowTitle')
                                        : t('participants.camHideTitle')
                                }
                                aria-label={
                                    isVideoMuted
                                        ? t('participants.camShowAria', { name: displayName })
                                        : t('participants.camHideAria', { name: displayName })
                                }
                            >
                                {isVideoMuted ? <VideoOff size={11} aria-hidden="true" /> : <Video size={11} aria-hidden="true" />}
                            </button>
                            {onToggleRole && (
                                <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => onToggleRole(p.uuid, isHost ? 'guest' : 'chair')}
                                    className={`${ICON_ACTION_CLASS} ${
                                        isHost
                                            ? '!border-[var(--badge-sky-border)] text-[var(--text-accent)]'
                                            : 'text-[var(--text-dim)]'
                                    }`}
                                    title={
                                        isHost
                                            ? t('participants.roleSetGuestTitle')
                                            : t('participants.roleSetHostTitle')
                                    }
                                    aria-label={
                                        isHost
                                            ? t('participants.roleGuestAria', { name: displayName })
                                            : t('participants.roleHostAria', { name: displayName })
                                    }
                                >
                                    <ShieldCheck size={11} aria-hidden="true" />
                                </button>
                            )}
                            {onOpenProperties && (
                                <button
                                    type="button"
                                    onClick={() => onOpenProperties(p.uuid)}
                                    className={`${ICON_ACTION_CLASS} text-[var(--text-secondary)]`}
                                    title={t('participants.ctx.properties')}
                                    aria-label={`${t('participants.ctx.properties')}: ${displayName}`}
                                >
                                    <SlidersHorizontal size={11} aria-hidden="true" />
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => setConfirmDisconnect(true)}
                                className={`${ICON_ACTION_CLASS} ops-btn--red-soft`}
                                title={t('participants.disconnectTitle')}
                                aria-label={t('participants.disconnectAria', { name: displayName })}
                            >
                                <PhoneOff size={11} aria-hidden="true" />
                            </button>
                        </div>
                        {confirmDisconnect && (
                            <ConfirmDialog
                                title={t('participants.disconnectConfirmTitle')}
                                message={t('participants.disconnectConfirmSingleMsg', { name: displayName })}
                                confirmLabel={t('participants.disconnectConfirmBtn')}
                                danger
                                onConfirm={() => {
                                    setConfirmDisconnect(false);
                                    onSingleAction([p.uuid], 'disconnect');
                                }}
                                onCancel={() => setConfirmDisconnect(false)}
                            />
                        )}
                    </td>
                )}
            </tr>
        );
    },
    areRowPropsEqual
);
