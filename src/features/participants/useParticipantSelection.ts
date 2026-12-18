import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react';
import type { OpsParticipant } from '@contracts/cluster';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { ParticipantQosSummary, QuickSelectMode } from '@/types/pexip';
import { resolveParticipantQuality } from './participantQuality';
import { EMPTY_UUIDS, type FilterChip } from './participantTableTypes';

interface UseParticipantSelectionParams {
    selectedSet: Set<string>;
    setSelectedSet: Dispatch<SetStateAction<Set<string>>>;
    setFilterChip: Dispatch<SetStateAction<FilterChip>>;
    filteredLive: PexipParticipant[];
    opsMetaById: Map<string, OpsParticipant>;
    qosByUuid: Record<string, ParticipantQosSummary>;
    slotByUuid: Map<string, ActiveSlotItem>;
    isTabActive: boolean;
}

export function useParticipantSelection({
    selectedSet,
    setSelectedSet,
    setFilterChip,
    filteredLive,
    opsMetaById,
    qosByUuid,
    slotByUuid,
    isTabActive,
}: UseParticipantSelectionParams) {
    const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
    const lastClickedUuidRef = useRef<string | null>(null);

    const quickContextRef = useRef({
        filteredLive,
        opsMetaById,
        qosByUuid,
        slotByUuid,
    });
    useEffect(() => {
        quickContextRef.current = { filteredLive, opsMetaById, qosByUuid, slotByUuid };
    }, [filteredLive, opsMetaById, qosByUuid, slotByUuid]);

    const filteredLiveIdSet = useMemo(() => {
        const set = new Set<string>();
        for (let i = 0; i < filteredLive.length; i++) {
            set.add(filteredLive[i].uuid);
        }
        return set;
    }, [filteredLive]);

    const validSelectedUuids = useMemo(() => {
        if (selectedSet.size === 0 || filteredLiveIdSet.size === 0) return EMPTY_UUIDS;
        const valid: string[] = [];
        for (const id of selectedSet) {
            if (filteredLiveIdSet.has(id)) valid.push(id);
        }
        return valid.length > 0 ? valid : EMPTY_UUIDS;
    }, [filteredLiveIdSet, selectedSet]);

    const toggleOne = useCallback(
        (uuid: string, shiftKey = false) => {
            const liveList = quickContextRef.current.filteredLive;
            const lastUuid = lastClickedUuidRef.current;
            lastClickedUuidRef.current = uuid;

            setSelectedSet((prev) => {
                const next = new Set(prev);
                if (shiftKey && lastUuid && lastUuid !== uuid) {
                    const fromIdx = liveList.findIndex((p) => p.uuid === lastUuid);
                    const toIdx = liveList.findIndex((p) => p.uuid === uuid);
                    if (fromIdx !== -1 && toIdx !== -1) {
                        const start = Math.min(fromIdx, toIdx);
                        const end = Math.max(fromIdx, toIdx);
                        const targetChecked = !prev.has(uuid);
                        for (let i = start; i <= end; i++) {
                            const id = liveList[i].uuid;
                            if (targetChecked) next.add(id);
                            else next.delete(id);
                        }
                        return next;
                    }
                }
                if (next.has(uuid)) next.delete(uuid);
                else next.add(uuid);
                return next;
            });
        },
        [setSelectedSet]
    );

    const selectAll = useCallback(
        () => setSelectedSet(new Set(quickContextRef.current.filteredLive.map((p) => p.uuid))),
        [setSelectedSet]
    );

    const handleQuickSelect = useCallback(
        (mode: QuickSelectMode) => {
            const {
                filteredLive: liveList,
                opsMetaById: opsMap,
                qosByUuid: qosMap,
                slotByUuid: slotMap,
            } = quickContextRef.current;

            if (mode === 'invert') {
                setSelectedSet((prev) => {
                    const next = new Set(prev);
                    for (const p of liveList) {
                        if (next.has(p.uuid)) next.delete(p.uuid);
                        else next.add(p.uuid);
                    }
                    return next;
                });
                return;
            }

            const picked = new Set<string>();
            for (const p of liveList) {
                if (mode === 'all') {
                    picked.add(p.uuid);
                } else if (mode === 'guests' && p.role !== 'chair') {
                    picked.add(p.uuid);
                } else if (mode === 'hosts' && p.role === 'chair') {
                    picked.add(p.uuid);
                } else if (mode === 'unmuted' && p.is_muted !== 'YES' && !p.is_client_muted) {
                    picked.add(p.uuid);
                } else if (mode === 'poor') {
                    const q = resolveParticipantQuality(qosMap[p.uuid], opsMap.get(p.uuid)?.packetLoss);
                    if (q === 'bad' || q === 'terrible') picked.add(p.uuid);
                } else if (
                    mode === 'raised_hand' &&
                    ((p.buzz_time ?? 0) > 0 || Boolean(slotMap.get(p.uuid)?.hand_raised))
                ) {
                    picked.add(p.uuid);
                }
            }
            setSelectedSet(picked);
        },
        [setSelectedSet]
    );

    const clearSelection = useCallback(() => {
        lastClickedUuidRef.current = null;
        setSelectedSet(new Set());
        setFilterChip((prev) => (prev === 'selected' ? 'all' : prev));
    }, [setFilterChip, setSelectedSet]);

    const hasSelection = validSelectedUuids.length > 0;
    const allFilteredSelected =
        filteredLiveIdSet.size > 0 && validSelectedUuids.length === filteredLiveIdSet.size;

    useEffect(() => {
        if (headerCheckboxRef.current) {
            headerCheckboxRef.current.indeterminate = hasSelection && !allFilteredSelected;
        }
    }, [allFilteredSelected, hasSelection]);

    useEffect(() => {
        if (!isTabActive || !hasSelection) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (document.querySelector('.ops-modal-overlay, .ops-popover')) return;
            const activeTag = document.activeElement?.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
            clearSelection();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [clearSelection, hasSelection, isTabActive]);

    return {
        headerCheckboxRef,
        validSelectedUuids,
        hasSelection,
        allFilteredSelected,
        toggleOne,
        selectAll,
        handleQuickSelect,
        clearSelection,
    };
}
