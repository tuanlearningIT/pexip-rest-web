import { memo, useRef, type CSSProperties, type FC } from 'react';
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
}

const QUALITY_DOT_COLORS: Readonly<Record<QosQualityLevel, string>> = {
    good: 'var(--status-success)',
    ok: 'var(--status-warning)',
    bad: 'var(--status-queued)',
    terrible: 'var(--status-danger)',
};

const DurationCell: FC<{ startTime?: number; paused: boolean }> = memo(({ startTime, paused }) => {
    const nowSec = useSharedSecondClock(!startTime || paused);
    const durationSec = startTime ? Math.max(0, Math.round(nowSec - startTime)) : 0;
    return (
        <span className="ops-mono ops-tabular" style={styles.durationText}>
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
        const qualityDotColor = qualityLevel ? QUALITY_DOT_COLORS[qualityLevel] : 'var(--status-success)';
        const qualityTooltip =
            qos && qualityStyle
                ? `${qualityStyle.label} · Tx ${qos.txBitrateKbps}k / Rx ${qos.rxBitrateKbps}k · Mất gói ${qos.maxPacketLossPct}% · Jitter ${qos.maxJitterMs}ms`
                : typeof packetLoss === 'number' && qualityStyle
                    ? `${qualityStyle.label} · Mất gói ${packetLoss}%`
                    : 'Đang kết nối (chưa bật đo QoS chi tiết)';

        const displayName = p.overlay_text || p.display_name || p.uri || 'Điểm cầu';

        const rowClass = isChecked
            ? 'rmx-row--selected'
            : isSpeaking
                ? 'rmx-row--speaking'
                : isWaiting
                    ? 'rmx-row--waiting'
                    : undefined;

        return (
            <tr className={rowClass} style={styles.row}>
                {canControl && (
                    <td style={styles.checkCell}>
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
                            style={styles.checkbox}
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
                        style={{
                            ...styles.nameCell,
                            cursor: canDragToSlot ? 'grab' : undefined,
                            userSelect: canDragToSlot ? 'none' : undefined,
                        }}
                        title={canDragToSlot ? `${displayName} — kéo thả vào ô trên Sân khấu để ghim` : displayName}
                    >
                        {canDragToSlot && (
                            <GripVertical size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                        )}
                        <strong style={styles.nameText} title={displayName}>
                            {displayName}
                        </strong>
                        {isSpeaking && (
                            <span title="Đang nói" style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)' }}>
                                <AudioLines size={11} />
                            </span>
                        )}
                        {isQueuedSpotlight && (
                            <span
                                title={`Chờ Spotlight${slotItem?.spotlight_queue_position ? ` #${slotItem.spotlight_queue_position}` : ''}`}
                                style={{ display: 'inline-flex', color: 'var(--badge-orange-text)' }}
                            >
                                <Clock size={11} />
                            </span>
                        )}
                        {isPresenting && (
                            <span title="Đang chia sẻ màn hình" style={{ display: 'inline-flex', color: 'var(--text-accent)' }}>
                                <Monitor size={11} />
                            </span>
                        )}
                        {isHandRaised && (
                            <span title="Đang giơ tay xin phát biểu" style={{ display: 'inline-flex', color: 'var(--badge-amber-text)' }}>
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
                        <span style={{ ...styles.statusText, color: 'var(--badge-amber-text)' }}>
                            <span style={{ ...styles.miniDot, backgroundColor: 'var(--status-warning)' }} />
                            Phòng chờ
                        </span>
                    ) : qualityStyle ? (
                        <span
                            style={{ ...styles.statusText, color: qualityStyle.color }}
                            title={qualityTooltip}
                        >
                            <span style={{ ...styles.miniDot, backgroundColor: qualityDotColor }} />
                            {qualityStyle.label}
                        </span>
                    ) : (
                        <span
                            style={{ ...styles.statusText, color: 'var(--text-secondary)' }}
                            title={qualityTooltip}
                        >
                            <span style={{ ...styles.miniDot, backgroundColor: 'var(--status-success)' }} />
                            Kết nối
                        </span>
                    )}
                </td>

                {/* Vai trò */}
                <td className="ops-col-hide-sm">
                    <span
                        style={{
                            fontSize: 11,
                            fontWeight: isHost ? 700 : 500,
                            color: isHost ? 'var(--text-primary)' : 'var(--text-muted)',
                        }}
                    >
                        {formatRoleLabel(p.role)}
                    </span>
                </td>

                {/* Địa chỉ IP / Alias */}
                <td className="ops-col-hide-md">
                    <span className="ops-mono" style={styles.uriText} title={p.uri || p.uuid}>
                        {p.uri || p.uuid}
                    </span>
                </td>

                {/* Giao thức */}
                <td className="ops-col-hide-md">
                    <span className="ops-mono" style={styles.protoText}>
                        {(p.protocol || '—').toUpperCase()}
                    </span>
                </td>

                {/* Node */}
                <td className="ops-col-hide-md">
                    <span style={styles.nodeText} title={nodeName || undefined}>
                        {nodeName || '—'}
                    </span>
                </td>

                {/* Ô sân khấu & Ghim nhanh */}
                <td style={{ textAlign: 'center' }}>
                    {!isAdaptive && totalSlots > 0 && canControl && onOpenPinMenu ? (
                        <button
                            type="button"
                            disabled={busy}
                            className={
                                slotItem
                                    ? 'ops-badge ops-badge--sky ops-tabular'
                                    : 'ops-btn ops-btn--xs ops-btn--ghost'
                            }
                            style={{
                                cursor: 'pointer',
                                padding: slotItem ? '1px 5px' : '0 4px',
                                height: 20,
                                fontSize: 10,
                            }}
                            title="Ghim nhanh vào ô trên sân khấu"
                            onClick={(e) => {
                                e.stopPropagation();
                                onOpenPinMenu(p.uuid, displayName, e.currentTarget.getBoundingClientRect());
                            }}
                        >
                            {slotItem ? `#${slotItem.slot + 1}` : <Pin size={10} />}
                        </button>
                    ) : slotItem ? (
                        <span className="ops-badge ops-badge--sky ops-tabular">
                            #{slotItem.slot + 1}
                        </span>
                    ) : (
                        <span style={{ color: 'var(--text-dim)' }}>—</span>
                    )}
                </td>

                {/* Thao tác: nút vuông phẳng trung tính, chỉ đổi màu icon khi kích hoạt */}
                {canControl && (
                    <td>
                        <div style={styles.rowActions}>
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
                                    className="ops-btn ops-btn--xs"
                                    style={{
                                        ...styles.iconAction,
                                        color: isSpotlighted ? 'var(--badge-amber-text)' : undefined,
                                        borderColor: isSpotlighted ? 'var(--badge-amber-border)' : undefined,
                                    }}
                                    title={isSpotlighted ? 'Bỏ Spotlight' : 'Bật Spotlight'}
                                >
                                    <Star size={11} />
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onSingleAction([p.uuid], isMuted ? 'unmute' : 'mute')}
                                className="ops-btn ops-btn--xs"
                                style={{
                                    ...styles.iconAction,
                                    color: isMuted ? 'var(--badge-red-text)' : undefined,
                                    borderColor: isMuted ? 'var(--badge-red-border)' : undefined,
                                }}
                                title={isMuted ? 'Đang tắt tiếng — bấm để mở tiếng' : 'Tắt tiếng'}
                            >
                                {isMuted ? <MicOff size={11} /> : <Mic size={11} />}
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
                                className="ops-btn ops-btn--xs"
                                style={{
                                    ...styles.iconAction,
                                    color: isVideoMuted ? 'var(--badge-amber-text)' : undefined,
                                    borderColor: isVideoMuted ? 'var(--badge-amber-border)' : undefined,
                                }}
                                title={isVideoMuted ? 'Đang tắt hình — bấm để mở hình' : 'Tắt hình'}
                            >
                                {isVideoMuted ? <VideoOff size={11} /> : <Video size={11} />}
                            </button>
                            {onToggleRole && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onToggleRole(p.uuid, isHost ? 'guest' : 'chair')}
                                    className="ops-btn ops-btn--xs"
                                    style={{
                                        ...styles.iconAction,
                                        color: isHost ? 'var(--text-accent)' : 'var(--text-muted)',
                                    }}
                                    title={isHost ? 'Chuyển thành Guest' : 'Nâng lên Host'}
                                >
                                    <ShieldCheck size={11} />
                                </button>
                            )}
                            {onCopyUuid && (
                                <button
                                    type="button"
                                    onClick={() => onCopyUuid(p.uuid)}
                                    className="ops-btn ops-btn--xs"
                                    style={styles.iconAction}
                                    title={isCopied ? 'Đã sao chép UUID' : `Sao chép UUID: ${p.uuid}`}
                                >
                                    {isCopied ? (
                                        <Check size={11} color="var(--badge-emerald-text)" />
                                    ) : (
                                        <Copy size={11} />
                                    )}
                                </button>
                            )}
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onSingleAction([p.uuid], 'disconnect')}
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                style={styles.iconAction}
                                title="Ngắt kết nối điểm cầu"
                            >
                                <PhoneOff size={11} />
                            </button>
                        </div>
                    </td>
                )}
            </tr>
        );
    },
    areRowPropsEqual
);

const styles: Record<string, CSSProperties> = {
    row: {
        height: 31,
    },
    checkCell: {
        width: 30,
        textAlign: 'center',
    },
    checkbox: {
        width: 13,
        height: 13,
        accentColor: 'var(--accent-primary)',
        cursor: 'pointer',
        verticalAlign: 'middle',
    },
    nameCell: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
    },
    nameText: {
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 185,
    },
    durationText: {
        fontSize: 11,
        color: 'var(--text-secondary)',
        whiteSpace: 'nowrap',
    },
    statusText: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: 'nowrap',
    },
    miniDot: {
        width: 6,
        height: 6,
        borderRadius: '50%',
        flexShrink: 0,
    },
    protoText: {
        fontSize: 10.5,
        color: 'var(--text-muted)',
        whiteSpace: 'nowrap',
    },
    uriText: {
        fontSize: 10.5,
        color: 'var(--text-muted)',
        display: 'inline-block',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 185,
    },
    nodeText: {
        fontSize: 11,
        fontWeight: 500,
        color: 'var(--text-secondary)',
        whiteSpace: 'nowrap',
    },
    rowActions: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 3,
    },
    iconAction: {
        width: 23,
        height: 23,
        padding: 0,
    },
};
