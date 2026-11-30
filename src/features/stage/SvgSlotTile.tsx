import { memo, type DragEvent } from 'react';
import { AudioLines, Clock, MicOff, Star } from 'lucide-react';
import type { ActiveSlotItem, SvgSlotRect } from '@/types/layout';

export interface SvgSlotTileProps {
    rect: SvgSlotRect;
    occupant?: ActiveSlotItem;
    isMainSlot: boolean;
    canvasX: number;
    canvasY: number;
    canvasW: number;
    canvasH: number;
    isDense: boolean;
    canDrag: boolean;
    isHovered: boolean;
    isDragging: boolean;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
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
        prev.isDense === next.isDense &&
        prev.canDrag === next.canDrag &&
        prev.isHovered === next.isHovered &&
        prev.isDragging === next.isDragging &&
        prev.onDragStart === next.onDragStart &&
        prev.onDragEnd === next.onDragEnd &&
        prev.onDragOverSlot === next.onDragOverSlot &&
        prev.onDragLeaveSlot === next.onDragLeaveSlot &&
        prev.onDropOnSlot === next.onDropOnSlot &&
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
        isDense,
        canDrag,
        isHovered,
        isDragging,
        onDragStart,
        onDragEnd,
        onDragOverSlot,
        onDragLeaveSlot,
        onDropOnSlot,
    }) => {
        const leftPct = ((rect.x - canvasX) / canvasW) * 100;
        const topPct = ((rect.y - canvasY) / canvasH) * 100;
        const widthPct = (rect.width / canvasW) * 100;
        const heightPct = (rect.height / canvasH) * 100;
        const isCompactTile = heightPct < 16 || widthPct < 15;
        const isSmallSlot = isCompactTile;
        const isPinned = occupant?.reason === 'pinned';
        const isQueuedSpotlight = occupant?.spotlight_state === 'queued_pip';
        const isMainSpotlight = occupant?.spotlight_state === 'active_main';
        const hasSpotlightFlag = isMainSpotlight || (!isQueuedSpotlight && Boolean(occupant?.is_spotlighted));
        const slotRoleLabel = isMainSlot ? `Main Slot #${rect.slot + 1}` : `Ô phụ (PiP) #${rect.slot + 1}`;

        const borderWidth = isHovered || occupant?.is_speaking || isMainSpotlight ? 1.5 : 1;
        const tileBorder = isHovered
            ? `${borderWidth}px solid var(--accent-primary)`
            : occupant
                ? isQueuedSpotlight
                    ? `${borderWidth}px dashed var(--status-warning)`
                    : `${borderWidth}px solid ${
                          occupant.is_speaking
                              ? 'var(--status-success)'
                              : isMainSpotlight
                                  ? 'var(--status-warning)'
                                  : isPinned
                                      ? 'var(--accent-primary)'
                                      : 'var(--border-strong)'
                      }`
                : '1px solid var(--border-subtle)';

        return (
            <div
                draggable={Boolean(occupant && canDrag)}
                onDragStart={(e) => occupant && onDragStart(e, occupant.uuid)}
                onDragEnd={onDragEnd}
                onDragOver={(e) => onDragOverSlot(e, rect.slot)}
                onDragLeave={(e) => onDragLeaveSlot(e, rect.slot)}
                onDrop={(e) => onDropOnSlot(e, rect.slot)}
                style={{
                    position: 'absolute',
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    padding: isDense ? 2 : 4,
                    cursor: occupant && canDrag ? 'grab' : 'default',
                    opacity: isDragging ? 0.45 : 1,
                    transition: 'opacity 0.12s ease',
                }}
            >
                <div
                    className={occupant?.is_speaking ? 'slot-speaking' : undefined}
                    title={
                        occupant
                            ? `${slotRoleLabel}: ${occupant.name}${
                                  isQueuedSpotlight
                                      ? ` — Đang chờ Spotlight (Queued${
                                            occupant.spotlight_queue_position
                                                ? ` #${occupant.spotlight_queue_position}`
                                                : ''
                                        })`
                                      : ` (${occupant.reason})`
                              }${canDrag ? ' — kéo để chuyển ô' : ''}`
                            : `${slotRoleLabel}: Trống${canDrag ? ' — thả điểm cầu vào đây' : ''}`
                    }
                    style={{
                        width: '100%',
                        height: '100%',
                        borderRadius: 0,
                        padding: isCompactTile ? '2px 4px' : isSmallSlot ? '4px 6px' : '5px 7px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: isCompactTile ? 1 : 2,
                        overflow: 'hidden',
                        background: isHovered
                            ? 'var(--surface-hover-drop)'
                            : occupant?.is_speaking
                                ? 'color-mix(in srgb, var(--status-success) 10%, var(--surface-panel))'
                                : occupant
                                    ? 'var(--surface-panel)'
                                    : 'var(--surface-stage-tile-empty)',
                        border: tileBorder,
                        transition: 'background 0.12s ease, border-color 0.12s ease',
                    }}
                >
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 3,
                            minHeight: 0,
                            flexShrink: 0,
                            fontSize: isCompactTile ? 8.5 : isSmallSlot ? 9 : 9.5,
                            lineHeight: 1.1,
                            color: isHovered
                                ? 'var(--text-accent)'
                                : occupant
                                    ? 'var(--text-secondary)'
                                    : 'var(--text-dim)',
                            fontWeight: 700,
                        }}
                    >
                        {isCompactTile ? (
                            <span className="ops-tabular" style={{ opacity: occupant ? 1 : 0.78 }}>
                                #{rect.slot + 1}
                            </span>
                        ) : (
                            <span
                                className="ops-tabular"
                                style={{
                                    backgroundColor: 'var(--surface-sub)',
                                    border: '1px solid var(--border-subtle)',
                                    padding: isSmallSlot ? '1px 3px' : '1px 4px',
                                    borderRadius: 0,
                                }}
                            >
                                {isMainSlot && !isSmallSlot ? `MAIN #${rect.slot + 1}` : `#${rect.slot + 1}`}
                            </span>
                        )}
                        {occupant && (
                            <span style={{ display: 'flex', gap: 3, alignItems: 'center', flexShrink: 0 }}>
                                {hasSpotlightFlag && (
                                    <Star size={isCompactTile ? 9 : isSmallSlot ? 11 : 12} color="var(--badge-amber-text)" />
                                )}
                                {isQueuedSpotlight && (
                                    <span
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 2,
                                            fontSize: isCompactTile ? 8 : 9.5,
                                            color: 'var(--badge-orange-text)',
                                        }}
                                    >
                                        <Clock size={isCompactTile ? 8.5 : 10} color="var(--badge-orange-text)" />
                                        {occupant.spotlight_queue_position
                                            ? `Q${occupant.spotlight_queue_position}`
                                            : 'Q'}
                                    </span>
                                )}
                                {occupant.is_speaking && (
                                    <AudioLines size={isCompactTile ? 9 : isSmallSlot ? 11 : 12} color="var(--badge-emerald-text)" />
                                )}
                                {occupant.is_muted && (
                                    <MicOff size={isCompactTile ? 9 : isSmallSlot ? 11 : 12} color="var(--badge-red-text)" />
                                )}
                            </span>
                        )}
                    </div>
                    <div
                        style={{
                            fontSize:
                                widthPct > 35
                                    ? 13
                                    : isCompactTile
                                        ? 9.5
                                        : 11.5,
                            lineHeight: 1.15,
                            fontWeight: occupant ? 600 : 500,
                            color: isHovered
                                ? 'var(--text-accent-strong)'
                                : occupant
                                    ? 'var(--text-primary)'
                                    : 'var(--text-dim)',
                            opacity: occupant || isHovered ? 1 : 0.72,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                        }}
                    >
                        {isHovered ? `Thả vào #${rect.slot + 1}` : occupant ? occupant.name : isCompactTile ? 'Trống' : 'Ô trống'}
                    </div>
                </div>
            </div>
        );
    },
    areSvgSlotTilePropsEqual
);
