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
import { AudioLines, Loader2, Pin, X } from 'lucide-react';
import { DIAL_DRAG_MIME } from '@contracts/constants';
import type { DialTarget } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
    getActiveSlotDrag,
    getSingleDialDrag,
    hasActiveDialDrag,
    hasActiveSlotDrag,
    isGroupDialDrag,
    setActiveDialDrag,
    setActiveSlotDrag,
    SLOT_DRAG_MIME,
} from '@/constants/dnd';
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
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isDialTargetDrag(e: DragEvent<HTMLDivElement>): boolean {
    return hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
}

export interface SlotStageViewProps {
    snapshot: RoomSlotsSnapshot | null;
    geometry?: LayoutGeometry;
    compact?: boolean;
    expanded?: boolean;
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
    onDialToSlot?: (target: DialTarget, targetSlotIndex: number) => void;
    onUnpinSlot?: (slotIndex: number) => void;
    onClearSpotlights?: () => void;
    onDismissNotice?: () => void;
}

const SlotStageViewComponent: FC<SlotStageViewProps> = ({
    snapshot,
    geometry,
    compact = false,
    expanded = false,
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
    onDialToSlot,
    onUnpinSlot,
    onClearSpotlights,
    onDismissNotice,
}) => {
    const [draggedUuid, setDraggedUuid] = useState<string | null>(null);
    const [hoverSlotIndex, setHoverSlotIndex] = useState<number | null>(null);
    const [confirmClearAll, setConfirmClearAll] = useState(false);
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
            setActiveSlotDrag(uuid);
            setDraggedUuid(uuid);
            e.dataTransfer.setData(SLOT_DRAG_MIME, uuid);
            e.dataTransfer.setData('text/plain', uuid);
            e.dataTransfer.effectAllowed = 'move';
        },
        [canDrag]
    );

    const handleDragEnd = useCallback(() => {
        draggedUuidRef.current = null;
        setActiveSlotDrag(null);
        setDraggedUuid(null);
        setHoverSlotIndex(null);
    }, []);

    const handleDragOverSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, slotIndex: number) => {
            if (!canDrag) return;
            if (isGroupDialDrag()) return;
            const singleDial = getSingleDialDrag();
            if (singleDial && onDialToSlot) {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
                setHoverSlotIndex((prev) => (prev === slotIndex ? prev : slotIndex));
                return;
            }
            if (isDialTargetDrag(e)) return;
            const hasSlotData =
                Boolean(draggedUuidRef.current) ||
                hasActiveSlotDrag() ||
                Array.from(e.dataTransfer.types).includes(SLOT_DRAG_MIME);
            if (!hasSlotData) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            setHoverSlotIndex((prev) => (prev === slotIndex ? prev : slotIndex));
        },
        [canDrag, onDialToSlot]
    );

    const handleDragLeaveSlot = useCallback((e: DragEvent<HTMLDivElement>, slotIndex: number) => {
        if (isGroupDialDrag()) return;
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
            return;
        }
        setHoverSlotIndex((prev) => (prev === slotIndex ? null : prev));
    }, []);

    const handleDropOnSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, targetSlotIndex: number) => {
            if (isGroupDialDrag()) return;
            const singleDial = getSingleDialDrag();
            if (singleDial && canDrag && onDialToSlot) {
                e.preventDefault();
                e.stopPropagation();
                setActiveDialDrag(null);
                setHoverSlotIndex(null);
                onDialToSlot(singleDial, targetSlotIndex);
                return;
            }
            if (isDialTargetDrag(e)) return;
            const sourceUuid =
                e.dataTransfer.getData(SLOT_DRAG_MIME) ||
                draggedUuidRef.current ||
                getActiveSlotDrag() ||
                '';
            draggedUuidRef.current = null;
            setActiveSlotDrag(null);
            setDraggedUuid(null);
            setHoverSlotIndex(null);
            if (!canDrag || !onReorderSlot || !UUID_REGEX.test(sourceUuid)) return;
            e.preventDefault();
            e.stopPropagation();
            onReorderSlot(sourceUuid, targetSlotIndex);
        },
        [canDrag, onDialToSlot, onReorderSlot]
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

    const handleRequestClearAll = useCallback(() => setConfirmClearAll(true), []);
    const handleCancelClearAll = useCallback(() => setConfirmClearAll(false), []);
    const handleConfirmClearAll = useCallback(() => {
        setConfirmClearAll(false);
        onClearSpotlights?.();
    }, [onClearSpotlights]);

    if (!snapshot) {
        return (
            <div style={styles.emptyCard}>
                Chưa có dữ liệu phòng. Hãy kết nối phòng để mở luồng SSE và dựng sơ đồ vị trí điểm cầu realtime.
            </div>
        );
    }

    const effectiveDraggedUuid = canDrag ? draggedUuid : null;
    const effectiveHoverSlot = canDrag ? hoverSlotIndex : null;
    const pinnedOrSpotCount =
        snapshot.active_slots.filter((s) => s.reason === 'pinned' || s.is_spotlighted).length +
        snapshot.queued_spotlight_uuids.length;
    const hasAnySpotlight = pinnedOrSpotCount > 0;

    const compactStripSlot = compact ? (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                overflowX: 'auto',
                minWidth: 0,
                flex: 1,
                paddingBottom: 1,
            }}
        >
            {!isAdaptive && geometry && geometry.rects.length > 0 ? (
                geometry.rects.map((rect) => {
                    const occupant = slotByIndex.get(rect.slot);
                    const isPinned = occupant?.reason === 'pinned';
                    const isSpeaking = Boolean(occupant?.is_speaking);
                    const isHover = effectiveHoverSlot === rect.slot;
                    const canUnpin = Boolean(isPinned && canDrag && onUnpinSlot);
                    return (
                        <div
                            key={rect.slot}
                            draggable={Boolean(occupant && canDrag)}
                            onDragStart={(e) => occupant && handleDragStart(e, occupant.uuid)}
                            onDragEnd={handleDragEnd}
                            onDragEnter={(e) => handleDragOverSlot(e, rect.slot)}
                            onDragOver={(e) => handleDragOverSlot(e, rect.slot)}
                            onDragLeave={(e) => handleDragLeaveSlot(e, rect.slot)}
                            onDrop={(e) => handleDropOnSlot(e, rect.slot)}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '2px 6px',
                                borderRadius: 'var(--radius-sm)',
                                userSelect: 'none',
                                border: `1px solid ${
                                    isHover
                                        ? 'var(--accent-primary)'
                                        : isSpeaking
                                            ? 'var(--status-success)'
                                            : isPinned
                                                ? 'var(--accent-primary)'
                                                : 'var(--border-default)'
                                }`,
                                backgroundColor: isHover
                                    ? 'var(--surface-hover-drop)'
                                    : isSpeaking
                                        ? 'color-mix(in srgb, var(--status-success) 12%, var(--surface-panel))'
                                        : occupant
                                            ? 'var(--surface-panel)'
                                            : 'var(--surface-sub)',
                                fontSize: 10.5,
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                                cursor: occupant && canDrag ? 'grab' : 'default',
                            }}
                            title={
                                occupant
                                    ? `#${rect.slot + 1}: ${occupant.name}`
                                    : `Ô #${rect.slot + 1} trống — thả điểm cầu vào để ghim`
                            }
                        >
                            <span
                                className="ops-mono ops-tabular"
                                style={{
                                    fontSize: 9.5,
                                    fontWeight: 700,
                                    color: rect.slot < snapshot.main_slot_count ? 'var(--badge-sky-text)' : 'var(--text-muted)',
                                }}
                            >
                                #{rect.slot + 1}
                            </span>
                            {isSpeaking && <AudioLines size={10} color="var(--badge-emerald-text)" />}
                            {isPinned && <Pin size={9} color="var(--accent-primary)" />}
                            <span
                                style={{
                                    fontWeight: occupant ? 700 : 400,
                                    color: occupant ? 'var(--text-primary)' : 'var(--text-dim)',
                                    maxWidth: 110,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                }}
                            >
                                {occupant ? occupant.name : 'Trống'}
                            </span>
                            {canUnpin && (
                                <button
                                    type="button"
                                    style={{
                                        border: 'none',
                                        background: 'transparent',
                                        color: 'var(--text-muted)',
                                        cursor: 'pointer',
                                        padding: 0,
                                        display: 'inline-flex',
                                    }}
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
                        </div>
                    );
                })
            ) : (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Bố cục tự động ({snapshot.active_slots.length} trên sân khấu)
                </span>
            )}
        </div>
    ) : null;

    return (
        <div style={expanded ? { ...styles.wrapper, flex: 1, minHeight: 0 } : styles.wrapper}>
            <StageKpiBar
                snapshot={snapshot}
                isAdaptive={isAdaptive}
                canControl={canControl}
                isSyncing={isSyncing}
                isSyncingMcu={isSyncingMcu}
                hasAnySpotlight={hasAnySpotlight}
                pinnedCount={pinnedOrSpotCount}
                compact={compact}
                compactStripSlot={compactStripSlot}
                liveMonitorActive={liveMonitorActive}
                layoutPickerSlot={layoutPickerSlot}
                dragNotice={dragNotice}
                onSyncMcuLayout={onSyncMcuLayout}
                onStartLiveMonitor={onStartLiveMonitor}
                onSwitchLayout={onSwitchLayout}
                onClearSpotlights={onClearSpotlights ? handleRequestClearAll : undefined}
                onDismissNotice={onDismissNotice}
            />

            {!compact &&
                (isLayoutSyncing ? (
                    <div
                        style={{
                            ...styles.svgLoadingBox,
                            ...(expanded ? { flex: 1, minHeight: 0 } : { height: 205 }),
                        }}
                    >
                        <Loader2 size={22} color="var(--text-accent)" className="ops-spin" />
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
                                expanded={expanded}
                                canDrag={canDrag}
                                hoverSlotIndex={effectiveHoverSlot}
                                draggedUuid={effectiveDraggedUuid}
                                onDragStart={handleDragStart}
                                onDragEnd={handleDragEnd}
                                onDragOverSlot={handleDragOverSlot}
                                onDragLeaveSlot={handleDragLeaveSlot}
                                onDropOnSlot={handleDropOnSlot}
                                onUnpinSlot={onUnpinSlot}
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
                ))}

            {confirmClearAll && (
                <ConfirmDialog
                    title={pinnedOrSpotCount === 1 ? 'Bỏ ghim ô bố cục' : 'Bỏ ghim tất cả các ô'}
                    message={
                        pinnedOrSpotCount === 1
                            ? 'Bạn có chắc muốn bỏ ghim ô đang cố định để hệ thống tự động sắp xếp lại bố cục?'
                            : `Bạn có chắc muốn bỏ ghim tất cả ${pinnedOrSpotCount} ô đang cố định & Spotlight để hệ thống tự động sắp xếp lại bố cục?`
                    }
                    confirmLabel={pinnedOrSpotCount === 1 ? 'Bỏ ghim' : 'Bỏ ghim tất cả'}
                    danger
                    onCancel={handleCancelClearAll}
                    onConfirm={handleConfirmClearAll}
                />
            )}
        </div>
    );
};

export const SlotStageView = memo(SlotStageViewComponent);

const styles: Record<string, CSSProperties> = {
    wrapper: { display: 'flex', flexDirection: 'column', gap: 5 },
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
        padding: '16px 18px',
        border: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        gap: 6,
        minHeight: 0,
        overflow: 'hidden',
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
