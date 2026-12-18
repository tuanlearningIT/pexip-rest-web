import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type {
    LayoutGeometry,
    PexipParticipant,
    PexipStageItem,
    RoomSlotsSnapshot,
} from '@/types/layout';
import {
    buildDefaultEmptyStageGeometry,
    calculateRoomSlots,
    ensureCustomLayoutSynced,
    getCustomLayoutsVersion,
    getMaxSlotsForLayout,
    isAdaptiveLayout,
    isEligibleParticipant,
    resolveLayoutGeometry,
    subscribeCustomLayouts,
} from '@/utils/layout';
import { deriveOverflowParticipants } from './stageOrderHelpers';

const DEFAULT_GEOMETRY: LayoutGeometry = { maxSlots: 8, rects: [] };

export interface TriggerMeta {
    count: number;
    isSameLayout: boolean;
    lastTriggeredAt: string | null;
    lastTriggeredBy: string | null;
    hasExplicitLocalLayout?: boolean;
}

interface UseSessionSnapshotParams {
    token: string;
    conferenceAlias: string;
    participantList: PexipParticipant[];
    stageList: PexipStageItem[];
    layoutParticipants: string[];
    restoredOrderUuids: string[];
    videoDemotedUuids: string[];
    stickyRecencyMap: Record<string, number>;
    currentView: string;
    layoutGeometries: Record<string, LayoutGeometry>;
    pinnedSlotMap: Record<number, string>;
    selfUuid: string;
    botDisplayName: string;
    triggerMeta: TriggerMeta;
    persistVisualOrder: (uuids: string[]) => void;
    clearVisualOrderRef: () => void;
}

export function useSessionSnapshot({
    token,
    conferenceAlias,
    participantList,
    stageList,
    layoutParticipants,
    restoredOrderUuids,
    videoDemotedUuids,
    stickyRecencyMap,
    currentView,
    layoutGeometries,
    pinnedSlotMap,
    selfUuid,
    botDisplayName,
    triggerMeta,
    persistVisualOrder,
    clearVisualOrderRef,
}: UseSessionSnapshotParams) {
    const effectiveSlotDemand = useMemo(() => {
        let eligibleCount = 0;
        for (const p of participantList) {
            if (isEligibleParticipant(p, selfUuid, botDisplayName)) eligibleCount += 1;
        }
        if (eligibleCount === 0) return 0;

        let maxPinnedSlot = -1;
        for (const idxStr of Object.keys(pinnedSlotMap)) {
            const idx = Number(idxStr);
            if (Number.isInteger(idx) && idx > maxPinnedSlot) maxPinnedSlot = idx;
        }
        return Math.max(eligibleCount, maxPinnedSlot + 1);
    }, [participantList, selfUuid, botDisplayName, pinnedSlotMap]);

    const customLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );

    useEffect(() => {
        if (token && currentView) ensureCustomLayoutSynced(currentView);
    }, [token, currentView]);

    const activeGeometry = useMemo<LayoutGeometry>(() => {
        void customLayoutsVersion;
        if (
            token &&
            effectiveSlotDemand === 0 &&
            Object.keys(pinnedSlotMap).length === 0 &&
            !triggerMeta.hasExplicitLocalLayout &&
            !isAdaptiveLayout(currentView)
        ) {
            return buildDefaultEmptyStageGeometry();
        }
        const matched = resolveLayoutGeometry(currentView, layoutGeometries, effectiveSlotDemand);
        if (matched && matched.maxSlots > 0) return matched;
        const knownMax = getMaxSlotsForLayout(currentView);
        if (knownMax) return { maxSlots: knownMax, rects: [] };
        return DEFAULT_GEOMETRY;
    }, [
        token,
        effectiveSlotDemand,
        pinnedSlotMap,
        triggerMeta.hasExplicitLocalLayout,
        layoutGeometries,
        currentView,
        customLayoutsVersion,
    ]);

    const snapshot = useMemo<RoomSlotsSnapshot | null>(() => {
        if (!token) return null;
        return calculateRoomSlots({
            conferenceAlias,
            participants: participantList,
            stageList,
            currentView,
            geometry: activeGeometry,
            pinnedSlotMap,
            layoutParticipants,
            restoredOrderUuids,
            videoDemotedUuids,
            stickyRecencyMap,
            selfUuid,
            botDisplayName,
            layoutTriggerCount: triggerMeta.count,
            isSameLayout: triggerMeta.isSameLayout,
            lastLayoutTriggeredAt: triggerMeta.lastTriggeredAt,
            lastLayoutTriggeredBy: triggerMeta.lastTriggeredBy,
        });
    }, [
        token,
        conferenceAlias,
        participantList,
        stageList,
        layoutParticipants,
        restoredOrderUuids,
        videoDemotedUuids,
        stickyRecencyMap,
        currentView,
        activeGeometry,
        pinnedSlotMap,
        selfUuid,
        botDisplayName,
        triggerMeta,
    ]);

    useEffect(() => {
        if (!snapshot) {
            clearVisualOrderRef();
            return;
        }
        persistVisualOrder(snapshot.active_slots.map((s) => s.uuid));
    }, [clearVisualOrderRef, persistVisualOrder, snapshot]);

    const overflowParticipants = useMemo(
        () =>
            deriveOverflowParticipants(
                snapshot,
                participantList,
                pinnedSlotMap,
                selfUuid,
                botDisplayName
            ),
        [botDisplayName, participantList, pinnedSlotMap, snapshot, selfUuid]
    );

    return { activeGeometry, snapshot, overflowParticipants };
}
