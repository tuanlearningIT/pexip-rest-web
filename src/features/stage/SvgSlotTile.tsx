import { memo, type DragEvent } from 'react';
import { Clock, MicOff, Star, Volume2 } from 'lucide-react';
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
    isFullscreen: boolean;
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
        prev.isFullscreen === next.isFullscreen &&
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
        isFullscreen,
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
        const isCompactTile = !isFullscreen && (heightPct < 16 || widthPct < 15);
        const isSmallSlot = heightPct < 16 || widthPct < 15;
        const isPinned = occupant?.reason === 'pinned';
        const isQueuedSpotlight = occupant?.spotlight_state === 'queued_pip';
        const isMainSpotlight = occupant?.spotlight_state === 'active_main';
        const hasSpotlightFlag = isMainSpotlight || (!isQueuedSpotlight && Boolean(occupant?.is_spotlighted));
        const slotRoleLabel = isMainSlot ? `Main Slot #${rect.slot + 1}` : `Ô phụ (PiP) #${rect.slot + 1}`;

        const borderWidth = isCompactTile && !occupant && !isHovered ? 1 : isCompactTile ? 1.5 : 2;
        const tileBorder = isHovered
            ? `${borderWidth}px solid var(--status-info)`
            : occupant
                ? isQueuedSpotlight
                    ? `${borderWidth}px dashed var(--status-queued)`
                    : `${borderWidth}px solid ${
                          occupant.is_speaking
                              ? 'var(--status-success)'
                              : isMainSpotlight
                                  ? 'var(--status-warning)'
                                  : isPinned
                                      ? 'var(--status-pinned)'
                                      : 'var(--status-info)'
                      }`
                : '1px dashed var(--border-default)';

        return (
            <div
                className={occupant?.is_speaking ? 'slot-speaking' : undefined}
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
                    padding: isFullscreen ? 5 : isDense ? 2 : 4,
                    cursor: occupant && canDrag ? 'grab' : 'default',
                    opacity: isDragging ? 0.45 : 1,
                    transition: 'opacity 0.12s ease',
                }}
            >
                <div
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
                        borderRadius: isCompactTile ? 5 : isDense ? 7 : 9,
                        padding: isCompactTile ? '2px 5px' : isSmallSlot ? '5px 8px' : '8px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: isCompactTile ? 1 : 2,
                        overflow: 'hidden',
                        background: isHovered
                            ? 'var(--surface-hover-drop)'
                            : occupant
                                ? 'var(--surface-stage-tile)'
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
                            fontSize: isCompactTile ? 9.5 : isSmallSlot ? 11 : 12,
                            lineHeight: 1.1,
                            color: isHovered
                                ? 'var(--text-accent)'
                                : occupant
                                    ? 'var(--text-success)'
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
                                    padding: isSmallSlot ? '1px 5px' : '2px 6px',
                                    borderRadius: 4,
                                }}
                            >
                                {isMainSlot && !isSmallSlot ? `MAIN #${rect.slot + 1}` : `#${rect.slot + 1}`}
                            </span>
                        )}
                        {occupant && (
                            <span style={{ display: 'flex', gap: 3, alignItems: 'center', flexShrink: 0 }}>
                                {hasSpotlightFlag && (
                                    <Star size={isCompactTile ? 9.5 : isSmallSlot ? 12 : 14} color="var(--status-warning)" />
                                )}
                                {isQueuedSpotlight && (
                                    <span
                                        style={{
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: 2,
                                            fontSize: isCompactTile ? 8.5 : 10,
                                            color: 'var(--status-queued)',
                                        }}
                                    >
                                        <Clock size={isCompactTile ? 9 : 11} color="var(--status-queued)" />
                                        {occupant.spotlight_queue_position
                                            ? `Q${occupant.spotlight_queue_position}`
                                            : 'Q'}
                                    </span>
                                )}
                                {occupant.is_speaking && (
                                    <Volume2 size={isCompactTile ? 9.5 : isSmallSlot ? 12 : 14} color="var(--status-success)" />
                                )}
                                {occupant.is_muted && (
                                    <MicOff size={isCompactTile ? 9.5 : isSmallSlot ? 12 : 14} color="var(--status-danger)" />
                                )}
                            </span>
                        )}
                    </div>
                    <div
                        style={{
                            fontSize: isFullscreen
                                ? widthPct > 35
                                    ? 22
                                    : isSmallSlot
                                        ? 13
                                        : 16
                                : widthPct > 35
                                    ? 16
                                    : isCompactTile
                                        ? 10.5
                                        : 13,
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
