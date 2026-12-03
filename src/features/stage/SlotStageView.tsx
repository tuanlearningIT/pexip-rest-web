import {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type DragEvent,
    type FC,
    type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';
import { DIAL_DRAG_MIME } from '@contracts/constants';
import type {
    ActiveSlotItem,
    LayoutGeometry,
    OverflowParticipantItem,
    RoomSlotsSnapshot,
} from '@/types/layout';
import type { StageNotice } from '@/types/pexip';
import { isAdaptiveLayout } from '@/utils/layout';
import { OverflowParticipantsBar } from './OverflowParticipantsBar';
import { StageKpiBar } from './StageKpiBar';
import { SvgStageCanvas } from './SvgStageCanvas';

const EMPTY_OVERFLOW: OverflowParticipantItem[] = [];
const SLOT_DRAG_MIME = 'application/x-pexip-slot-uuid';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isDialTargetDrag(e: DragEvent<HTMLDivElement>): boolean {
    return Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
}

export interface SlotStageViewProps {
    snapshot: RoomSlotsSnapshot | null;
    geometry?: LayoutGeometry;
    canControl: boolean;
    isSyncing?: boolean;
    isLayoutSyncing?: boolean;
    isSyncingMcu?: boolean;
    dragNotice?: StageNotice | null;
    overflowParticipants?: OverflowParticipantItem[];
    liveMonitorActive?: boolean;
    layoutPickerSlot?: ReactNode;
    onSyncMcuLayout?: () => void;
    onStartLiveMonitor?: () => void;
    onSwitchLayout?: (layout: string) => void;
    onReorderSlot?: (draggedUuid: string, targetSlotIndex: number) => void;
    onClearSpotlights?: () => void;
    onDismissNotice?: () => void;
}

const SlotStageViewComponent: FC<SlotStageViewProps> = ({
    snapshot,
    geometry,
    canControl,
    isSyncing = false,
    isLayoutSyncing = false,
    isSyncingMcu = false,
    dragNotice = null,
    overflowParticipants = EMPTY_OVERFLOW,
    liveMonitorActive = false,
    layoutPickerSlot,
    onSyncMcuLayout,
    onStartLiveMonitor,
    onSwitchLayout,
    onReorderSlot,
    onClearSpotlights,
    onDismissNotice,
}) => {
    const [draggedUuid, setDraggedUuid] = useState<string | null>(null);
    const [hoverSlotIndex, setHoverSlotIndex] = useState<number | null>(null);
    const draggedUuidRef = useRef<string | null>(null);

    const isAdaptive = Boolean(snapshot && isAdaptiveLayout(snapshot.layout));
    const canDrag = canControl && !isSyncing && !isAdaptive && Boolean(onReorderSlot);

    useEffect(() => {
        if (!draggedUuid) return;
        const clear = () => {
            draggedUuidRef.current = null;
            setDraggedUuid(null);
            setHoverSlotIndex(null);
        };
        window.addEventListener('dragend', clear);
        return () => window.removeEventListener('dragend', clear);
    }, [draggedUuid]);

    const handleDragStart = useCallback(
        (e: DragEvent<HTMLDivElement>, uuid: string) => {
            if (!canDrag) {
                e.preventDefault();
                return;
            }
            draggedUuidRef.current = uuid;
            setDraggedUuid(uuid);
            e.dataTransfer.setData(SLOT_DRAG_MIME, uuid);
            e.dataTransfer.setData('text/plain', uuid);
            e.dataTransfer.effectAllowed = 'move';
        },
        [canDrag]
    );

    const handleDragEnd = useCallback(() => {
        draggedUuidRef.current = null;
        setDraggedUuid(null);
        setHoverSlotIndex(null);
    }, []);

    const handleDragOverSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, slotIndex: number) => {
            if (!canDrag || isDialTargetDrag(e)) return;
            const hasSlotData =
                Boolean(draggedUuidRef.current) ||
                Array.from(e.dataTransfer.types).includes(SLOT_DRAG_MIME);
            if (!hasSlotData) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setHoverSlotIndex((prev) => (prev === slotIndex ? prev : slotIndex));
        },
        [canDrag]
    );

    const handleDragLeaveSlot = useCallback((e: DragEvent<HTMLDivElement>, slotIndex: number) => {
        if (isDialTargetDrag(e)) return;
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHoverSlotIndex((prev) => (prev === slotIndex ? null : prev));
        }
    }, []);

    const handleDropOnSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, targetSlotIndex: number) => {
            if (isDialTargetDrag(e)) return;
            const sourceUuid =
                e.dataTransfer.getData(SLOT_DRAG_MIME) || draggedUuidRef.current || '';
            draggedUuidRef.current = null;
            setDraggedUuid(null);
            setHoverSlotIndex(null);
            if (!canDrag || !onReorderSlot || !UUID_REGEX.test(sourceUuid)) return;
            e.preventDefault();
            e.stopPropagation();
            onReorderSlot(sourceUuid, targetSlotIndex);
        },
        [canDrag, onReorderSlot]
    );

    const slotByIndex = useMemo(() => {
        const map = new Map<number, ActiveSlotItem>();
        if (snapshot) {
            for (const item of snapshot.active_slots) {
                map.set(item.slot, item);
            }
        }
        return map;
    }, [snapshot]);

    if (!snapshot) {
        return (
            <div style={styles.emptyCard}>
                Chưa có dữ liệu phòng. Hãy kết nối phòng để mở luồng SSE và dựng sơ đồ vị trí điểm cầu realtime.
            </div>
        );
    }

    const effectiveDraggedUuid = canDrag ? draggedUuid : null;
    const effectiveHoverSlot = canDrag ? hoverSlotIndex : null;
    const hasAnySpotlight =
        snapshot.queued_spotlight_uuids.length > 0 ||
        snapshot.active_slots.some((s) => s.is_spotlighted || s.reason === 'pinned');

    return (
        <div style={styles.wrapper}>
            <StageKpiBar
                snapshot={snapshot}
                isAdaptive={isAdaptive}
                canControl={canControl}
                isSyncing={isSyncing}
                isSyncingMcu={isSyncingMcu}
                hasAnySpotlight={hasAnySpotlight}
                liveMonitorActive={liveMonitorActive}
                layoutPickerSlot={layoutPickerSlot}
                dragNotice={dragNotice}
                onSyncMcuLayout={onSyncMcuLayout}
                onStartLiveMonitor={onStartLiveMonitor}
                onSwitchLayout={onSwitchLayout}
                onClearSpotlights={onClearSpotlights}
                onDismissNotice={onDismissNotice}
            />

            {isLayoutSyncing ? (
                <div style={styles.svgLoadingBox}>
                    <Loader2 size={24} color="var(--text-accent)" className="ops-spin" />
                    <div style={styles.svgLoadingTitle}>
                        Đang đồng bộ vị trí chính xác từ Pexip MCU...
                    </div>
                    <div style={styles.svgLoadingSub}>
                        Tự động lấy thứ tự slot thật từ MCU rồi ngắt WebRTC ngay (không chiếm slot).
                    </div>
                </div>
            ) : (
                <>
                    {!isAdaptive && geometry && (
                        <SvgStageCanvas
                            geometry={geometry}
                            mainSlotCount={snapshot.main_slot_count}
                            slotByIndex={slotByIndex}
                            canDrag={canDrag}
                            hoverSlotIndex={effectiveHoverSlot}
                            draggedUuid={effectiveDraggedUuid}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            onDragOverSlot={handleDragOverSlot}
                            onDragLeaveSlot={handleDragLeaveSlot}
                            onDropOnSlot={handleDropOnSlot}
                        />
                    )}

                    {overflowParticipants.length > 0 && (
                        <OverflowParticipantsBar
                            items={overflowParticipants}
                            canDrag={canDrag}
                            draggedUuid={effectiveDraggedUuid}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                        />
                    )}
                </>
            )}
        </div>
    );
};

export const SlotStageView = memo(SlotStageViewComponent);

const styles: Record<string, CSSProperties> = {
    wrapper: { display: 'flex', flexDirection: 'column', gap: 10 },
    emptyCard: {
        padding: '22px 14px',
        textAlign: 'center',
        borderRadius: 'var(--radius-md)',
        border: '1px dashed var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        fontSize: 12.5,
    },
    svgLoadingBox: {
        padding: '30px 18px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 8,
        minHeight: 190,
    },
    svgLoadingTitle: {
        fontSize: 13.5,
        fontWeight: 700,
        color: 'var(--text-primary)',
    },
    svgLoadingSub: {
        fontSize: 11.5,
        color: 'var(--text-muted)',
        maxWidth: 460,
    },
};
