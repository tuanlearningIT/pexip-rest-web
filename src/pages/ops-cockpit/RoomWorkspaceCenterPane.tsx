import {
    memo,
    type DragEvent,
    type FC,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
    type RefObject,
} from 'react';
import { PhoneOutgoing } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isGroupDialDrag } from '@/constants/dnd';
import type { DialTarget } from '@contracts/cluster';
import { PaneRowResizer } from '@/components/PaneRowResizer';
import { RaisedHandsQueue } from '@/features/participants/RaisedHandsQueue';
import { SlotStageView } from '@/features/stage';
import type { LayoutGeometry, OverflowParticipantItem, PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type { StageNotice } from '@/types/pexip';
import { RoomWorkbenchSection, type RoomWorkbenchSectionProps } from './RoomWorkbenchSection';

interface RoomWorkspaceCenterPaneProps {
    roomTitle: string;
    workspaceMode: 'list' | 'balanced' | 'stage';
    stageHeight: number | null;
    heroStageRef: RefObject<HTMLElement | null>;
    onStartResizeStage: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onResetStageHeight: () => void;
    effectiveDragDialOver: boolean;
    onCenterDragEnter: (e: DragEvent<HTMLDivElement>) => void;
    onCenterDragOver: (e: DragEvent<HTMLDivElement>) => void;
    onCenterDragLeave: (e: DragEvent<HTMLDivElement>) => void;
    onCenterDrop: (e: DragEvent<HTMLDivElement>) => void;
    isConnected: boolean;
    canControlSlots: boolean;
    participants: PexipParticipant[];
    participantsBusy: boolean;
    onGrantFloor: (uuid: string) => void;
    onLowerHand: (uuid: string) => void;
    onLowerAllHands: () => void;
    effectiveStageSnapshot: RoomSlotsSnapshot | null;
    effectiveStageGeometry: LayoutGeometry;
    isSyncing: boolean;
    isLayoutSyncing: boolean;
    isSyncingMcu: boolean;
    dragNotice: StageNotice | null;
    overflowParticipants: OverflowParticipantItem[];
    liveMonitorActive: boolean;
    stageLayoutPickerSlot?: ReactNode;
    onSyncMcuLayout?: () => void;
    onStartLiveMonitor?: () => void;
    onSwitchLayout: (layout: string) => void;
    onReorderSlot?: (uuid: string, targetSlotIndex: number) => void;
    onDialToSlot?: (target: DialTarget, targetSlotIndex: number) => void;
    onUnpinSlot?: (slotIndex: number) => void;
    onClearSpotlights?: () => void;
    onDismissNotice?: () => void;
    workbenchProps: RoomWorkbenchSectionProps;
}

const RoomWorkspaceCenterPaneComponent: FC<RoomWorkspaceCenterPaneProps> = ({
    roomTitle,
    workspaceMode,
    stageHeight,
    heroStageRef,
    onStartResizeStage,
    onResetStageHeight,
    effectiveDragDialOver,
    onCenterDragEnter,
    onCenterDragOver,
    onCenterDragLeave,
    onCenterDrop,
    isConnected,
    canControlSlots,
    participants,
    participantsBusy,
    onGrantFloor,
    onLowerHand,
    onLowerAllHands,
    effectiveStageSnapshot,
    effectiveStageGeometry,
    isSyncing,
    isLayoutSyncing,
    isSyncingMcu,
    dragNotice,
    overflowParticipants,
    liveMonitorActive,
    stageLayoutPickerSlot,
    onSyncMcuLayout,
    onStartLiveMonitor,
    onSwitchLayout,
    onReorderSlot,
    onDialToSlot,
    onUnpinSlot,
    onClearSpotlights,
    onDismissNotice,
    workbenchProps,
}) => {
    const { t } = useTranslation();

    return (
        <div
            className={`cockpit-center relative ${effectiveDragDialOver
                    ? 'outline-2 outline-dashed outline-[var(--accent-primary)] -outline-offset-4 bg-[var(--surface-hover-drop)]'
                    : ''
                }`}
            data-testid="room-drop-zone"
            onDragEnter={onCenterDragEnter}
            onDragOver={onCenterDragOver}
            onDragLeave={onCenterDragLeave}
            onDrop={onCenterDrop}
        >
            {effectiveDragDialOver && (
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-[var(--z-popover)] pointer-events-none opacity-85 flex items-center justify-center gap-2 px-3.5 py-1.5 bg-[var(--surface-panel)] border-[1.5px] border-dashed border-[var(--accent-primary)] text-[var(--text-accent)] text-[12px] font-semibold shadow-[var(--shadow-popover)] whitespace-nowrap">
                    <PhoneOutgoing size={14} className="text-[var(--text-accent)]" aria-hidden="true" />
                    <span>
                        {isGroupDialDrag() ? t('room.dropGroupBanner') : t('room.dropSingleBanner')}
                        <strong>{roomTitle}</strong>
                    </span>
                </div>
            )}

            {isConnected && (
                <RaisedHandsQueue
                    participants={participants}
                    canControl={canControlSlots}
                    busy={participantsBusy}
                    onGrantFloor={onGrantFloor}
                    onLowerHand={onLowerHand}
                    onLowerAllHands={onLowerAllHands}
                />
            )}

            <section
                ref={heroStageRef}
                className={`min-w-0 shrink-0 overflow-hidden ${workspaceMode === 'stage'
                        ? 'flex-1 min-h-0 flex flex-col'
                        : workspaceMode === 'balanced' && stageHeight !== null
                            ? 'flex flex-col'
                            : ''
                    }`}
                style={workspaceMode === 'balanced' && stageHeight !== null ? { height: stageHeight } : undefined}
            >
                <SlotStageView
                    snapshot={effectiveStageSnapshot}
                    geometry={effectiveStageGeometry}
                    compact={workspaceMode === 'list'}
                    expanded={workspaceMode === 'stage' || (workspaceMode === 'balanced' && stageHeight !== null)}
                    canControl={canControlSlots}
                    isSyncing={isSyncing}
                    isLayoutSyncing={isLayoutSyncing}
                    isSyncingMcu={isSyncingMcu}
                    dragNotice={dragNotice}
                    overflowParticipants={overflowParticipants}
                    liveMonitorActive={liveMonitorActive}
                    layoutPickerSlot={stageLayoutPickerSlot}
                    onSyncMcuLayout={onSyncMcuLayout}
                    onStartLiveMonitor={onStartLiveMonitor}
                    onSwitchLayout={onSwitchLayout}
                    onReorderSlot={onReorderSlot}
                    onDialToSlot={onDialToSlot}
                    onUnpinSlot={onUnpinSlot}
                    onClearSpotlights={onClearSpotlights}
                    onDismissNotice={onDismissNotice}
                />
            </section>

            {workspaceMode !== 'stage' && (
                <>
                    {workspaceMode === 'balanced' && (
                        <PaneRowResizer
                            label={t('room.resizeStageAria')}
                            onPointerDown={onStartResizeStage}
                            onReset={onResetStageHeight}
                        />
                    )}
                    <RoomWorkbenchSection {...workbenchProps} />
                </>
            )}
        </div>
    );
};

export const RoomWorkspaceCenterPane = memo(RoomWorkspaceCenterPaneComponent);
