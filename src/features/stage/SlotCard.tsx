import { memo, type CSSProperties, type DragEvent, type FC, type MouseEvent } from 'react';
import {
    Check,
    Clock,
    Copy,
    GripVertical,
    Hand,
    Mic,
    MicOff,
    Monitor,
    PhoneOff,
    Star,
    Video,
    VideoOff,
    Volume2,
} from 'lucide-react';
import { QOS_BADGE_STYLES } from '@/constants/qos';
import { formatRoleLabel } from '@/utils/formatters';
import { LiveDuration } from './LiveDuration';
import { areSlotCardPropsEqual, type SlotCardProps } from './slotCardComparators';

export { EmptySlotCard } from './EmptySlotCard';

const REASON_LABELS: Record<string, { text: string; badgeClass: string }> = {
    pinned: { text: 'PINNED', badgeClass: 'ops-badge--indigo' },
    spotlight: { text: 'SPOTLIGHT', badgeClass: 'ops-badge--amber' },
    spotlight_queued: { text: 'CHỜ SPOTLIGHT', badgeClass: 'ops-badge--orange' },
    active_speaker: { text: 'ACTIVE SPEAKER', badgeClass: 'ops-badge--emerald' },
    mcu_layout: { text: 'MCU LIVE', badgeClass: 'ops-badge--sky' },
    participant_order: { text: 'PARTICIPANT', badgeClass: '' },
};

const stopMouseDown = (e: MouseEvent<HTMLDivElement>) => e.stopPropagation();
const preventDragStart = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
};

