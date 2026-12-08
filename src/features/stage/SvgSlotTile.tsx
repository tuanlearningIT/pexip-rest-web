import { memo, type CSSProperties, type DragEvent } from 'react';
import { AudioLines, Clock, MicOff, Pin, Star, X } from 'lucide-react';
import type { ActiveSlotItem, SvgSlotRect } from '@/types/layout';

export interface SvgSlotTileProps {
    rect: SvgSlotRect;
    occupant?: ActiveSlotItem;
    isMainSlot: boolean;
    canvasX: number;
    canvasY: number;
    canvasW: number;
    canvasH: number;
    canDrag: boolean;
    isHovered: boolean;
    isDragging: boolean;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onUnpinSlot?: (slotIndex: number) => void;
}

function areOccupantsEqual(a?: ActiveSlotItem, b?: ActiveSlotItem): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.uuid === b.uuid &&
        a.name === b.name &&
        a.reason === b.reason &&
        a.is_speaking === b.is_speaking &&
        a.is_muted === b.is_muted &&
        a.is_spotlighted === b.is_spotlighted &&
        a.spotlight_state === b.spotlight_state &&
        a.spotlight_queue_position === b.spotlight_queue_position
    );
}

function areSvgSlotTilePropsEqual(prev: SvgSlotTileProps, next: SvgSlotTileProps): boolean {
    return (
        prev.rect.slot === next.rect.slot &&
        prev.rect.x === next.rect.x &&
        prev.rect.y === next.rect.y &&
        prev.rect.width === next.rect.width &&
        prev.rect.height === next.rect.height &&
        prev.isMainSlot === next.isMainSlot &&
        prev.canvasX === next.canvasX &&
        prev.canvasY === next.canvasY &&
        prev.canvasW === next.canvasW &&
        prev.canvasH === next.canvasH &&
        prev.canDrag === next.canDrag &&
        prev.isHovered === next.isHovered &&
        prev.isDragging === next.isDragging &&
        prev.onDragStart === next.onDragStart &&
        prev.onDragEnd === next.onDragEnd &&
        prev.onDragOverSlot === next.onDragOverSlot &&
        prev.onDragLeaveSlot === next.onDragLeaveSlot &&
        prev.onDropOnSlot === next.onDropOnSlot &&
        prev.onUnpinSlot === next.onUnpinSlot &&
        areOccupantsEqual(prev.occupant, next.occupant)
    );
}

