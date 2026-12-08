import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type Dispatch,
    type RefObject,
    type SetStateAction,
} from 'react';
import { sendRawPexipRequest } from '@/services';
import type {
    LayoutGeometry,
    PexipParticipant,
    RoomSlotsSnapshot,
} from '@/types/layout';
import type { HttpMethod, StageNotice } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    buildDynamicPinningPayload,
    getMaxSlotsForLayout,
    isAdaptiveLayout,
    isEligibleParticipant,
    reflowPinnedSlotMapForLayout,
} from '@/utils/layout';

interface UsePinningControllerParams {
    token: string;
    role: string;
    selfUuid: string;
    displayName: string;
    conferenceAlias: string;
    resolvedNode: string;
    currentView: string;
    layoutGeometries: Record<string, LayoutGeometry>;
    pinnedSlotMapRef: RefObject<Record<number, string>>;
    participantsRef: RefObject<PexipParticipant[]>;
    snapshotRef: RefObject<RoomSlotsSnapshot | null>;
    setPinnedSlotMap: Dispatch<SetStateAction<Record<number, string>>>;
    patchParticipantLocal: (uuid: string | '*', patch: Partial<PexipParticipant>) => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
    syncCalledEndpoint: (method: HttpMethod, path: string, body?: string) => void;
    setLastResponse: Dispatch<SetStateAction<string>>;
}