export const SlotCard: FC<SlotCardProps> = memo(
    ({
        item,
        idx,
        isAdaptive,
        isTabActive,
        canDrag,
        canControl,
        isSyncing,
        isHovered,
        isDragging,
        isCopied,
        qos,
        onCopyUuid,
        onDragStart,
        onDragEnd,
        onDragOverSlot,
        onDragLeaveSlot,
        onDropOnSlot,
        onToggleSpotlight,
        onToggleMute,
        onToggleVideoMute,
        onDisconnectParticipant,
    }) => {
        const reasonMeta = isAdaptive
            ? item.is_speaking
                ? { text: 'ĐANG NÓI', badgeClass: 'ops-badge--emerald' }
                : { text: 'AI AUTO', badgeClass: 'ops-badge--sky' }
            : REASON_LABELS[item.reason] ?? {
                  text: item.reason.toUpperCase(),
                  badgeClass: '',
              };

        const isPinned = !isAdaptive && item.reason === 'pinned';
        const isMainSpotlight = !isAdaptive && item.spotlight_state === 'active_main';
        const isQueuedSpotlight = !isAdaptive && item.spotlight_state === 'queued_pip';

        const accentTopColor = isHovered
            ? 'var(--status-info)'
            : item.is_speaking
                ? 'var(--status-success)'
                : isMainSpotlight
                    ? 'var(--status-warning)'
                    : isQueuedSpotlight
                        ? 'var(--status-queued)'
                        : isPinned
                            ? 'var(--status-pinned)'
                            : 'var(--status-info)';

        const cardBorderColor = isHovered
            ? 'var(--status-info)'
            : item.is_speaking
                ? 'var(--status-success)'
                : isMainSpotlight
                    ? 'var(--status-warning)'
                    : isQueuedSpotlight
                        ? 'var(--badge-orange-border)'
                        : isPinned
                            ? 'var(--badge-indigo-border)'
                            : 'var(--border-default)';

        const hasActions =
            canControl &&
            ((!isAdaptive && Boolean(onToggleSpotlight)) ||
                Boolean(onToggleMute) ||
                Boolean(onToggleVideoMute) ||
                Boolean(onDisconnectParticipant));

        return (
            <div
                className={`ops-slot-card${item.is_speaking ? ' slot-speaking' : ''}`}
                draggable={canDrag}
                onDragStart={(e) => onDragStart(e, item.uuid)}
                onDragEnd={onDragEnd}
                onDragOver={(e) => onDragOverSlot(e, idx)}
                onDragLeave={(e) => onDragLeaveSlot(e, idx)}
                onDrop={(e) => onDropOnSlot(e, idx)}
                style={{
                    ...styles.slotCard,
                    cursor: canDrag ? 'grab' : 'default',
                    opacity: isDragging ? 0.45 : 1,
                    backgroundColor: isHovered ? 'var(--surface-hover-drop)' : 'var(--surface-card)',
                    borderColor: cardBorderColor,
                }}
            >
                <div style={{ ...styles.cardTopAccent, backgroundColor: accentTopColor }} />

                <div style={styles.slotCardTop}>
                    <span style={styles.slotNumberWrap}>
                        {canDrag && <GripVertical size={12} color="var(--text-dim)" />}
                        <span style={styles.slotNumberText}>
                            {isAdaptive
                                ? `#${item.slot + 1}`
                                : item.slot_type === 'main'
                                    ? `MAIN #${item.slot + 1}`
                                    : `PiP #${item.slot + 1}`}
                        </span>
                    </span>
                    <div
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        draggable={false}
                        onMouseDown={stopMouseDown}
                        onDragStart={preventDragStart}
                    >
                        <span className={`ops-badge ${reasonMeta.badgeClass}`}>{reasonMeta.text}</span>
                        <button
                            type="button"
                            draggable={false}
                            title={isCopied ? 'Đã copy UUID' : `Copy UUID: ${item.uuid}`}
                            onClick={(e) => {
                                e.stopPropagation();
                                onCopyUuid(item.uuid);
                            }}
                            style={styles.copyBtn}
                        >
                            {isCopied ? <Check size={11} color="var(--text-success)" /> : <Copy size={11} />}
                        </button>
                    </div>
                </div>

                <div style={styles.participantName} title={item.name}>
                    {item.name}
                </div>
                <div style={styles.participantAddr} title={item.address ?? item.uuid}>
                    {item.address || '—'}
                </div>

                <div style={styles.statusRow}>
                    <span
                        className={`ops-badge ${
                            item.role === 'chair' ? 'ops-badge--amber' : ''
                        }`}
                    >
                        {formatRoleLabel(item.role)}
                    </span>
                    {item.protocol && <span className="ops-badge">{item.protocol.toUpperCase()}</span>}
                    <LiveDuration startTime={item.start_time} paused={!isTabActive} />
                </div>

                <div style={styles.flagsRow}>
                    {item.is_speaking && (
                        <span className="ops-badge ops-badge--emerald">
                            <Volume2 size={11} /> Đang nói
                        </span>
                    )}
                    {!isAdaptive && item.is_spotlighted && !isQueuedSpotlight && (
                        <span className="ops-badge ops-badge--amber">
                            <Star size={11} /> Spotlight
                        </span>
                    )}
                    {isQueuedSpotlight && (
                        <span
                            className="ops-badge ops-badge--orange"
                            title="Đã bật Spotlight nhưng tất cả các ô chính đã kín — sẽ tự động lên ô chính ngay khi 1 ô chính tắt Spotlight"
                        >
                            <Clock size={11} /> Đang chờ Spotlight (Queued
                            {item.spotlight_queue_position ? ` #${item.spotlight_queue_position}` : ''})
                        </span>
                    )}
                    {item.is_presenting && (
                        <span className="ops-badge ops-badge--sky">
                            <Monitor size={11} /> Share
                        </span>
                    )}
                    {item.hand_raised && (
                        <span className="ops-badge ops-badge--orange">
                            <Hand size={11} /> Giơ tay
                        </span>
                    )}
                    {item.is_muted && (
                        <span className="ops-badge ops-badge--red">
                            <MicOff size={11} /> Mute
                        </span>
                    )}
                    {item.is_video_muted && (
                        <span className="ops-badge ops-badge--pink">
                            <VideoOff size={11} /> No Cam
                        </span>
                    )}
                    {qos && (
                        <span
                            className="ops-badge"
                            style={{
                                backgroundColor: QOS_BADGE_STYLES[qos.quality].bg,
                                borderColor: QOS_BADGE_STYLES[qos.quality].border,
                                color: QOS_BADGE_STYLES[qos.quality].color,
                            }}
                            title={`Tx: ${qos.txBitrateKbps} kbps | Rx: ${qos.rxBitrateKbps} kbps | Loss: ${qos.maxPacketLossPct}% | Jitter: ${qos.maxJitterMs}ms | ${qos.videoResolution || '—'}`}
                        >
                            {QOS_BADGE_STYLES[qos.quality].label} ({qos.maxPacketLossPct}%)
                        </span>
                    )}
                </div>

                {hasActions && (
                    <div
                        style={styles.cardActions}
                        draggable={false}
                        onMouseDown={stopMouseDown}
                        onDragStart={preventDragStart}
                    >
                        {!isAdaptive && onToggleSpotlight && (
                            <button
                                type="button"
                                draggable={false}
                                disabled={isSyncing}
                                title={item.is_spotlighted ? 'Bỏ Spotlight' : 'Bật Spotlight'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleSpotlight(item.uuid, !item.is_spotlighted);
                                }}
                                style={{
                                    ...styles.actionBtn,
                                    backgroundColor: item.is_spotlighted
                                        ? 'var(--status-warning-end)'
                                        : 'var(--surface-elevated)',
                                    borderColor: item.is_spotlighted
                                        ? 'var(--status-warning-end)'
                                        : 'var(--border-default)',
                                    color: item.is_spotlighted ? 'var(--status-fg)' : 'var(--text-primary)',
                                }}
                            >
                                <Star size={12} style={{ flexShrink: 0 }} />
                                <span style={styles.btnLabelTrunc}>
                                    {item.is_spotlighted ? 'Bỏ Spot' : 'Spotlight'}
                                </span>
                            </button>
                        )}
                        {onToggleMute && (
                            <button
                                type="button"
                                draggable={false}
                                disabled={isSyncing}
                                title={item.is_muted ? 'Mở tiếng (unmute)' : 'Tắt tiếng (mute)'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleMute(item.uuid, !item.is_muted);
                                }}
                                style={{
                                    ...styles.actionBtn,
                                    backgroundColor: item.is_muted
                                        ? 'var(--status-danger-end)'
                                        : 'var(--surface-elevated)',
                                    borderColor: item.is_muted ? 'var(--status-danger-end)' : 'var(--border-default)',
                                    color: item.is_muted ? 'var(--status-fg)' : 'var(--text-primary)',
                                }}
                            >
                                {item.is_muted ? (
                                    <MicOff size={12} style={{ flexShrink: 0 }} />
                                ) : (
                                    <Mic size={12} style={{ flexShrink: 0 }} />
                                )}
                                <span style={styles.btnLabelTrunc}>
                                    {item.is_muted ? 'Unmute' : 'Mute'}
                                </span>
                            </button>
                        )}
                        {onToggleVideoMute && (
                            <button
                                type="button"
                                draggable={false}
                                disabled={isSyncing}
                                title={
                                    item.is_video_muted
                                        ? 'Mở hình (video_unmuted)'
                                        : 'Tắt hình (video_muted)'
                                }
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleVideoMute(item.uuid, !item.is_video_muted);
                                }}
                                style={{
                                    ...styles.iconActionBtn,
                                    backgroundColor: item.is_video_muted
                                        ? 'var(--status-video-off)'
                                        : 'var(--surface-elevated)',
                                    borderColor: item.is_video_muted
                                        ? 'var(--status-video-off)'
                                        : 'var(--border-default)',
                                    color: item.is_video_muted ? 'var(--status-fg)' : 'var(--text-secondary)',
                                }}
                            >
                                {item.is_video_muted ? <VideoOff size={13} /> : <Video size={13} />}
                            </button>
                        )}
                        {onDisconnectParticipant && (
                            <button
                                type="button"
                                draggable={false}
                                disabled={isSyncing}
                                title="Ngắt kết nối điểm cầu"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDisconnectParticipant(item.uuid);
                                }}
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                style={{ width: 32, height: 30, padding: 0, flexShrink: 0 }}
                            >
                                <PhoneOff size={13} />
                            </button>
                        )}
                    </div>
                )}
            </div>
        );
    },
    areSlotCardPropsEqual
);