export const SvgSlotTile = memo<SvgSlotTileProps>(
    ({
        rect,
        occupant,
        isMainSlot,
        canvasX,
        canvasY,
        canvasW,
        canvasH,
        canDrag,
        isHovered,
        isDragging,
        onDragStart,
        onDragEnd,
        onDragOverSlot,
        onDragLeaveSlot,
        onDropOnSlot,
        onUnpinSlot,
    }) => {
        const leftPct = ((rect.x - canvasX) / canvasW) * 100;
        const topPct = ((rect.y - canvasY) / canvasH) * 100;
        const widthPct = (rect.width / canvasW) * 100;
        const heightPct = (rect.height / canvasH) * 100;
        const area = (rect.width / canvasW) * (rect.height / canvasH);
        const slotZ = Math.max(1, 20 - Math.round(area * 20));

        const isMicro = heightPct < 21 || widthPct < 13;
        const isCompact = !isMicro && (heightPct < 28 || widthPct < 22);
        const isPinned = occupant?.reason === 'pinned';
        const isQueuedSpotlight = occupant?.spotlight_state === 'queued_pip';
        const isMainSpotlight = occupant?.spotlight_state === 'active_main';
        const hasSpotlightFlag = isMainSpotlight || (!isQueuedSpotlight && Boolean(occupant?.is_spotlighted));
        const isSpeaking = Boolean(occupant?.is_speaking);
        const canUnpin = Boolean(isPinned && canDrag && onUnpinSlot);
        const slotRoleLabel = isMainSlot ? `MAIN #${rect.slot + 1}` : `#${rect.slot + 1}`;

        const borderWidth = isHovered || isSpeaking || isMainSpotlight ? 1.5 : 1;
        const tileBorder = isHovered
            ? `${borderWidth}px dashed var(--accent-primary)`
            : occupant
                ? isQueuedSpotlight
                    ? `${borderWidth}px dashed var(--status-warning)`
                    : `${borderWidth}px solid ${
                          isSpeaking
                              ? 'var(--status-success)'
                              : isMainSpotlight
                                  ? 'var(--status-warning)'
                                  : isPinned
                                      ? 'var(--accent-primary)'
                                      : 'var(--border-strong, var(--border-default))'
                      }`
                : '1px solid var(--border-default)';

        const statusSubtitle = isSpeaking
            ? 'Đang nói'
            : isQueuedSpotlight
                ? `Chờ Spotlight${occupant?.spotlight_queue_position ? ` #${occupant.spotlight_queue_position}` : ''}`
                : isPinned
                    ? 'Đã ghim'
                    : hasSpotlightFlag
                        ? 'Spotlight'
                        : 'Tự động';

        return (
            <div
                draggable={Boolean(occupant && canDrag)}
                onDragStart={(e) => occupant && onDragStart(e, occupant.uuid)}
                onDragEnd={onDragEnd}
                onDragEnter={(e) => onDragOverSlot(e, rect.slot)}
                onDragOver={(e) => onDragOverSlot(e, rect.slot)}
                onDragLeave={(e) => onDragLeaveSlot(e, rect.slot)}
                onDrop={(e) => onDropOnSlot(e, rect.slot)}
                style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    zIndex: slotZ,
                    padding: 0,
                    cursor: occupant && canDrag ? 'grab' : 'default',
                    opacity: isDragging ? 0.45 : 1,
                    transition: 'opacity 0.12s ease',
                    boxSizing: 'border-box',
                }}
            >
                <div
                    className={isSpeaking ? 'slot-speaking' : undefined}
                    title={
                        occupant
                            ? `${slotRoleLabel}: ${occupant.name} (${statusSubtitle})${canDrag ? ' — kéo để chuyển ô' : ''}`
                            : `${slotRoleLabel}: Trống${canDrag ? ' — thả điểm cầu vào đây để ghim' : ''}`
                    }
                    style={{
                        width: '100%',
                        height: '100%',
                        boxSizing: 'border-box',
                        borderRadius: 0,
                        padding: isMicro ? '2px 5px' : isCompact ? '2px 5px' : '4px 6px',
                        display: 'flex',
                        flexDirection: isMicro ? 'row' : 'column',
                        alignItems: isMicro ? 'center' : undefined,
                        justifyContent: 'space-between',
                        gap: isMicro ? 4 : isCompact ? 1 : 2,
                        overflow: 'hidden',
                        userSelect: 'none',
                        background: isHovered
                            ? 'var(--surface-hover-drop)'
                            : isSpeaking
                                ? 'color-mix(in srgb, var(--status-success) 10%, var(--surface-panel))'
                                : occupant
                                    ? 'var(--surface-panel)'
                                    : 'var(--surface-stage-tile-empty)',
                        border: tileBorder,
                        transition: 'background 0.12s ease, border-color 0.12s ease',
                    }}
                >
                    {isMicro ? (
                        <>
                            <span
                                className="ops-mono ops-tabular"
                                style={{
                                    ...styles.slotTag,
                                    fontSize: 9,
                                    lineHeight: '14px',
                                    backgroundColor: isMainSlot ? 'var(--badge-sky-bg)' : 'var(--surface-sub)',
                                    color: isMainSlot ? 'var(--badge-sky-text)' : occupant ? 'var(--text-secondary)' : 'var(--text-dim)',
                                    borderColor: isMainSlot ? 'var(--badge-sky-border)' : 'var(--border-subtle)',
                                    flexShrink: 0,
                                }}
                            >
                                #{rect.slot + 1}
                            </span>
                            {occupant ? (
                                <span
                                    style={{
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                        color: 'var(--text-primary)',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        lineHeight: 1.2,
                                        flex: 1,
                                        minWidth: 0,
                                    }}
                                >
                                    {occupant.name}
                                </span>
                            ) : widthPct >= 14 ? (
                                <span
                                    style={{
                                        fontSize: 10,
                                        color: 'var(--text-dim)',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        lineHeight: 1.2,
                                        flex: 1,
                                        minWidth: 0,
                                    }}
                                >
                                    Trống
                                </span>
                            ) : null}
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                                {isSpeaking && <AudioLines size={9} color="var(--badge-emerald-text)" />}
                                {occupant?.is_muted && <MicOff size={9} color="var(--status-danger)" />}
                                {isPinned && <Pin size={8.5} color="var(--accent-primary)" />}
                                {canUnpin && (
                                    <button
                                        type="button"
                                        style={{ ...styles.unpinBtn, width: 13, height: 13 }}
                                        title={`Bỏ ghim ô #${rect.slot + 1}`}
                                        aria-label={`Bỏ ghim ô #${rect.slot + 1}`}
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onUnpinSlot?.(rect.slot);
                                        }}
                                    >
                                        <X size={8} />
                                    </button>
                                )}
                            </span>
                        </>
                    ) : (
                        <>
                            <div style={styles.slotTop}>
                                <span
                                    className="ops-mono ops-tabular"
                                    style={{
                                        ...styles.slotTag,
                                        backgroundColor: isMainSlot ? 'var(--badge-sky-bg)' : 'var(--surface-sub)',
                                        color: isMainSlot ? 'var(--badge-sky-text)' : 'var(--text-muted)',
                                        borderColor: isMainSlot ? 'var(--badge-sky-border)' : 'var(--border-subtle)',
                                    }}
                                >
                                    {slotRoleLabel}
                                </span>

                                {occupant && (
                                    <span style={{ display: 'inline-flex', gap: 3, alignItems: 'center', flexShrink: 0 }}>
                                        {isSpeaking && (
                                            <span title="Đang nói" style={{ display: 'inline-flex', color: 'var(--badge-emerald-text)' }}>
                                                <AudioLines size={isCompact ? 10 : 12} />
                                            </span>
                                        )}
                                        {hasSpotlightFlag && (
                                            <span title="Spotlight" style={{ display: 'inline-flex', color: 'var(--badge-amber-text)' }}>
                                                <Star size={isCompact ? 10 : 11} />
                                            </span>
                                        )}
                                        {isQueuedSpotlight && (
                                            <span
                                                title="Chờ Spotlight"
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 2,
                                                    fontSize: 9.5,
                                                    color: 'var(--badge-orange-text)',
                                                }}
                                            >
                                                <Clock size={10} />
                                                {occupant.spotlight_queue_position ? `Q${occupant.spotlight_queue_position}` : 'Q'}
                                            </span>
                                        )}
                                        {occupant.is_muted && (
                                            <span title="Đang tắt mic" style={{ display: 'inline-flex', color: 'var(--status-danger)' }}>
                                                <MicOff size={isCompact ? 10 : 11} />
                                            </span>
                                        )}
                                        {isPinned && (
                                            <span title="Đang ghim cố định" style={{ display: 'inline-flex', color: 'var(--accent-primary)' }}>
                                                <Pin size={10} />
                                            </span>
                                        )}
                                        {canUnpin && (
                                            <button
                                                type="button"
                                                style={styles.unpinBtn}
                                                title={`Bỏ ghim ô #${rect.slot + 1}`}
                                                aria-label={`Bỏ ghim ô #${rect.slot + 1}`}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onUnpinSlot?.(rect.slot);
                                                }}
                                            >
                                                <X size={10} />
                                            </button>
                                        )}
                                    </span>
                                )}
                            </div>

                            <div style={styles.slotBottom}>
                                {isHovered ? (
                                    <div
                                        style={{
                                            fontSize: isCompact ? 10.5 : 12,
                                            fontWeight: 700,
                                            color: 'var(--text-accent-strong)',
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        Thả vào #{rect.slot + 1}
                                    </div>
                                ) : occupant ? (
                                    <>
                                        <div
                                            style={{
                                                fontSize: isCompact ? 10.5 : 12,
                                                fontWeight: 700,
                                                color: 'var(--text-primary)',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                lineHeight: 1.15,
                                            }}
                                        >
                                            {occupant.name}
                                        </div>
                                        {!isCompact && (
                                            <div
                                                style={{
                                                    fontSize: 10,
                                                    color: isSpeaking
                                                        ? 'var(--badge-emerald-text)'
                                                        : isPinned
                                                            ? 'var(--text-accent)'
                                                            : 'var(--text-muted)',
                                                    fontWeight: isSpeaking ? 600 : 400,
                                                    lineHeight: 1.15,
                                                }}
                                            >
                                                {statusSubtitle}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div style={{ fontSize: isCompact ? 10 : 11, color: 'var(--text-dim)', lineHeight: 1.15 }}>
                                        Trống
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>
        );
    },
    areSvgSlotTilePropsEqual
);

const styles: Record<string, CSSProperties> = {
    slotTop: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 4,
        flexShrink: 0,
    },
    slotTag: {
        fontSize: 9.5,
        fontWeight: 700,
        padding: '0 4px',
        border: '1px solid var(--border-subtle)',
        lineHeight: '15px',
        whiteSpace: 'nowrap',
        flexShrink: 0,
    },
    slotBottom: {
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
    },
    unpinBtn: {
        width: 16,
        height: 16,
        padding: 0,
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-panel)',
        color: 'var(--text-muted)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    },
};
