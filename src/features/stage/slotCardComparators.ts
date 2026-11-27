import type { DragEvent } from 'react';
import type { ActiveSlotItem } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';

export interface SlotCardProps {
    item: ActiveSlotItem;
    idx: number;
    isAdaptive: boolean;
    isTabActive: boolean;
    canDrag: boolean;
    canControl: boolean;
    isSyncing: boolean;
    isHovered: boolean;
    isDragging: boolean;
    isCopied: boolean;
    qos?: ParticipantQosSummary;
    onCopyUuid: (uuid: string) => void;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onToggleMute?: (uuid: string, muted: boolean) => void;
    onToggleVideoMute?: (uuid: string, videoMuted: boolean) => void;
    onDisconnectParticipant?: (uuid: string) => void;
}

export function areSlotItemsEqual(a: ActiveSlotItem, b: ActiveSlotItem): boolean {
    return (
        a === b ||
        (a.slot === b.slot &&
            a.slot_type === b.slot_type &&
            a.uuid === b.uuid &&
            a.name === b.name &&
            a.address === b.address &&
            a.protocol === b.protocol &&
            a.role === b.role &&
            a.reason === b.reason &&
            a.is_speaking === b.is_speaking &&
            a.is_muted === b.is_muted &&
            a.is_video_muted === b.is_video_muted &&
            a.is_spotlighted === b.is_spotlighted &&
            a.spotlight_state === b.spotlight_state &&
            a.spotlight_queue_position === b.spotlight_queue_position &&
            a.is_presenting === b.is_presenting &&
            a.hand_raised === b.hand_raised &&
            a.start_time === b.start_time)
    );
}

export function areQosEqual(a?: ParticipantQosSummary, b?: ParticipantQosSummary): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (
        a.quality === b.quality &&
        a.maxPacketLossPct === b.maxPacketLossPct &&
        a.txBitrateKbps === b.txBitrateKbps &&
        a.rxBitrateKbps === b.rxBitrateKbps &&
        a.maxJitterMs === b.maxJitterMs &&
        a.videoResolution === b.videoResolution
    );
}

export function areSlotCardPropsEqual(prev: SlotCardProps, next: SlotCardProps): boolean {
    return (
        prev.idx === next.idx &&
        prev.isAdaptive === next.isAdaptive &&
        prev.isTabActive === next.isTabActive &&
        prev.canDrag === next.canDrag &&
        prev.canControl === next.canControl &&
        prev.isSyncing === next.isSyncing &&
        prev.isHovered === next.isHovered &&
        prev.isDragging === next.isDragging &&
        prev.isCopied === next.isCopied &&
        prev.onCopyUuid === next.onCopyUuid &&
        prev.onDragStart === next.onDragStart &&
        prev.onDragEnd === next.onDragEnd &&
        prev.onDragOverSlot === next.onDragOverSlot &&
        prev.onDragLeaveSlot === next.onDragLeaveSlot &&
        prev.onDropOnSlot === next.onDropOnSlot &&
        prev.onToggleSpotlight === next.onToggleSpotlight &&
        prev.onToggleMute === next.onToggleMute &&
        prev.onToggleVideoMute === next.onToggleVideoMute &&
        prev.onDisconnectParticipant === next.onDisconnectParticipant &&
        areSlotItemsEqual(prev.item, next.item) &&
        areQosEqual(prev.qos, next.qos)
    );
}