export function usePinningController({
    token,
    role,
    selfUuid,
    displayName,
    conferenceAlias,
    resolvedNode,
    currentView,
    layoutGeometries,
    pinnedSlotMapRef,
    participantsRef,
    snapshotRef,
    setPinnedSlotMap,
    patchParticipantLocal,
    refreshParticipants,
    syncCalledEndpoint,
    setLastResponse,
}: UsePinningControllerParams) {
    const [isReordering, setIsReordering] = useState(false);
    const [dragNotice, setDragNotice] = useState<StageNotice | null>(null);
    const isReorderingRef = useRef(false);
    const lastKnownLayoutRef = useRef<string | null>(null);

    const dismissDragNotice = useCallback(() => setDragNotice(null), []);

    // Tự ẩn thông báo dạng info sau 8 giây (lỗi giữ nguyên đến khi Operator bấm nút X)
    useEffect(() => {
        if (!dragNotice || dragNotice.tone !== 'info') return;
        const timer = window.setTimeout(() => setDragNotice(null), 8000);
        return () => window.clearTimeout(timer);
    }, [dragNotice]);

    const syncReflowPinningForLayout = useCallback(
        async (targetLayout: string, sourceLabel: 'local' | 'sse' = 'local') => {
            if (!token || role !== 'HOST' || isReorderingRef.current) return;
            const targetMaxSlots = getMaxSlotsForLayout(targetLayout, layoutGeometries);
            if (!targetMaxSlots) return;

            const prevPinnedMap = { ...pinnedSlotMapRef.current };
            if (Object.keys(prevPinnedMap).length === 0) return;

            const currentParticipants = participantsRef.current;
            const eligibleUuidSet =
                currentParticipants.length > 0
                    ? new Set(
                          currentParticipants
                              .filter((p) => isEligibleParticipant(p, selfUuid, displayName.trim()))
                              .map((p) => p.uuid)
                      )
                    : undefined;

            const reflow = reflowPinnedSlotMapForLayout(prevPinnedMap, targetMaxSlots, eligibleUuidSet);
            if (!reflow.changed) return;

            const nameByUuid = new Map(
                currentParticipants.map((p) => [p.uuid, p.overlay_text || p.display_name])
            );
            const hasRemainingPins = Object.keys(reflow.nextSlotMap).length > 0;
            const payload = hasRemainingPins
                ? buildDynamicPinningPayload(reflow.nextSlotMap)
                : { pinning_config: '' };
            const bodyJson = JSON.stringify(payload, null, 2);

            pinnedSlotMapRef.current = reflow.nextSlotMap;
            setPinnedSlotMap(reflow.nextSlotMap);
            isReorderingRef.current = true;
            setIsReordering(true);

            try {
                const res = await sendRawPexipRequest({
                    nodeAddress: resolvedNode,
                    conferenceAlias,
                    token,
                    method: 'POST',
                    path: 'set_pinning_config',
                    body: bodyJson,
                });

                if (!isPexipApiSuccess(res)) {
                    pinnedSlotMapRef.current = prevPinnedMap;
                    setPinnedSlotMap(prevPinnedMap);
                    const errDetail = res.isJson ? JSON.stringify(res.data) : String(res.data);
                    setDragNotice({
                        tone: 'error',
                        text: `Co cụm Pin khi đổi layout ${targetLayout} thất bại (HTTP ${res.status}): ${errDetail}`,
                    });
                    return;
                }

                const summaryParts: string[] = [];
                if (reflow.relocated.length > 0) {
                    summaryParts.push(
                        `Dồn vào ô trống: ${reflow.relocated
                            .map(
                                (r) =>
                                    `${nameByUuid.get(r.uuid) ?? r.uuid.slice(0, 8)} (#${r.fromSlot + 1} → #${r.toSlot + 1})`
                            )
                            .join(', ')}`
                    );
                }
                if (reflow.overflowed.length > 0) {
                    summaryParts.push(
                        `Ngoài khung hình (đã kín ${targetMaxSlots} ô): ${reflow.overflowed
                            .map((o) => `${nameByUuid.get(o.uuid) ?? o.uuid.slice(0, 8)} (#${o.fromSlot + 1})`)
                            .join(', ')}`
                    );
                }

                setDragNotice({
                    tone: 'info',
                    text:
                        `Đã tự động co cụm Pin theo layout ${targetLayout} (${targetMaxSlots} ô)` +
                        (summaryParts.length > 0 ? ` — ${summaryParts.join(' | ')}` : '') +
                        '.',
                });

                if (sourceLabel === 'local') {
                    const entry = `--- Auto-Reflow POST /set_pinning_config (HTTP ${res.status}) ---\n${JSON.stringify(
                        res.data,
                        null,
                        2
                    )}\n\nPayload co cụm:\n${bodyJson}`;
                    setLastResponse((prev) => {
                        const combined = prev ? `${prev}\n\n${entry}` : entry;
                        return combined.length > 16_000 ? combined.slice(-16_000) : combined;
                    });
                }
            } catch (err: unknown) {
                pinnedSlotMapRef.current = prevPinnedMap;
                setPinnedSlotMap(prevPinnedMap);
                setDragNotice({
                    tone: 'error',
                    text: `Lỗi tự động co cụm Pin theo layout ${targetLayout}: ${getErrorMessage(err)}`,
                });
            } finally {
                isReorderingRef.current = false;
                setIsReordering(false);
            }
        },
        [
            conferenceAlias,
            displayName,
            layoutGeometries,
            participantsRef,
            pinnedSlotMapRef,
            resolvedNode,
            role,
            selfUuid,
            setLastResponse,
            setPinnedSlotMap,
            token,
        ]
    );

    useEffect(() => {
        if (!token) {
            lastKnownLayoutRef.current = null;
            return;
        }
        const knownMax = getMaxSlotsForLayout(currentView, layoutGeometries);
        if (!knownMax) return;

        const prevLayout = lastKnownLayoutRef.current;
        lastKnownLayoutRef.current = currentView;

        if (prevLayout && prevLayout !== currentView && role === 'HOST') {
            void syncReflowPinningForLayout(currentView, 'sse');
        }
    }, [currentView, layoutGeometries, role, syncReflowPinningForLayout, token]);

    const applyPinningSlotMap = useCallback(
        async (nextSlotMap: Record<number, string>, minMaxSlotIdx: number) => {
            const prevPinnedMap = { ...pinnedSlotMapRef.current };
            const payload = buildDynamicPinningPayload(nextSlotMap, minMaxSlotIdx);
            const bodyJson = JSON.stringify(payload, null, 2);
            syncCalledEndpoint('POST', 'set_pinning_config', bodyJson);

            pinnedSlotMapRef.current = nextSlotMap;
            setPinnedSlotMap(nextSlotMap);
            isReorderingRef.current = true;
            setIsReordering(true);

            try {
                const res = await sendRawPexipRequest({
                    nodeAddress: resolvedNode,
                    conferenceAlias,
                    token,
                    method: 'POST',
                    path: 'set_pinning_config',
                    body: bodyJson,
                });

                if (!isPexipApiSuccess(res)) {
                    pinnedSlotMapRef.current = prevPinnedMap;
                    setPinnedSlotMap(prevPinnedMap);
                    const errDetail = res.isJson ? JSON.stringify(res.data) : String(res.data);
                    setDragNotice({
                        tone: 'error',
                        text: `Gửi set_pinning_config thất bại (HTTP ${res.status}): ${errDetail}`,
                    });
                    setLastResponse(`HTTP ${res.status}:\n${errDetail}`);
                    return;
                }

                setLastResponse(
                    `POST /set_pinning_config (HTTP ${res.status}):\n${JSON.stringify(
                        res.data,
                        null,
                        2
                    )}\n\nPayload đã gửi:\n${bodyJson}`
                );
            } catch (err: unknown) {
                pinnedSlotMapRef.current = prevPinnedMap;
                setPinnedSlotMap(prevPinnedMap);
                const msg = getErrorMessage(err);
                setDragNotice({ tone: 'error', text: `Lỗi gọi set_pinning_config: ${msg}` });
                setLastResponse(`Request Error: ${msg}`);
            } finally {
                isReorderingRef.current = false;
                setIsReordering(false);
            }
        },
        [
            conferenceAlias,
            pinnedSlotMapRef,
            resolvedNode,
            setLastResponse,
            setPinnedSlotMap,
            syncCalledEndpoint,
            token,
        ]
    );

    // Dùng snapshotRef thay vì snapshot để callback ổn định 100%, không phá React.memo của SlotStageView
    const handleReorderSlot = useCallback(
        async (draggedUuid: string, targetSlotIdx: number) => {
            const currentSnapshot = snapshotRef.current;
            if (!token || !currentSnapshot || isReorderingRef.current) return;
            if (isAdaptiveLayout(currentSnapshot.layout)) {
                setDragNotice({
                    tone: 'error',
                    text: `Layout "${currentSnapshot.layout}" (Adaptive Composition) không hỗ trợ kéo thả Pin trên Pexip MCU. Hãy chọn layout cố định (1:7, 2x2, 3x3, executive_stage, 1:33...).`,
                });
                return;
            }
            setDragNotice(null);

            const nextSlotMap: Record<number, string> = {};
            let sourceSlotIdx: number | null = null;
            for (const item of currentSnapshot.active_slots) {
                nextSlotMap[item.slot] = item.uuid;
                if (item.uuid === draggedUuid) sourceSlotIdx = item.slot;
            }

            if (sourceSlotIdx === targetSlotIdx && pinnedSlotMapRef.current[targetSlotIdx] === draggedUuid) return;

            const targetOccupantUuid = nextSlotMap[targetSlotIdx];
            if (targetOccupantUuid && sourceSlotIdx !== null) {
                nextSlotMap[targetSlotIdx] = draggedUuid;
                nextSlotMap[sourceSlotIdx] = targetOccupantUuid;
            } else {
                if (sourceSlotIdx !== null) delete nextSlotMap[sourceSlotIdx];
                nextSlotMap[targetSlotIdx] = draggedUuid;
            }

            await applyPinningSlotMap(nextSlotMap, targetSlotIdx);
        },
        [applyPinningSlotMap, pinnedSlotMapRef, snapshotRef, token]
    );

    const handleUnpinSlot = useCallback(
        async (slotIdx: number) => {
            if (!token || isReorderingRef.current) return;
            const prevPinnedMap = { ...pinnedSlotMapRef.current };
            if (!(slotIdx in prevPinnedMap)) return;

            const nextSlotMap: Record<number, string> = { ...prevPinnedMap };
            delete nextSlotMap[slotIdx];
            setDragNotice(null);

            if (Object.keys(nextSlotMap).length > 0) {
                await applyPinningSlotMap(nextSlotMap, 0);
                return;
            }

            isReorderingRef.current = true;
            setIsReordering(true);
            try {
                const res = await sendRawPexipRequest({
                    nodeAddress: resolvedNode,
                    conferenceAlias,
                    token,
                    method: 'POST',
                    path: 'set_pinning_config',
                    body: JSON.stringify({ pinning_config: '' }),
                });
                syncCalledEndpoint('POST', 'set_pinning_config', JSON.stringify({ pinning_config: '' }));
                if (!isPexipApiSuccess(res)) {
                    pinnedSlotMapRef.current = prevPinnedMap;
                    setPinnedSlotMap(prevPinnedMap);
                    setDragNotice({
                        tone: 'error',
                        text: `Không thể bỏ ghim ô #${slotIdx + 1} (HTTP ${res.status}).`,
                    });
                    setLastResponse(
                        `POST /set_pinning_config (reset slot #${slotIdx + 1}, HTTP ${res.status}):\n${JSON.stringify(
                            res.data,
                            null,
                            2
                        )}`
                    );
                    return;
                }
                pinnedSlotMapRef.current = {};
                setPinnedSlotMap({});
                setLastResponse(
                    `POST /set_pinning_config (reset slot #${slotIdx + 1}, HTTP ${res.status}):\n${JSON.stringify(
                        res.data,
                        null,
                        2
                    )}`
                );
                await refreshParticipants();
            } catch (err: unknown) {
                pinnedSlotMapRef.current = prevPinnedMap;
                setPinnedSlotMap(prevPinnedMap);
                const msg = getErrorMessage(err);
                setDragNotice({ tone: 'error', text: `Lỗi bỏ ghim ô #${slotIdx + 1}: ${msg}` });
                setLastResponse(`Request Error: ${msg}`);
            } finally {
                isReorderingRef.current = false;
                setIsReordering(false);
            }
        },
        [
            applyPinningSlotMap,
            conferenceAlias,
            pinnedSlotMapRef,
            refreshParticipants,
            resolvedNode,
            setLastResponse,
            setPinnedSlotMap,
            syncCalledEndpoint,
            token,
        ]
    );

    const handleClearSpotlights = useCallback(async () => {
        if (!token || isReorderingRef.current) return;
        isReorderingRef.current = true;
        setIsReordering(true);
        setDragNotice(null);
        const logs: string[] = [];

        try {
            if (Object.keys(pinnedSlotMapRef.current).length > 0) {
                const unpinRes = await sendRawPexipRequest({
                    nodeAddress: resolvedNode,
                    conferenceAlias,
                    token,
                    method: 'POST',
                    path: 'set_pinning_config',
                    body: JSON.stringify({ pinning_config: '' }),
                });
                logs.push(`[1] POST /set_pinning_config (reset) -> ${JSON.stringify(unpinRes.data)}`);
            }

            const clearRes = await sendRawPexipRequest({
                nodeAddress: resolvedNode,
                conferenceAlias,
                token,
                method: 'POST',
                path: 'clearspotlights',
                body: '{}',
            });
            syncCalledEndpoint('POST', 'clearspotlights', '{}');
            logs.push(`[2] POST /clearspotlights -> ${JSON.stringify(clearRes.data)}`);

            pinnedSlotMapRef.current = {};
            setPinnedSlotMap({});
            patchParticipantLocal('*', { spotlight: 0 });
            setLastResponse(logs.join('\n'));
            await refreshParticipants();
        } catch (err: unknown) {
            setLastResponse(`Lỗi bỏ pin/spotlight: ${getErrorMessage(err)}`);
        } finally {
            isReorderingRef.current = false;
            setIsReordering(false);
        }
    }, [
        conferenceAlias,
        patchParticipantLocal,
        pinnedSlotMapRef,
        refreshParticipants,
        resolvedNode,
        setLastResponse,
        setPinnedSlotMap,
        syncCalledEndpoint,
        token,
    ]);

    return useMemo(
        () => ({
            isReordering,
            dragNotice,
            setDragNotice,
            dismissDragNotice,
            lastKnownLayoutRef,
            syncReflowPinningForLayout,
            handleReorderSlot,
            handleUnpinSlot,
            handleClearSpotlights,
        }),
        [
            dismissDragNotice,
            dragNotice,
            handleClearSpotlights,
            handleReorderSlot,
            handleUnpinSlot,
            isReordering,
            syncReflowPinningForLayout,
        ]
    );
}
