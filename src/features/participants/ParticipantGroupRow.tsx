import { memo, useRef, useState, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import {
    AudioLines,
    Check,
    Clock,
    Copy,
    DoorOpen,
    GripVertical,
    Hand,
    Mic,
    MicOff,
    Monitor,
    PhoneOff,
    Pin,
    ShieldCheck,
    Star,
    Video,
    VideoOff,
} from 'lucide-react';
import type { Role } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { QOS_BADGE_STYLES } from '@/constants/qos';
import { setActiveSlotDrag, SLOT_DRAG_MIME } from '@/constants/dnd';
import { useSharedSecondClock } from '@/hooks/useSharedSecondClock';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction, ParticipantQosSummary, QosQualityLevel } from '@/types/pexip';
import { formatDuration, formatRoleLabel } from '@/utils/formatters';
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
    isCopied?: boolean;
    canControl: boolean;
    canDragToSlot?: boolean;
    busy: boolean;
    qos?: ParticipantQosSummary;
    onToggleSelect: (uuid: string, shiftKey?: boolean) => void;
    onSingleAction: (uuids: string[], action: BatchParticipantAction) => void;
    onToggleRole?: (uuid: string, nextRole: Role) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onOpenPinMenu?: (uuid: string, label: string, rect: DOMRect) => void;
    onCopyUuid?: (uuid: string) => void;
    onRowContextMenu?: (e: ReactMouseEvent<HTMLTableRowElement>, uuid: string) => void;
}

const QUALITY_DOT_STATE: Readonly<Record<QosQualityLevel, DotState>> = {
    good: 'online',
    ok: 'warning',
    bad: 'warning',
    terrible: 'error',
};

