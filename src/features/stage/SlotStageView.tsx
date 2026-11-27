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
} from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import type {
    ActiveSlotItem,
    LayoutGeometry,
    OverflowParticipantItem,
    RoomSlotsSnapshot,
} from '../../types/layout';
import type { ConnectTimingMetrics, ParticipantQosSummary, StageNotice } from '../../types/pexip';
import { isAdaptiveLayout } from '../../utils/layout';
import { OverflowParticipantsBar } from './OverflowParticipantsBar';
import { EmptySlotCard, SlotCard } from './SlotCard';
import { StageKpiBar } from './StageKpiBar';
import { SvgStageCanvas } from './SvgStageCanvas';

const EMPTY_OVERFLOW: OverflowParticipantItem[] = [];

export interface SlotStageViewProps {
    snapshot: RoomSlotsSnapshot | null;
    geometry?: LayoutGeometry;
    canControl: boolean;
    renderMode?: 'full' | 'stage' | 'cards';
    isTabActive?: boolean;
    isSyncing?: boolean;
    isLayoutSyncing?: boolean;
    isSyncingMcu?: boolean;
    dragNotice?: StageNotice | null;
    connectTiming?: ConnectTimingMetrics | null;
    pinnedSlotMap?: Record<number, string>;
    overflowParticipants?: OverflowParticipantItem[];
    qosByUuid?: Record<string, ParticipantQosSummary>;
    liveMonitorActive?: boolean;
    onSyncMcuLayout?: () => void;
    onRefresh?: () => void;
    onStartLiveMonitor?: () => void;
    onSwitchLayout?: (layout: string) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onToggleMute?: (uuid: string, muted: boolean) => void;
    onToggleVideoMute?: (uuid: string, videoMuted: boolean) => void;
    onDisconnectParticipant?: (uuid: string) => void;
    onReorderSlot?: (draggedUuid: string, targetSlotIndex: number) => void;
    onClearSpotlights?: () => void;
    onDismissNotice?: () => void;
}

