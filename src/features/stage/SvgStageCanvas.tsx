import {
    memo,
    useCallback,
    useEffect,
    useState,
    type CSSProperties,
    type DragEvent,
    type FC,
} from 'react';
import { Maximize2 } from 'lucide-react';
import type { ActiveSlotItem, LayoutGeometry } from '@/types/layout';
import { StageFullscreenModal } from './StageFullscreenModal';
import { SvgSlotTile } from './SvgSlotTile';

type InlineStageSize = 'md' | 'lg';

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
    const [inlineSize, setInlineSize] = useState<InlineStageSize>('md');
    const [isFullscreen, setIsFullscreen] = useState(false);

    useEffect(() => {
        if (!isFullscreen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsFullscreen(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isFullscreen]);

    const closeFullscreen = useCallback(() => setIsFullscreen(false), []);

    if (!geometry.canvasWidth || !geometry.canvasHeight || geometry.rects.length === 0) {
        return null;
    }

    const canvasX = geometry.canvasX ?? 0;
    const canvasY = geometry.canvasY ?? 0;
    const canvasW = geometry.canvasWidth;
    const canvasH = geometry.canvasHeight;
    const ratio = canvasW / canvasH;
    const isDense = geometry.rects.length >= 16;

    const inlineMaxWidth: number | string =
        inlineSize === 'lg'
            ? '100%'
            : Math.max(520, Math.min(620, Math.round(335 * ratio)));

    const renderTiles = (fullscreenMode: boolean) =>
        geometry.rects.map((rect) => {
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
                    isFullscreen={fullscreenMode}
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
        });

    return (
        <div>
            <div style={styles.sectionHeaderRow}>
                <div style={styles.sectionSubTitle}>
                    Sân khấu tỷ lệ thực · {geometry.rects.length} ô
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div className="ops-segmented">
                        <button
                            type="button"
                            onClick={() => setInlineSize('md')}
                            className={`ops-segmented__btn${inlineSize === 'md' ? ' ops-segmented__btn--active' : ''}`}
                            style={{ padding: '2px 8px', fontSize: 11 }}
                            title="Khung sân khấu gọn — chừa không gian cho bảng Điểm cầu bên dưới"
                        >
                            Gọn
                        </button>
                        <button
                            type="button"
                            onClick={() => setInlineSize('lg')}
                            className={`ops-segmented__btn${inlineSize === 'lg' ? ' ops-segmented__btn--active' : ''}`}
                            style={{ padding: '2px 8px', fontSize: 11 }}
                            title="Mở rộng kín chiều ngang khung điều hành"
                        >
                            Lớn
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsFullscreen(true)}
                        className="ops-btn ops-btn--xs"
                        title="Phóng to Sân khấu toàn màn hình (Esc để đóng)"
                    >
                        <Maximize2 size={11} /> Toàn màn hình
                    </button>
                </div>
            </div>
            <div style={styles.svgStageWrapper}>
                <div
                    style={{
                        position: 'relative',
                        width: '100%',
                        maxWidth: inlineMaxWidth,
                        aspectRatio: `${canvasW} / ${canvasH}`,
                        backgroundColor: 'var(--surface-stage)',
                        borderRadius: 10,
                        border: '1px solid var(--border-default)',
                        boxShadow: 'inset 0 0 0 1px var(--border-subtle)',
                        overflow: 'hidden',
                    }}
                >
                    {renderTiles(false)}
                </div>
            </div>
            {isFullscreen && (
                <StageFullscreenModal
                    slotCount={geometry.rects.length}
                    canDrag={canDrag}
                    canvasW={canvasW}
                    canvasH={canvasH}
                    onClose={closeFullscreen}
                >
                    {renderTiles(true)}
                </StageFullscreenModal>
            )}
        </div>
    );
};

export const SvgStageCanvas = memo(SvgStageCanvasComponent);

const styles: Record<string, CSSProperties> = {
    sectionHeaderRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        marginBottom: 8,
        flexWrap: 'wrap',
    },
    sectionSubTitle: {
        fontSize: 12.5,
        fontWeight: 700,
        color: 'var(--text-secondary)',
    },
    svgStageWrapper: {
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        padding: 8,
        backgroundColor: 'var(--surface-stage-wrap)',
        borderRadius: 12,
        border: '1px solid var(--border-subtle)',
    },
};
