import {
    memo,
    useMemo,
    type DragEvent,
    type FC,
} from 'react';
import { useOpsAuth } from '@/context/OpsBackendContext';
import type { ActiveSlotItem, LayoutGeometry, SvgSlotRect } from '@/types/layout';
import { safeTrim } from '@/utils/formatters';
import { SvgSlotTile } from './SvgSlotTile';

interface SvgStageCanvasProps {
    geometry: LayoutGeometry;
    mainSlotCount: number;
    slotByIndex: ReadonlyMap<number, ActiveSlotItem>;
    expanded?: boolean;
    canDrag: boolean;
    hoverSlotIndex: number | null;
    draggedUuid: string | null;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onUnpinSlot?: (slotIndex: number) => void;
}

/**
 * Loại bỏ các khe hở (gutter) thừa có sẵn trong SVG của Pexip để các ô liền nhau khít cạnh như Vinteo,
 * đồng thời giữ nguyên các ô PiP chồng lớp (nếu có).
 */
function snapFlushRects(rects: SvgSlotRect[], minX: number, minY: number, tightW: number, tightH: number): SvgSlotRect[] {
    if (rects.length <= 1) return rects;
    const eps = 1e-3;
    const maxGapX = tightW * 0.14;
    const maxGapY = tightH * 0.14;
    const maxX = minX + tightW;
    const maxY = minY + tightH;

    const overlaps = (a: SvgSlotRect, b: SvgSlotRect) =>
        a.x < b.x + b.width - eps &&
        a.x + a.width > b.x + eps &&
        a.y < b.y + b.height - eps &&
        a.y + a.height > b.y + eps;

    const snapped = rects.map((r, i) => {
        const hasOverlap = rects.some((o, j) => j !== i && overlaps(r, o));
        if (hasOverlap) return { orig: r, left: r.x, right: r.x + r.width, top: r.y, bottom: r.y + r.height, hasOverlap: true };

        let nearestLeft: number | null = null;
        let nearestRight: number | null = null;
        let nearestTop: number | null = null;
        let nearestBottom: number | null = null;

        for (let j = 0; j < rects.length; j++) {
            if (j === i) continue;
            const o = rects[j];
            if (overlaps(r, o)) continue;

            const overlapY = o.y < r.y + r.height - eps && o.y + o.height > r.y + eps;
            if (overlapY) {
                const oRight = o.x + o.width;
                if (oRight <= r.x + eps && (nearestLeft === null || oRight > nearestLeft)) {
                    nearestLeft = oRight;
                }
                if (o.x >= r.x + r.width - eps && (nearestRight === null || o.x < nearestRight)) {
                    nearestRight = o.x;
                }
            }

            const overlapX = o.x < r.x + r.width - eps && o.x + o.width > r.x + eps;
            if (overlapX) {
                const oBottom = o.y + o.height;
                if (oBottom <= r.y + eps && (nearestTop === null || oBottom > nearestTop)) {
                    nearestTop = oBottom;
                }
                if (o.y >= r.y + r.height - eps && (nearestBottom === null || o.y < nearestBottom)) {
                    nearestBottom = o.y;
                }
            }
        }

        const left =
            nearestLeft !== null && r.x - nearestLeft <= maxGapX
                ? (nearestLeft + r.x) / 2
                : r.x - minX <= tightW * 0.03
                    ? minX
                    : r.x;
        const right =
            nearestRight !== null && nearestRight - (r.x + r.width) <= maxGapX
                ? (r.x + r.width + nearestRight) / 2
                : maxX - (r.x + r.width) <= tightW * 0.03
                    ? maxX
                    : r.x + r.width;
        const top =
            nearestTop !== null && r.y - nearestTop <= maxGapY
                ? (nearestTop + r.y) / 2
                : r.y - minY <= tightH * 0.03
                    ? minY
                    : r.y;
        const bottom =
            nearestBottom !== null && nearestBottom - (r.y + r.height) <= maxGapY
                ? (r.y + r.height + nearestBottom) / 2
                : maxY - (r.y + r.height) <= tightH * 0.03
                    ? maxY
                    : r.y + r.height;

        return { orig: r, left, right, top, bottom, hasOverlap: false };
    });

    // Đồng bộ mép chung cho các ô vốn nằm cùng 1 hàng/cột (vd #2..#8 trong layout 1:7)
    const alignTolY = tightH * 0.005;
    const alignTolX = tightW * 0.005;
    return snapped.map((item) => {
        if (item.hasOverlap) return item.orig;
        let { left, right, top, bottom } = item;
        for (const other of snapped) {
            if (other.hasOverlap) continue;
            if (Math.abs(other.orig.y - item.orig.y) <= alignTolY && other.top < top) top = other.top;
            if (Math.abs(other.orig.y + other.orig.height - (item.orig.y + item.orig.height)) <= alignTolY && other.bottom > bottom) bottom = other.bottom;
            if (Math.abs(other.orig.x - item.orig.x) <= alignTolX && other.left < left) left = other.left;
            if (Math.abs(other.orig.x + other.orig.width - (item.orig.x + item.orig.width)) <= alignTolX && other.right > right) right = other.right;
        }
        return {
            ...item.orig,
            x: left,
            y: top,
            width: Math.max(eps, right - left),
            height: Math.max(eps, bottom - top),
        };
    });
}