const SlotStageViewComponent: FC<SlotStageViewProps> = ({
    snapshot,
    geometry,
    canControl,
    renderMode = 'full',
    isTabActive = true,
    isSyncing = false,
    isLayoutSyncing = false,
    isSyncingMcu = false,
    dragNotice = null,
    connectTiming = null,
    pinnedSlotMap,
    overflowParticipants = EMPTY_OVERFLOW,
    qosByUuid,
    liveMonitorActive = false,
    onSyncMcuLayout,
    onRefresh,
    onStartLiveMonitor,
    onSwitchLayout,
    onToggleSpotlight,
    onToggleMute,
    onToggleVideoMute,
    onDisconnectParticipant,
    onReorderSlot,
    onClearSpotlights,
    onDismissNotice,
}) => {
    const [copiedUuid, setCopiedUuid] = useState<string | null>(null);
    const [draggedUuid, setDraggedUuid] = useState<string | null>(null);
    const [hoverSlotIndex, setHoverSlotIndex] = useState<number | null>(null);
    const [showEmptySlots, setShowEmptySlots] = useState(false);
    const copyTimerRef = useRef<number | null>(null);
    const draggedUuidRef = useRef<string | null>(null);

    useEffect(() => {
        draggedUuidRef.current = draggedUuid;
    }, [draggedUuid]);

    useEffect(
        () => () => {
            if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        },
        []
    );

    const handleCopyUuid = useCallback((uuid: string) => {
        if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(uuid).catch(() => undefined);
        }
        setCopiedUuid(uuid);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
            setCopiedUuid((prev) => (prev === uuid ? null : prev));
        }, 1600);
    }, []);

    const isAdaptive = Boolean(snapshot && isAdaptiveLayout(snapshot.layout));
    const canDrag = canControl && !isSyncing && !isAdaptive && Boolean(onReorderSlot);

    const handleDragStart = useCallback(
        (e: DragEvent<HTMLDivElement>, uuid: string) => {
            if (!canDrag) {
                e.preventDefault();
                return;
            }
            setDraggedUuid(uuid);
            e.dataTransfer.setData('text/plain', uuid);
            e.dataTransfer.effectAllowed = 'move';
        },
        [canDrag]
    );

    const handleDragEnd = useCallback(() => {
        setDraggedUuid(null);
        setHoverSlotIndex(null);
    }, []);

    const handleDragOverSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, slotIndex: number) => {
            if (!canDrag) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setHoverSlotIndex((prev) => (prev === slotIndex ? prev : slotIndex));
        },
        [canDrag]
    );

    const handleDragLeaveSlot = useCallback((e: DragEvent<HTMLDivElement>, slotIndex: number) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHoverSlotIndex((prev) => (prev === slotIndex ? null : prev));
        }
    }, []);

    const handleDropOnSlot = useCallback(
        (e: DragEvent<HTMLDivElement>, targetSlotIndex: number) => {
            e.preventDefault();
            const sourceUuid = e.dataTransfer.getData('text/plain') || draggedUuidRef.current;
            setDraggedUuid(null);
            setHoverSlotIndex(null);
            if (!canDrag || !sourceUuid || !onReorderSlot) return;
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

    const totalSlots = Math.max(snapshot.total_slots, snapshot.active_slots.length);
    const emptyCount = Math.max(0, totalSlots - snapshot.active_slots.length);
    const shouldRenderEmpty = !isAdaptive && (showEmptySlots || Boolean(draggedUuid));
    const hasAnySpotlight =
        snapshot.queued_spotlight_uuids.length > 0 ||
        snapshot.active_slots.some((s) => s.is_spotlighted || s.reason === 'pinned');

    const showStageSection = renderMode === 'full' || renderMode === 'stage';
    const showCardsSection = renderMode === 'full' || renderMode === 'cards';

    return (
        <div style={styles.wrapper}>
            {showStageSection && (
                <StageKpiBar
                    snapshot={snapshot}
                    isAdaptive={isAdaptive}
                    canControl={canControl}
                    isSyncing={isSyncing}
                    isSyncingMcu={isSyncingMcu}
                    hasAnySpotlight={hasAnySpotlight}
                    liveMonitorActive={liveMonitorActive}
                    dragNotice={dragNotice}
                    connectTiming={connectTiming}
                    pinnedSlotMap={pinnedSlotMap}
                    onSyncMcuLayout={onSyncMcuLayout}
                    onRefresh={onRefresh}
                    onStartLiveMonitor={onStartLiveMonitor}
                    onSwitchLayout={onSwitchLayout}
                    onClearSpotlights={onClearSpotlights}
                    onDismissNotice={onDismissNotice}
                />
            )}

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
                    {showStageSection && !isAdaptive && geometry && (
                        <SvgStageCanvas
                            geometry={geometry}
                            mainSlotCount={snapshot.main_slot_count}
                            slotByIndex={slotByIndex}
                            canDrag={canDrag}
                            hoverSlotIndex={hoverSlotIndex}
                            draggedUuid={draggedUuid}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                            onDragOverSlot={handleDragOverSlot}
                            onDragLeaveSlot={handleDragLeaveSlot}
                            onDropOnSlot={handleDropOnSlot}
                        />
                    )}

                    {showStageSection && overflowParticipants.length > 0 && (
                        <OverflowParticipantsBar
                            items={overflowParticipants}
                            canDrag={canDrag}
                            draggedUuid={draggedUuid}
                            onDragStart={handleDragStart}
                            onDragEnd={handleDragEnd}
                        />
                    )}

                    {showCardsSection && (
                        <div>
                            <div style={styles.cardsToolbar}>
                                <span style={styles.sectionSubTitle}>
                                    {isAdaptive
                                        ? `Điểm cầu đang họp (${snapshot.active_slots.length})`
                                        : `Ô đang có điểm cầu (${snapshot.active_slots.length}/${totalSlots})`}
                                </span>
                                {!isAdaptive && emptyCount > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => setShowEmptySlots((v) => !v)}
                                        className={`ops-btn ops-btn--xs ${showEmptySlots ? 'ops-btn--sky-soft' : ''}`}
                                        title="Ẩn/hiện các ô trống trong lưới thẻ"
                                    >
                                        {showEmptySlots ? <EyeOff size={11} /> : <Eye size={11} />}
                                        {showEmptySlots
                                            ? `Ẩn ${emptyCount} ô trống`
                                            : `Hiện ${emptyCount} ô trống`}
                                    </button>
                                )}
                            </div>

                            {snapshot.active_slots.length === 0 && !shouldRenderEmpty ? (
                                <div style={styles.emptyCard}>
                                    Hiện chưa có điểm cầu media nào trong phòng họp.
                                </div>
                            ) : (
                                <div className="ops-slot-grid">
                                    {Array.from({ length: totalSlots }, (_, idx) => {
                                        const item = slotByIndex.get(idx);
                                        if (!item) {
                                            if (!shouldRenderEmpty) return null;
                                            return (
                                                <EmptySlotCard
                                                    key={`empty-${idx}`}
                                                    idx={idx}
                                                    isMainSlot={idx < snapshot.main_slot_count}
                                                    isHovered={hoverSlotIndex === idx}
                                                    hasActiveDrag={Boolean(draggedUuid)}
                                                    onDragOverSlot={handleDragOverSlot}
                                                    onDragLeaveSlot={handleDragLeaveSlot}
                                                    onDropOnSlot={handleDropOnSlot}
                                                />
                                            );
                                        }
                                        return (
                                            <SlotCard
                                                key={item.uuid}
                                                item={item}
                                                idx={idx}
                                                isAdaptive={isAdaptive}
                                                isTabActive={isTabActive}
                                                canDrag={canDrag}
                                                canControl={canControl}
                                                isSyncing={isSyncing}
                                                isHovered={hoverSlotIndex === idx}
                                                isDragging={draggedUuid === item.uuid}
                                                isCopied={copiedUuid === item.uuid}
                                                qos={qosByUuid?.[item.uuid]}
                                                onCopyUuid={handleCopyUuid}
                                                onDragStart={handleDragStart}
                                                onDragEnd={handleDragEnd}
                                                onDragOverSlot={handleDragOverSlot}
                                                onDragLeaveSlot={handleDragLeaveSlot}
                                                onDropOnSlot={handleDropOnSlot}
                                                onToggleSpotlight={onToggleSpotlight}
                                                onToggleMute={onToggleMute}
                                                onToggleVideoMute={onToggleVideoMute}
                                                onDisconnectParticipant={onDisconnectParticipant}
                                            />
                                        );
                                    })}
                                </div>
                            )}
                        </div>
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
        borderRadius: 9,
        border: '1px dashed var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        fontSize: 12.5,
    },
    svgLoadingBox: {
        padding: '30px 18px',
        borderRadius: 10,
        border: '1px solid var(--badge-sky-border)',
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
    cardsToolbar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 8,
    },
    sectionSubTitle: {
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--text-secondary)',
    },
};
