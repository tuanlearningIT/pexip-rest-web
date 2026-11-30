import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { LayoutGeometry, PexipParticipant, PexipStageItem } from '@/types/layout';
import {
    getMainSlotCount,
    loadPersistedRoomOrder,
    resolveLayoutGeometry,
    savePersistedRoomOrder,
} from '@/utils/layout';
import { buildStageListFromOrder, mergeIncomingStageEvent } from './stageOrderHelpers';

interface UseStageOrderStateParams {
    activeNodeRef: RefObject<string>;
    activeAliasRef: RefObject<string>;
    currentViewRef: RefObject<string>;
    layoutGeometriesRef: RefObject<Record<string, LayoutGeometry>>;
    participantsBufferRef: RefObject<Record<string, PexipParticipant>>;
}

export function useStageOrderState({
    activeNodeRef,
    activeAliasRef,
    currentViewRef,
    layoutGeometriesRef,
    participantsBufferRef,
}: UseStageOrderStateParams) {
    const [stageList, setStageList] = useState<PexipStageItem[]>([]);
    const [layoutParticipants, setLayoutParticipants] = useState<string[]>([]);
    const [restoredOrderUuids, setRestoredOrderUuids] = useState<string[]>([]);
    const [videoDemotedUuids, setVideoDemotedUuids] = useState<string[]>([]);
    const [stickyRecencyMap, setStickyRecencyMap] = useState<Record<string, number>>({});

    const lastVisualOrderRef = useRef<string[]>([]);
    const unspotlightFreezeUntilRef = useRef<number>(0);
    const mcuSyncLockUntilRef = useRef<number>(0);
    const isProbingLayoutRef = useRef<boolean>(false);
    const stickySeqRef = useRef<number>(0);
    const stickyRecencyMapRef = useRef<Record<string, number>>({});
    const latestLayoutParticipantsRef = useRef<string[]>([]);
    const layoutParticipantsListenersRef = useRef<Set<(uuids: string[]) => void>>(new Set());

    useEffect(() => {
        stickyRecencyMapRef.current = stickyRecencyMap;
    }, [stickyRecencyMap]);

    const markStickyParticipants = useCallback((uuids: string[]) => {
        if (uuids.length === 0) return;
        const assigned: Array<[string, number]> = [];
        for (const id of uuids) {
            if (id) assigned.push([id, ++stickySeqRef.current]);
        }
        if (assigned.length === 0) return;
        setStickyRecencyMap((prev) => {
            const next = { ...prev };
            for (const [id, seq] of assigned) {
                next[id] = seq;
            }
            return next;
        });
    }, []);

    // Khi vừa tắt Spotlight (1 người hoặc Clear All):
    // 1. Giữ nguyên vị trí hiện tại (tránh giật/đảo thứ tự khi SSE bắn nối tiếp nhiều gói `spotlight: 0`).
    // 2. Đánh dấu ô vừa tắt là sticky để người tiếp theo bật Spotlight nhảy vào ô chính "sạch" nhỏ nhất.
    const preserveVisualOrderOnUnspotlight = useCallback(
        (unspotlightedUuids: string[]) => {
            markStickyParticipants(unspotlightedUuids);

            const now = Date.now();
            if (now < unspotlightFreezeUntilRef.current) return;
            unspotlightFreezeUntilRef.current = now + 500;

            const frozenOrder =
                lastVisualOrderRef.current.length > 0
                    ? lastVisualOrderRef.current
                    : unspotlightedUuids;
            if (frozenOrder.length === 0) return;

            setStageList((prev) => {
                const vadByUuid = new Map(prev.map((item) => [item.participant_uuid, item.vad ?? 0]));
                const frozenSet = new Set(frozenOrder);
                const rest = prev.filter((item) => !frozenSet.has(item.participant_uuid));
                const preserved: PexipStageItem[] = frozenOrder.map((u, i) => ({
                    participant_uuid: u,
                    stage_index: i,
                    vad: vadByUuid.get(u) ?? 0,
                }));
                return [
                    ...preserved,
                    ...rest.map((item, i) => ({ ...item, stage_index: preserved.length + i })),
                ];
            });
        },
        [markStickyParticipants]
    );

    const demoteVideoOffParticipant = useCallback((uuid: string | readonly string[]) => {
        const ids = Array.isArray(uuid) ? uuid : [uuid];
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        setStageList((prev) =>
            prev.some((item) => idSet.has(item.participant_uuid))
                ? prev.filter((item) => !idSet.has(item.participant_uuid))
                : prev
        );
        setVideoDemotedUuids((prev) => [...prev.filter((id) => !idSet.has(id)), ...ids]);
    }, []);

    const clearVideoDemotedParticipant = useCallback((uuid: string | readonly string[]) => {
        const ids = Array.isArray(uuid) ? uuid : [uuid];
        if (ids.length === 0) return;
        const idSet = new Set(ids);
        setVideoDemotedUuids((prev) =>
            prev.some((id) => idSet.has(id)) ? prev.filter((id) => !idSet.has(id)) : prev
        );
    }, []);

    const pruneDeletedParticipant = useCallback((uuid: string) => {
        setStageList((prev) =>
            prev.some((item) => item.participant_uuid === uuid)
                ? prev.filter((item) => item.participant_uuid !== uuid)
                : prev
        );
        setLayoutParticipants((prev) => (prev.includes(uuid) ? prev.filter((id) => id !== uuid) : prev));
        setRestoredOrderUuids((prev) => (prev.includes(uuid) ? prev.filter((id) => id !== uuid) : prev));
        setVideoDemotedUuids((prev) => (prev.includes(uuid) ? prev.filter((id) => id !== uuid) : prev));
        setStickyRecencyMap((prev) => {
            if (!(uuid in prev)) return prev;
            const nextSticky = { ...prev };
            delete nextSticky[uuid];
            return nextSticky;
        });
    }, []);

    const pruneSyncedParticipants = useCallback((syncedUuids: ReadonlySet<string>) => {
        setStageList((prev) => prev.filter((item) => syncedUuids.has(item.participant_uuid)));
        setVideoDemotedUuids((prev) => prev.filter((id) => syncedUuids.has(id)));
    }, []);

    const handleStageSseEvent = useCallback(
        (nextStage: PexipStageItem[]) => {
            if (isProbingLayoutRef.current) return;

            const vadByUuid = new Map<string, number>();
            const activeSpeakerUuids: string[] = [];
            for (const item of nextStage) {
                if (!item.participant_uuid) continue;
                const lowerUuid = item.participant_uuid.trim().toLowerCase();
                const vad = Number(item.vad ?? 0);
                vadByUuid.set(lowerUuid, vad);
                if (vad > 0 && !activeSpeakerUuids.includes(lowerUuid)) {
                    activeSpeakerUuids.push(lowerUuid);
                }
            }

            // Khi đang trong cửa sổ mcuSyncLock (2.5s sau sự kiện layout từ MCU),
            // vẫn cập nhật `vad` để đèn báo nói tắt/bật tức thì (mergeIncomingStageEvent giữ nguyên thứ tự khi không có activeSpeaker).
            const effectiveActiveSpeakers =
                Date.now() < mcuSyncLockUntilRef.current ? [] : activeSpeakerUuids;

            const activeGeom =
                resolveLayoutGeometry(currentViewRef.current, layoutGeometriesRef.current) ?? undefined;
            const mainSlotCount = Math.max(1, getMainSlotCount(currentViewRef.current, activeGeom));
            const partMap = participantsBufferRef.current;

            setStageList((prev) =>
                mergeIncomingStageEvent(
                    prev,
                    nextStage,
                    effectiveActiveSpeakers,
                    vadByUuid,
                    mainSlotCount,
                    partMap
                )
            );

            const stagedUuids = new Set(nextStage.map((item) => item.participant_uuid));
            if (stagedUuids.size > 0) {
                setVideoDemotedUuids((prev) =>
                    prev.some((id) => stagedUuids.has(id))
                        ? prev.filter((id) => !stagedUuids.has(id))
                        : prev
                );
            }
        },
        [currentViewRef, layoutGeometriesRef, participantsBufferRef]
    );

    const handleLayoutParticipantsSseEvent = useCallback(
        (clean: string[]) => {
            if (isProbingLayoutRef.current) {
                if (clean.length > 0) {
                    latestLayoutParticipantsRef.current = clean;
                    for (const listener of layoutParticipantsListenersRef.current) {
                        listener(clean);
                    }
                }
                return;
            }

            setLayoutParticipants(clean);
            if (clean.length > 0) {
                latestLayoutParticipantsRef.current = clean;
                mcuSyncLockUntilRef.current = Date.now() + 2500;
                setRestoredOrderUuids(clean);
                setStageList((prev) => buildStageListFromOrder(clean, prev));
                savePersistedRoomOrder(activeNodeRef.current, activeAliasRef.current, {
                    order: clean,
                    stickyRecencyMap: stickyRecencyMapRef.current,
                    source: 'mcu_layout',
                });
                for (const listener of layoutParticipantsListenersRef.current) {
                    listener(clean);
                }
            }
        },
        [activeAliasRef, activeNodeRef]
    );

    const handleWebRtcCallDisconnected = useCallback(() => {
        const captured = latestLayoutParticipantsRef.current;
        if (captured.length > 0) {
            mcuSyncLockUntilRef.current = Date.now() + 2500;
            setRestoredOrderUuids(captured);
            setStageList((prev) => buildStageListFromOrder(captured, prev));
        }
        setLayoutParticipants([]);
    }, []);

    const restoreForRoom = useCallback((node: string, alias: string) => {
        const persisted = loadPersistedRoomOrder(node, alias);
        if (persisted) {
            setRestoredOrderUuids(persisted.order);
            setStickyRecencyMap(persisted.stickyRecencyMap);
            stickyRecencyMapRef.current = persisted.stickyRecencyMap;
            const maxSeq = Object.values(persisted.stickyRecencyMap).reduce(
                (m, v) => (v > m ? v : m),
                0
            );
            stickySeqRef.current = maxSeq;
        } else {
            setRestoredOrderUuids([]);
            setStickyRecencyMap({});
            stickyRecencyMapRef.current = {};
            stickySeqRef.current = 0;
        }
        latestLayoutParticipantsRef.current = [];
        mcuSyncLockUntilRef.current = 0;
        setLayoutParticipants([]);
        setStageList([]);
    }, []);

    const persistVisualOrder = useCallback(
        (visualOrder: string[]) => {
            if (Date.now() < unspotlightFreezeUntilRef.current) return;
            lastVisualOrderRef.current = visualOrder;
            if (visualOrder.length > 0 && activeAliasRef.current) {
                savePersistedRoomOrder(activeNodeRef.current, activeAliasRef.current, {
                    order: visualOrder,
                    stickyRecencyMap: stickyRecencyMapRef.current,
                    source: layoutParticipants.length > 0 ? 'mcu_layout' : 'visual',
                });
            }
        },
        [activeAliasRef, activeNodeRef, layoutParticipants.length]
    );

    const clearVisualOrderRef = useCallback(() => {
        lastVisualOrderRef.current = [];
    }, []);

    const setMcuProbeActive = useCallback((active: boolean) => {
        isProbingLayoutRef.current = active;
        if (active) {
            mcuSyncLockUntilRef.current = Date.now() + 10_000;
        }
    }, []);

    const clearLayoutParticipants = useCallback(() => {
        isProbingLayoutRef.current = false;
        const captured = latestLayoutParticipantsRef.current;
        if (captured.length > 0) {
            mcuSyncLockUntilRef.current = Date.now() + 2500;
            setRestoredOrderUuids(captured);
            setStageList((prev) => buildStageListFromOrder(captured, prev));
            savePersistedRoomOrder(activeNodeRef.current, activeAliasRef.current, {
                order: captured,
                stickyRecencyMap: stickyRecencyMapRef.current,
                source: 'mcu_layout',
            });
        }
        setLayoutParticipants([]);
    }, [activeAliasRef, activeNodeRef]);

    const subscribeLayoutParticipants = useCallback((listener: (uuids: string[]) => void) => {
        layoutParticipantsListenersRef.current.add(listener);
        return () => {
            layoutParticipantsListenersRef.current.delete(listener);
        };
    }, []);

    const getLatestLayoutParticipants = useCallback(() => latestLayoutParticipantsRef.current, []);

    const resetStageOrder = useCallback(() => {
        lastVisualOrderRef.current = [];
        unspotlightFreezeUntilRef.current = 0;
        mcuSyncLockUntilRef.current = 0;
        isProbingLayoutRef.current = false;
        stickySeqRef.current = 0;
        stickyRecencyMapRef.current = {};
        latestLayoutParticipantsRef.current = [];
        setStageList([]);
        setLayoutParticipants([]);
        setRestoredOrderUuids([]);
        setVideoDemotedUuids([]);
        setStickyRecencyMap({});
    }, []);

    return {
        stageList,
        layoutParticipants,
        restoredOrderUuids,
        videoDemotedUuids,
        stickyRecencyMap,
        preserveVisualOrderOnUnspotlight,
        demoteVideoOffParticipant,
        clearVideoDemotedParticipant,
        pruneDeletedParticipant,
        pruneSyncedParticipants,
        handleStageSseEvent,
        handleLayoutParticipantsSseEvent,
        handleWebRtcCallDisconnected,
        restoreForRoom,
        persistVisualOrder,
        clearVisualOrderRef,
        setMcuProbeActive,
        clearLayoutParticipants,
        subscribeLayoutParticipants,
        getLatestLayoutParticipants,
        resetStageOrder,
    };
}
