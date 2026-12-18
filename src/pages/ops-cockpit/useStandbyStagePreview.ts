import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { LayoutGeometry, RoomSlotsSnapshot } from '@/types/layout';
import {
    buildDefaultEmptyStageGeometry,
    ensureCustomLayoutSynced,
    getCustomLayoutsVersion,
    getMainSlotCount,
    getSelectableLayoutOptions,
    normalizePexipLayoutCode,
    resolveLayoutGeometry,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';

const DEFAULT_STANDBY_LAYOUT = '1:7';

interface UseStandbyStagePreviewParams {
    isConnected: boolean;
    isStandby: boolean;
    role: string;
    backendOnline: boolean;
    conferenceAlias: string;
    backendLayout?: string;
    clusterDefaultLayout?: string;
    initialDefaultLayout?: string;
    availableLayouts: string[];
    layoutGeometries: Record<string, LayoutGeometry>;
    activeGeometry: LayoutGeometry;
    snapshot: RoomSlotsSnapshot | null;
    currentView: string;
    onApplyQuickLayout: (layout: string) => void;
}

export function useStandbyStagePreview({
    isConnected,
    isStandby,
    role,
    backendOnline,
    conferenceAlias,
    backendLayout,
    clusterDefaultLayout,
    initialDefaultLayout,
    availableLayouts,
    layoutGeometries,
    activeGeometry,
    snapshot,
    currentView,
    onApplyQuickLayout,
}: UseStandbyStagePreviewParams) {
    const [pickedStandbyLayout, setPickedStandbyLayout] = useState<string | null>(null);
    const pendingStandbyLayoutRef = useRef<string | null>(null);

    const resolvedRoomDefaultLayout =
        normalizePexipLayoutCode(backendLayout || clusterDefaultLayout || initialDefaultLayout) ||
        DEFAULT_STANDBY_LAYOUT;
    const standbyLayout = pickedStandbyLayout ?? resolvedRoomDefaultLayout;

    useEffect(() => {
        if (!isConnected || role !== 'HOST') return;
        const queuedLayout = pendingStandbyLayoutRef.current;
        if (!queuedLayout) return;
        pendingStandbyLayoutRef.current = null;
        onApplyQuickLayout(queuedLayout);
    }, [isConnected, onApplyQuickLayout, role]);

    const handleSelectStandbyLayout = useCallback((layout: string) => {
        setPickedStandbyLayout(layout);
        pendingStandbyLayoutRef.current = layout;
    }, []);

    const resetStandbyLayout = useCallback(() => {
        setPickedStandbyLayout(null);
        pendingStandbyLayoutRef.current = null;
    }, []);

    const standbyCustomLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );

    useEffect(() => {
        if (isStandby && backendOnline) {
            void syncCustomLayoutsFromBackend();
            if (standbyLayout) ensureCustomLayoutSynced(standbyLayout);
        }
    }, [backendOnline, isStandby, standbyLayout]);

    const quickLayouts = useMemo(() => {
        void standbyCustomLayoutsVersion;
        if (availableLayouts.length > 0) return availableLayouts;
        return getSelectableLayoutOptions(standbyLayout);
    }, [availableLayouts, standbyCustomLayoutsVersion, standbyLayout]);

    const currentLayoutValue = isConnected ? snapshot?.layout || currentView : standbyLayout;
    const useDefaultThreeSlotPreview = !pickedStandbyLayout;

    const standbyGeometry = useMemo(() => {
        void standbyCustomLayoutsVersion;
        if (useDefaultThreeSlotPreview) {
            return buildDefaultEmptyStageGeometry();
        }
        return resolveLayoutGeometry(standbyLayout, layoutGeometries, 0) ?? activeGeometry;
    }, [
        activeGeometry,
        layoutGeometries,
        standbyCustomLayoutsVersion,
        standbyLayout,
        useDefaultThreeSlotPreview,
    ]);

    const standbySnapshot = useMemo<RoomSlotsSnapshot | null>(() => {
        if (!isStandby) return null;
        const totalSlots = Math.max(1, standbyGeometry.maxSlots || 2);
        const mainSlotCount = useDefaultThreeSlotPreview
            ? totalSlots
            : Math.min(totalSlots, getMainSlotCount(standbyLayout, standbyGeometry));
        const emptySlots = Array.from({ length: totalSlots }, (_, idx) => idx);
        return {
            room: safeTrim(conferenceAlias),
            layout: standbyLayout,
            total_slots: totalSlots,
            main_slot_count: mainSlotCount,
            active_slots: [],
            main_slots: [],
            pip_slots: [],
            empty_slots: emptySlots,
            queued_spotlight_uuids: [],
        };
    }, [conferenceAlias, isStandby, standbyGeometry, standbyLayout, useDefaultThreeSlotPreview]);

    return {
        quickLayouts,
        currentLayoutValue,
        effectiveStageSnapshot: isConnected ? snapshot : standbySnapshot,
        effectiveStageGeometry: isConnected ? activeGeometry : standbyGeometry,
        handleSelectStandbyLayout,
        resetStandbyLayout,
    };
}