const ICON_ACTION_CLASS = 'ops-btn ops-btn--xs min-w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0';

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
        prev.isCopied === next.isCopied &&
        prev.canControl === next.canControl &&
        prev.canDragToSlot === next.canDragToSlot &&
        prev.busy === next.busy &&
        prev.qos === next.qos &&
        prev.onToggleSelect === next.onToggleSelect &&
        prev.onSingleAction === next.onSingleAction &&
        prev.onToggleRole === next.onToggleRole &&
        prev.onToggleSpotlight === next.onToggleSpotlight &&
        prev.onOpenPinMenu === next.onOpenPinMenu &&
        prev.onCopyUuid === next.onCopyUuid &&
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
        isCopied = false,
        canControl,
        canDragToSlot = false,
        busy,
        qos,
        onToggleSelect,
        onSingleAction,
        onToggleRole,
        onToggleSpotlight,
        onOpenPinMenu,
        onCopyUuid,
        onRowContextMenu,
    }) => {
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
        const qualityDotState: DotState = qualityLevel ? QUALITY_DOT_STATE[qualityLevel] : 'online';
        const qualityTooltip =
            qos && qualityStyle
                ? `${qualityStyle.label} · Tx ${qos.txBitrateKbps}k / Rx ${qos.rxBitrateKbps}k · Mất gói ${qos.maxPacketLossPct}% · Jitter ${qos.maxJitterMs}ms`
                : typeof packetLoss === 'number' && qualityStyle
                    ? `${qualityStyle.label} · Mất gói ${packetLoss}%`
                    : 'Đang kết nối (chưa bật đo QoS chi tiết)';

        const displayName = p.overlay_text || p.display_name || p.uri || 'Điểm cầu';
        const [confirmDisconnect, setConfirmDisconnect] = useState(false);

        const rowClass = isChecked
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
                            aria-label={`Chọn ${displayName}`}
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
                        }}
                        onDragEnd={() => setActiveSlotDrag(null)}
                        className={`flex items-center gap-[5px] min-w-0 ${
                            canDragToSlot ? 'cursor-grab select-none' : ''
                        }`}
                        title={canDragToSlot ? `${displayName} — kéo thả vào ô trên Sân khấu để ghim` : displayName}
                    >
                        {canDragToSlot && (
                            <GripVertical size={11} className="text-[var(--text-dim)] shrink-0" />
                        )}
                        <strong
                            className="text-[12px] font-bold text-[var(--text-primary)] truncate max-w-[185px]"
                            title={displayName}
                        >
                            {displayName}
                        </strong>
                        {isSpeaking && (
                            <span title="Đang nói" className="inline-flex text-[var(--badge-emerald-text)]">
                                <AudioLines size={11} />
                            </span>
                        )}
                        {isQueuedSpotlight && (
                            <span
                                title={`Chờ Spotlight${slotItem?.spotlight_queue_position ? ` #${slotItem.spotlight_queue_position}` : ''}`}
                                className="inline-flex text-[var(--badge-orange-text)]"
                            >
                                <Clock size={11} />
                            </span>
                        )}
                        {isPresenting && (
                            <span title="Đang chia sẻ màn hình" className="inline-flex text-[var(--text-accent)]">
                                <Monitor size={11} />
                            </span>
                        )}
                        {isHandRaised && (
                            <span title="Đang giơ tay xin phát biểu" className="inline-flex text-[var(--badge-amber-text)]">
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
                    {isWaiting ? (
                        <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--badge-amber-text)]">
                            <StatusDot state="warning" size={6} pulse title="Đang chờ trong phòng chờ" />
                            Phòng chờ
                        </span>
                    ) : qualityStyle ? (
                        <span
                            className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap"
                            style={{ color: qualityStyle.color }}
                            title={qualityTooltip}
                        >
                            <StatusDot state={qualityDotState} size={6} title={qualityTooltip} />
                            {qualityStyle.label}
                        </span>
                    ) : (
                        <span
                            className="inline-flex items-center gap-[5px] text-[11px] font-semibold whitespace-nowrap text-[var(--text-secondary)]"
                            title={qualityTooltip}
                        >
                            <StatusDot state="online" size={6} title={qualityTooltip} />
                            Kết nối
                        </span>
                    )}
                </td>

                {/* Vai trò */}
                <td className="ops-col-hide-sm">
                    <span
                        className={`text-[11px] ${
                            isHost
                                ? 'font-bold text-[var(--text-primary)]'
                                : 'font-medium text-[var(--text-muted)]'
                        }`}
                    >
                        {formatRoleLabel(p.role)}
                    </span>
                </td>

                {/* Địa chỉ IP / Alias */}
                <td className="ops-col-hide-md">
                    <span
                        className="ops-mono text-[10.5px] text-[var(--text-muted)] inline-block truncate max-w-[185px]"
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

                {/* Node */}
                <td className="ops-col-hide-md">
                    <span
                        className="text-[11px] font-medium text-[var(--text-secondary)] whitespace-nowrap"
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
                                    ? `Đang ghim cứng tại ô #${slotItem.slot + 1} (nhấn để đổi)`
                                    : 'Ghim nhanh vào ô trên sân khấu'
                            }
                            aria-label={
                                slotItem
                                    ? `Đổi ô ghim cho ${displayName} (hiện tại #${slotItem.slot + 1})`
                                    : `Ghim ${displayName} vào ô trên sân khấu`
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

                {/* Thao tác: nút vuông phẳng trung tính, chỉ đổi màu icon khi kích hoạt */}
                {canControl && (
                    <td>
                        <div className="flex items-center justify-end gap-[3px]">
                            {isWaiting && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onSingleAction([p.uuid], 'unlock')}
                                    className="ops-btn ops-btn--xs"
                                >
                                    <DoorOpen size={11} /> Duyệt
                                </button>
                            )}
                            {!isAdaptive && onToggleSpotlight && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onToggleSpotlight(p.uuid, !isSpotlighted)}
                                    className={`${ICON_ACTION_CLASS} ${
                                        isSpotlighted
                                            ? 'text-[var(--badge-amber-text)] border-[var(--badge-amber-border)]'
                                            : ''
                                    }`}
                                    title={isSpotlighted ? 'Bỏ Spotlight' : 'Bật Spotlight'}
                                    aria-label={isSpotlighted ? `Bỏ Spotlight ${displayName}` : `Bật Spotlight ${displayName}`}
                                >
                                    <Star size={11} aria-hidden="true" />
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onSingleAction([p.uuid], isMuted ? 'unmute' : 'mute')}
                                className={`${ICON_ACTION_CLASS} ${
                                    isMuted
                                        ? 'text-[var(--badge-red-text)] border-[var(--badge-red-border)]'
                                        : ''
                                }`}
                                title={isMuted ? 'Đang tắt tiếng — bấm để mở tiếng' : 'Tắt tiếng'}
                                aria-label={isMuted ? `Mở tiếng ${displayName}` : `Tắt tiếng ${displayName}`}
                            >
                                {isMuted ? <MicOff size={11} aria-hidden="true" /> : <Mic size={11} aria-hidden="true" />}
                            </button>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                    onSingleAction(
                                        [p.uuid],
                                        isVideoMuted ? 'video_unmuted' : 'video_muted'
                                    )
                                }
                                className={`${ICON_ACTION_CLASS} ${
                                    isVideoMuted
                                        ? 'text-[var(--badge-amber-text)] border-[var(--badge-amber-border)]'
                                        : ''
                                }`}
                                title={isVideoMuted ? 'Đang tắt hình — bấm để mở hình' : 'Tắt hình'}
                                aria-label={isVideoMuted ? `Mở hình ${displayName}` : `Tắt hình ${displayName}`}
                            >
                                {isVideoMuted ? <VideoOff size={11} aria-hidden="true" /> : <Video size={11} aria-hidden="true" />}
                            </button>
                            {onToggleRole && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onToggleRole(p.uuid, isHost ? 'guest' : 'chair')}
                                    className={`${ICON_ACTION_CLASS} ${
                                        isHost ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'
                                    }`}
                                    title={isHost ? 'Chuyển thành Guest' : 'Nâng lên Host'}
                                    aria-label={isHost ? `Chuyển ${displayName} thành Guest` : `Nâng ${displayName} lên Host`}
                                >
                                    <ShieldCheck size={11} aria-hidden="true" />
                                </button>
                            )}
                            {onCopyUuid && (
                                <button
                                    type="button"
                                    onClick={() => onCopyUuid(p.uuid)}
                                    className={ICON_ACTION_CLASS}
                                    title={isCopied ? 'Đã sao chép UUID' : `Sao chép UUID: ${p.uuid}`}
                                    aria-label={`Sao chép UUID của ${displayName}`}
                                >
                                    {isCopied ? (
                                        <Check size={11} className="text-[var(--badge-emerald-text)]" aria-hidden="true" />
                                    ) : (
                                        <Copy size={11} aria-hidden="true" />
                                    )}
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDisconnect(true)}
                                className={`${ICON_ACTION_CLASS} ops-btn--red-soft`}
                                title="Ngắt kết nối điểm cầu"
                                aria-label={`Ngắt kết nối ${displayName}`}
                            >
                                <PhoneOff size={11} aria-hidden="true" />
                            </button>
                        </div>
                        {confirmDisconnect && (
                            <ConfirmDialog
                                title="Ngắt kết nối điểm cầu"
                                message={`Bạn có chắc muốn ngắt kết nối "${displayName}" khỏi phòng họp?`}
                                confirmLabel="Ngắt kết nối"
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
