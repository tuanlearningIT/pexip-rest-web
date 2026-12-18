import { memo, type DragEvent } from 'react';
import { AudioLines, Clock, MicOff, Pin, Star, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ActiveSlotItem, SvgSlotRect } from '@/types/layout';

export interface SvgSlotTileProps {
    rect: SvgSlotRect;
    occupant?: ActiveSlotItem;
    isMainSlot: boolean;
    hasWallpaper?: boolean;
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
        prev.hasWallpaper === next.hasWallpaper &&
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

const UNPIN_BTN_BASE_CLASS =
    'p-0 border border-[var(--border-default)] bg-[var(--surface-panel)] text-[var(--text-muted)] inline-flex items-center justify-center cursor-pointer';

export const SvgSlotTile = memo<SvgSlotTileProps>(
    ({
        rect,
        occupant,
        isMainSlot,
        hasWallpaper = false,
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
        const { t } = useTranslation();
        const leftPct = ((rect.x - canvasX) / canvasW) * 100;
        const topPct = ((rect.y - canvasY) / canvasH) * 100;
        const widthPct = (rect.width / canvasW) * 100;
        const heightPct = (rect.height / canvasH) * 100;
        const area = (rect.width / canvasW) * (rect.height / canvasH);
        const slotZ = Math.max(1, 20 - Math.round(area * 20));

        const isMicro = heightPct < 27 || widthPct < 13;
        const isCompact = !isMicro && (heightPct < 34 || widthPct < 22);
        const isPinned = occupant?.reason === 'pinned';
        const isQueuedSpotlight = occupant?.spotlight_state === 'queued_pip';
        const isMainSpotlight = occupant?.spotlight_state === 'active_main';
        const hasSpotlightFlag = isMainSpotlight || (!isQueuedSpotlight && Boolean(occupant?.is_spotlighted));
        const isSpeaking = Boolean(occupant?.is_speaking);
        const canUnpin = Boolean(isPinned && canDrag && onUnpinSlot);
        const showMainBadge = isMainSlot && Boolean(occupant);
        const slotRoleLabel = showMainBadge
            ? t('room.stage.mainBadge', { slot: rect.slot + 1 })
            : t('room.stage.slotNumber', { slot: rect.slot + 1 });

        const borderWidth = isHovered || isSpeaking || isMainSpotlight ? 1.5 : 1;
        const tileBorder = isHovered
            ? `${borderWidth}px dashed var(--accent-primary)`
            : occupant
                ? isQueuedSpotlight
                    ? `${borderWidth}px dashed var(--badge-amber-border)`
                    : `${borderWidth}px solid ${
                          isSpeaking
                              ? 'color-mix(in srgb, var(--status-success) 68%, var(--border-default))'
                              : isMainSpotlight
                                  ? 'color-mix(in srgb, var(--status-warning) 68%, var(--border-default))'
                                  : isPinned
                                      ? 'color-mix(in srgb, var(--accent-primary) 72%, var(--border-default))'
                                      : 'var(--border-strong, var(--border-default))'
                      }`
                : '1px solid var(--border-default)';

        const statusSubtitle = isSpeaking
            ? t('room.stage.speakingTag')
            : isQueuedSpotlight
                ? t('room.stage.queuedSpotlightTag', {
                      pos: occupant?.spotlight_queue_position ? ` #${occupant.spotlight_queue_position}` : '',
                  })
                : isPinned
                    ? t('room.stage.pinnedTag')
                    : hasSpotlightFlag
                        ? t('room.stage.spotlightTag')
                        : t('room.stage.autoTag');

        return (
            <div
                draggable={Boolean(occupant && canDrag)}
                onDragStart={(e) => occupant && onDragStart(e, occupant.uuid)}
                onDragEnd={onDragEnd}
                onDragEnter={(e) => onDragOverSlot(e, rect.slot)}
                onDragOver={(e) => onDragOverSlot(e, rect.slot)}
                onDragLeave={(e) => onDragLeaveSlot(e, rect.slot)}
                onDrop={(e) => onDropOnSlot(e, rect.slot)}
                className={`absolute box-border transition-opacity duration-120 ease-in-out ${
                    isMicro ? 'p-[1.5px]' : isCompact ? 'p-[2px]' : 'p-[3px]'
                } ${occupant && canDrag ? 'cursor-grab' : 'cursor-default'} ${
                    isDragging ? 'opacity-45' : 'opacity-100'
                }`}
                style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${widthPct}%`,
                    height: `${heightPct}%`,
                    zIndex: slotZ,
                }}
            >
                <div
                    className={`w-full h-full box-border flex justify-between overflow-hidden select-none transition-[background,border-color] duration-120 ease-in-out ${
                        isSpeaking ? 'slot-speaking ' : ''
                    }${
                        isMicro
                            ? 'flex-row items-center gap-1 px-[5px] py-0.5'
                            : isCompact
                                ? 'flex-col gap-[1px] px-[5px] py-0.5'
                                : 'flex-col gap-1 px-2.5 py-2'
                    }`}
                    title={
                        occupant
                            ? `${slotRoleLabel}: ${occupant.name} (${statusSubtitle})${canDrag ? t('room.stage.dragTileHint') : ''}`
                            : `${slotRoleLabel}: ${t('room.stage.emptyTile')}${canDrag ? t('room.stage.emptyTileDropHint') : ''}`
                    }
                    style={{
                        background: isHovered
                            ? 'var(--surface-hover-drop)'
                            : isSpeaking
                                ? hasWallpaper
                                    ? 'color-mix(in srgb, var(--status-success) 14%, var(--surface-stage-tile-glass))'
                                    : 'color-mix(in srgb, var(--status-success) 10%, var(--surface-stage-tile))'
                                : occupant
                                    ? hasWallpaper
                                        ? 'var(--surface-stage-tile-glass)'
                                        : 'var(--surface-stage-tile)'
                                    : hasWallpaper
                                        ? 'var(--surface-stage-tile-glass-empty)'
                                        : 'var(--surface-stage-tile-empty)',
                        border: tileBorder,
                    }}
                >
                    {isMicro ? (
                        <>
                            <span
                                className={`ops-mono ops-tabular text-[9px] font-bold px-1 border leading-[14px] shrink-0 ${
                                    isMainSlot
                                        ? 'bg-[var(--badge-sky-bg)] text-[var(--badge-sky-text)] border-[var(--badge-sky-border)]'
                                        : occupant
                                            ? 'bg-[var(--surface-sub)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                                            : 'bg-[var(--surface-sub)] text-[var(--text-dim)] border-[var(--border-subtle)]'
                                }`}
                            >
                                #{rect.slot + 1}
                            </span>
                            {occupant ? (
                                <span className="text-[10.5px] font-bold text-[var(--text-primary)] truncate leading-[1.2] flex-1 min-w-0">
                                    {occupant.name}
                                </span>
                            ) : widthPct >= 14 ? (
                                <span className="text-[10px] text-[var(--text-dim)] truncate leading-[1.2] flex-1 min-w-0">
                                    {t('room.stage.emptyTile')}
                                </span>
                            ) : null}
                            <span className="inline-flex items-center gap-0.5 shrink-0">
                                {isSpeaking && <AudioLines size={9} className="text-[var(--badge-emerald-text)]" />}
                                {occupant?.is_muted && <MicOff size={9} className="text-[var(--status-danger)]" />}
                                {isPinned && <Pin size={8.5} className="text-[var(--accent-primary)]" />}
                                {canUnpin && (
                                    <button
                                        type="button"
                                        className={`${UNPIN_BTN_BASE_CLASS} w-[13px] h-[13px]`}
                                        title={t('room.stage.unpinSlotTitle', { slot: rect.slot + 1 })}
                                        aria-label={t('room.stage.unpinSlotTitle', { slot: rect.slot + 1 })}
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
                            <div className="flex items-center justify-between gap-1 shrink-0">
                                <span
                                    className={`ops-mono ops-tabular text-[10px] font-bold px-1.5 py-[1px] border leading-[15px] ${
                                        showMainBadge
                                            ? 'bg-[var(--badge-sky-bg)] text-[var(--badge-sky-text)] border-[var(--badge-sky-border)]'
                                            : 'bg-[var(--surface-sub)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                                    }`}
                                >
                                    {slotRoleLabel}
                                </span>

                                {occupant && (
                                    <span className="inline-flex gap-[3px] items-center shrink-0">
                                        {isSpeaking && (
                                            <span title={t('room.stage.speakingTag')} className="inline-flex text-[var(--badge-emerald-text)]">
                                                <AudioLines size={isCompact ? 10 : 12} />
                                            </span>
                                        )}
                                        {hasSpotlightFlag && (
                                            <span title={t('room.stage.spotlightTag')} className="inline-flex text-[var(--badge-amber-text)]">
                                                <Star size={isCompact ? 10 : 11} />
                                            </span>
                                        )}
                                        {isQueuedSpotlight && (
                                            <span
                                                title={t('room.stage.queuedSpotlightTag', { pos: '' })}
                                                className="inline-flex items-center gap-0.5 text-[9.5px] text-[var(--badge-orange-text)]"
                                            >
                                                <Clock size={10} />
                                                {occupant.spotlight_queue_position ? `Q${occupant.spotlight_queue_position}` : 'Q'}
                                            </span>
                                        )}
                                        {occupant.is_muted && (
                                            <span title={t('room.stage.mutedTag')} className="inline-flex text-[var(--status-danger)]">
                                                <MicOff size={isCompact ? 10 : 11} />
                                            </span>
                                        )}
                                        {isPinned && (
                                            <span title={t('room.stage.fixedPinnedTag')} className="inline-flex text-[var(--accent-primary)]">
                                                <Pin size={10} />
                                            </span>
                                        )}
                                        {canUnpin && (
                                            <button
                                                type="button"
                                                className={`${UNPIN_BTN_BASE_CLASS} w-4 h-4`}
                                                title={t('room.stage.unpinSlotTitle', { slot: rect.slot + 1 })}
                                                aria-label={t('room.stage.unpinSlotTitle', { slot: rect.slot + 1 })}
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

                            <div className="min-w-0 flex flex-col gap-[1px]">
                                {isHovered ? (
                                    <div
                                        className={`font-medium text-[var(--text-primary)] truncate ${
                                            isCompact ? 'text-[10.5px]' : 'text-[11.5px]'
                                        }`}
                                    >
                                        {t('room.stage.dropIntoSlot', { slot: rect.slot + 1 })}
                                    </div>
                                ) : occupant ? (
                                    <>
                                        <div
                                            className={`font-bold text-[var(--text-primary)] truncate leading-[1.15] ${
                                                isCompact ? 'text-[10.5px]' : 'text-[12px]'
                                            }`}
                                        >
                                            {occupant.name}
                                        </div>
                                        {!isCompact && (
                                            <div
                                                className={`text-[10px] leading-[1.15] ${
                                                    isSpeaking
                                                        ? 'text-[var(--badge-emerald-text)] font-semibold'
                                                        : isPinned
                                                            ? 'text-[var(--text-accent)] font-normal'
                                                            : 'text-[var(--text-muted)] font-normal'
                                                }`}
                                            >
                                                {statusSubtitle}
                                            </div>
                                        )}
                                    </>
                                ) : (
                                    <div
                                        className={`text-[var(--text-muted)] leading-[1.15] ${
                                            isCompact ? 'text-[10px]' : 'text-[11.5px]'
                                        }`}
                                    >
                                        {t('room.stage.emptyTile')}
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