const SvgStageCanvasComponent: FC<SvgStageCanvasProps> = ({
    geometry,
    mainSlotCount,
    slotByIndex,
    expanded = false,
    canDrag,
    hoverSlotIndex,
    draggedUuid,
    onDragStart,
    onDragEnd,
    onDragOverSlot,
    onDragLeaveSlot,
    onDropOnSlot,
    onUnpinSlot,
}) => {
    const { branding } = useOpsAuth();
    const layoutMetrics = useMemo(() => {
        if (!geometry.canvasWidth || !geometry.canvasHeight || geometry.rects.length === 0) {
            return null;
        }
        const minX = Math.min(...geometry.rects.map((r) => r.x));
        const minY = Math.min(...geometry.rects.map((r) => r.y));
        const maxX = Math.max(...geometry.rects.map((r) => r.x + r.width));
        const maxY = Math.max(...geometry.rects.map((r) => r.y + r.height));
        const tightW = Math.max(1, maxX - minX);
        const tightH = Math.max(1, maxY - minY);
        const isDefaultThreeSlot = geometry.maxSlots === 3 && geometry.rects.length === 3;
        const flushedRects = isDefaultThreeSlot
            ? geometry.rects
            : snapFlushRects(geometry.rects, minX, minY, tightW, tightH);
        const minHFrac = Math.min(...flushedRects.map((r) => r.height / tightH));
        const areas = flushedRects.map((r) => Math.max(0, r.width * r.height));
        const maxArea = Math.max(...areas, 0);
        const minArea = Math.min(...areas, maxArea);
        const allEqualArea = maxArea > 0 && minArea >= maxArea * 0.95;
        return { minX, minY, tightW, tightH, flushedRects, minHFrac, allEqualArea };
    }, [geometry.canvasHeight, geometry.canvasWidth, geometry.maxSlots, geometry.rects]);

    if (!layoutMetrics) {
        return null;
    }

    const { minX, minY, tightW, tightH, flushedRects, minHFrac, allEqualArea } = layoutMetrics;
    const totalSlots = flushedRects.length;
    const canvasHeight = expanded
        ? '100%'
        : Math.min(320, Math.max(totalSlots <= 4 ? 236 : 205, Math.round(28 / Math.max(0.05, minHFrac))));

    const hasWallpaper = Boolean(safeTrim(branding.backgroundUrl));
    const stageBgStyle = hasWallpaper
        ? {
              backgroundImage: `linear-gradient(var(--stage-wallpaper-scrim), var(--stage-wallpaper-scrim)), url("${branding.backgroundUrl}")`,
          }
        : undefined;

    return (
        <div
            className={`${
                totalSlots <= 4 ? 'p-3' : 'p-1.5'
            } border border-[var(--border-default)] bg-[var(--surface-stage)] bg-cover bg-center bg-no-repeat flex items-center justify-center ${
                expanded ? 'flex-1 min-h-0 overflow-hidden' : ''
            }`}
            style={stageBgStyle}
            data-testid="svg-stage-canvas"
        >
            <div
                className={`relative w-full max-h-full overflow-hidden ${
                    expanded ? 'ops-stage-canvas--expanded' : 'mx-auto'
                }`}
                style={{ height: canvasHeight }}
            >
                {flushedRects.map((rect) => {
                    const occupant = slotByIndex.get(rect.slot);
                    return (
                        <SvgSlotTile
                            key={rect.slot}
                            rect={rect}
                            occupant={occupant}
                            isMainSlot={!allEqualArea && rect.slot < mainSlotCount && mainSlotCount < totalSlots}
                            hasWallpaper={hasWallpaper}
                            canvasX={minX}
                            canvasY={minY}
                            canvasW={tightW}
                            canvasH={tightH}
                            canDrag={canDrag}
                            isHovered={hoverSlotIndex === rect.slot}
                            isDragging={Boolean(occupant && draggedUuid === occupant.uuid)}
                            onDragStart={onDragStart}
                            onDragEnd={onDragEnd}
                            onDragOverSlot={onDragOverSlot}
                            onDragLeaveSlot={onDragLeaveSlot}
                            onDropOnSlot={onDropOnSlot}
                            onUnpinSlot={onUnpinSlot}
                        />
                    );
                })}
            </div>
        </div>
    );
};

export const SvgStageCanvas = memo(SvgStageCanvasComponent);