const styles: Record<string, CSSProperties> = {
    slotCard: {
        border: '1px solid var(--border-default)',
        borderRadius: 9,
        padding: '10px 11px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    cardTopAccent: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 3,
    },
    slotCardTop: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 6,
    },
    slotNumberWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        whiteSpace: 'nowrap',
        minWidth: 0,
    },
    slotNumberText: {
        fontSize: 11.5,
        fontWeight: 800,
        color: 'var(--text-success)',
        letterSpacing: '0.02em',
        whiteSpace: 'nowrap',
    },
    participantName: {
        fontSize: 14,
        fontWeight: 700,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    participantAddr: {
        fontSize: 11.5,
        color: 'var(--text-muted)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    copyBtn: {
        background: 'transparent',
        border: 'none',
        color: 'var(--text-muted)',
        cursor: 'pointer',
        padding: 2,
        display: 'inline-flex',
        flexShrink: 0,
    },
    statusRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 5,
        alignItems: 'center',
    },
    flagsRow: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: 5,
        minHeight: 20,
    },
    cardActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
        paddingTop: 9,
        borderTop: '1px solid var(--border-subtle)',
    },
    actionBtn: {
        flex: '1 1 0',
        minWidth: 0,
        height: 30,
        padding: '0 8px',
        borderRadius: 7,
        border: '1px solid var(--border-default)',
        fontSize: 11.5,
        fontWeight: 600,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
    },
    btnLabelTrunc: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    iconActionBtn: {
        width: 32,
        height: 30,
        padding: 0,
        flexShrink: 0,
        borderRadius: 7,
        border: '1px solid var(--border-default)',
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
};
