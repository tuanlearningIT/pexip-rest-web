import {
    memo,
    type CSSProperties,
    type DragEvent,
    type FC,
} from 'react';
import type { ActiveSlotItem, LayoutGeometry } from '@/types/layout';
import { SvgSlotTile } from './SvgSlotTile';

interface SvgStageCanvasProps {
    geometry: LayoutGeometry;
    mainSlotCount: number;
    slotByIndex: ReadonlyMap<number, ActiveSlotItem>;
    canDrag: boolean;
    hoverSlotIndex: number | null;
    draggedUuid: string | null;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
}

const SvgStageCanvasComponent: FC<SvgStageCanvasProps> = ({
    geometry,
    mainSlotCount,
    slotByIndex,
    canDrag,
    hoverSlotIndex,
    draggedUuid,
    onDragStart,
    onDragEnd,
    onDragOverSlot,
    onDragLeaveSlot,
    onDropOnSlot,
}) => {
    if (!geometry.canvasWidth || !geometry.canvasHeight || geometry.rects.length === 0) {
        return null;
    }

    const canvasX = geometry.canvasX ?? 0;
    const canvasY = geometry.canvasY ?? 0;
    const canvasW = geometry.canvasWidth;
    const canvasH = geometry.canvasHeight;
    const ratio = canvasW / canvasH;
    const isDense = geometry.rects.length >= 16;

    // Kích thước cân đối để quan sát rõ Sân khấu (tận dụng màn hình rộng) và vẫn thấy ngay bảng điểm cầu phía dưới
    const balancedMaxWidth = Math.max(520, Math.min(680, Math.round(360 * ratio)));

    return (
        <div style={styles.svgStageWrapper} data-testid="svg-stage-canvas">
            <div
                style={{
                    position: 'relative',
                    width: '100%',
                    maxWidth: balancedMaxWidth,
                    aspectRatio: `${canvasW} / ${canvasH}`,
                    backgroundColor: 'var(--surface-stage)',
                    borderRadius: 0,
                    border: '1px solid var(--border-default)',
                    overflow: 'hidden',
                }}
            >
                {geometry.rects.map((rect) => {
                    const occupant = slotByIndex.get(rect.slot);
                    return (
                        <SvgSlotTile
                            key={rect.slot}
                            rect={rect}
                            occupant={occupant}
                            isMainSlot={rect.slot < mainSlotCount}
                            canvasX={canvasX}
                            canvasY={canvasY}
                            canvasW={canvasW}
                            canvasH={canvasH}
                            isDense={isDense}
                            canDrag={canDrag}
                            isHovered={hoverSlotIndex === rect.slot}
                            isDragging={Boolean(occupant && draggedUuid === occupant.uuid)}
                            onDragStart={onDragStart}
                            onDragEnd={onDragEnd}
                            onDragOverSlot={onDragOverSlot}
                            onDragLeaveSlot={onDragLeaveSlot}
                            onDropOnSlot={onDropOnSlot}
                        />
                    );
                })}
            </div>
        </div>
    );
};

export const SvgStageCanvas = memo(SvgStageCanvasComponent);

const styles: Record<string, CSSProperties> = {
    svgStageWrapper: {
        padding: 4,
        borderRadius: 0,
        backgroundColor: 'var(--surface-stage-wrap)',
        border: '1px solid var(--border-default)',
        display: 'flex',
        justifyContent: 'center',
    },
};
