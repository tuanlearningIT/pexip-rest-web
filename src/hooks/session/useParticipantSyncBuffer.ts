import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { sendRawPexipRequest } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import type { ParticipantSyncState } from '@/types/pexip';
import { formatTimeVi } from '@/utils/formatters';
import {
    getSpotlightTimestamp,
    isInternalApiBot,
    isParticipantVideoOff,
} from '@/utils/layout';
import { computeParticipantSyncDiff, prunePinnedSlotMap } from './stageOrderHelpers';

const SSE_BATCH_PARTICIPANT_THRESHOLD = 50;
const SSE_PARTICIPANT_COALESCE_MS = 100;
const SSE_SYNC_MAX_TIMEOUT_MS = 30_000;

export const INITIAL_SYNC_STATE: ParticipantSyncState = {
    status: 'idle',
    syncCount: 0,
    inFlightCount: 0,
    lastSyncAt: null,
    lastSummary: null,
};

interface UseParticipantSyncBufferParams {
    activeAliasRef: MutableRefObject<string>;
    botDisplayNameRef: MutableRefObject<string>;
    selfUuidRef: MutableRefObject<string>;
    participantsBufferRef: MutableRefObject<Record<string, PexipParticipant>>;
    preserveVisualOrderOnUnspotlight: (uuids: string[]) => void;
    demoteVideoOffParticipant: (uuid: string | string[]) => void;
    clearVideoDemotedParticipant: (uuid: string | string[]) => void;
    pruneDeletedParticipant: (uuid: string) => void;
    pruneSyncedParticipants: (syncedUuids: Set<string>) => void;
}

export function useParticipantSyncBuffer({
    activeAliasRef,
    botDisplayNameRef,
    selfUuidRef,
    participantsBufferRef,
    preserveVisualOrderOnUnspotlight,
    demoteVideoOffParticipant,
    clearVideoDemotedParticipant,
    pruneDeletedParticipant,
    pruneSyncedParticipants,
}: UseParticipantSyncBufferParams) {
    const [participants, setParticipants] = useState<Record<string, PexipParticipant>>({});
    const [pinnedSlotMap, setPinnedSlotMap] = useState<Record<number, string>>({});
    const [syncState, setSyncState] = useState<ParticipantSyncState>(INITIAL_SYNC_STATE);
    const [recentlyArrivedUuids, setRecentlyArrivedUuids] = useState<ReadonlySet<string>>(() => new Set());

    const isSyncingRef = useRef(false);
    const hasSseSyncedSessionRef = useRef(false);
    const syncFallbackTimerRef = useRef<number | null>(null);
    const syncMaxTimerRef = useRef<number | null>(null);
    const syncCountThrottleTimerRef = useRef<number | null>(null);
    const participantsFlushTimerRef = useRef<number | null>(null);
    const pendingDeletedUuidsRef = useRef<Set<string>>(new Set());
    const prevSyncSnapshotRef = useRef<Record<string, PexipParticipant>>({});
    const arrivalTimersRef = useRef<Map<string, number>>(new Map());

    const clearArrivalTimers = useCallback(() => {
        for (const timer of arrivalTimersRef.current.values()) {
            window.clearTimeout(timer);
        }
        arrivalTimersRef.current.clear();
        setRecentlyArrivedUuids((prev) => (prev.size === 0 ? prev : new Set()));
    }, []);

    useEffect(() => clearArrivalTimers, [clearArrivalTimers]);

    const markParticipantArrived = useCallback((uuid: string) => {
        const existingTimer = arrivalTimersRef.current.get(uuid);
        if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
        }
        setRecentlyArrivedUuids((prev) => {
            if (prev.has(uuid)) return prev;
            const next = new Set(prev);
            next.add(uuid);
            return next;
        });
        const timer = window.setTimeout(() => {
            arrivalTimersRef.current.delete(uuid);
            setRecentlyArrivedUuids((prev) => {
                if (!prev.has(uuid)) return prev;
                const next = new Set(prev);
                next.delete(uuid);
                return next;
            });
        }, 2200);
        arrivalTimersRef.current.set(uuid, timer);
    }, []);

    const clearSyncTimers = useCallback(() => {
        if (syncFallbackTimerRef.current) {
            window.clearTimeout(syncFallbackTimerRef.current);
            syncFallbackTimerRef.current = null;
        }
        if (syncMaxTimerRef.current) {
            window.clearTimeout(syncMaxTimerRef.current);
            syncMaxTimerRef.current = null;
        }
        if (syncCountThrottleTimerRef.current) {
            window.clearTimeout(syncCountThrottleTimerRef.current);
            syncCountThrottleTimerRef.current = null;
        }
        if (participantsFlushTimerRef.current) {
            window.clearTimeout(participantsFlushTimerRef.current);
            participantsFlushTimerRef.current = null;
        }
        pendingDeletedUuidsRef.current.clear();
        isSyncingRef.current = false;
    }, []);

    const flushParticipantsBufferNow = useCallback(() => {
        if (participantsFlushTimerRef.current) {
            window.clearTimeout(participantsFlushTimerRef.current);
            participantsFlushTimerRef.current = null;
        }
        const snapshotMap = { ...participantsBufferRef.current };
        participantsBufferRef.current = snapshotMap;
        setParticipants(snapshotMap);

        if (pendingDeletedUuidsRef.current.size > 0) {
            const deletedSet = new Set(pendingDeletedUuidsRef.current);
            pendingDeletedUuidsRef.current.clear();
            for (const uuid of deletedSet) {
                pruneDeletedParticipant(uuid);
            }
            setPinnedSlotMap((prev) => prunePinnedSlotMap(prev, (id) => !deletedSet.has(id)));
        }
    }, [participantsBufferRef, pruneDeletedParticipant]);

    const scheduleParticipantsFlush = useCallback(
        (immediate = false) => {
            if (immediate) {
                flushParticipantsBufferNow();
                return;
            }
            if (participantsFlushTimerRef.current !== null) return;
            participantsFlushTimerRef.current = window.setTimeout(() => {
                participantsFlushTimerRef.current = null;
                flushParticipantsBufferNow();
            }, SSE_PARTICIPANT_COALESCE_MS);
        },
        [flushParticipantsBufferNow]
    );

    const disconnectParticipant = useCallback(
        (node: string, activeToken: string, uuid: string) => {
            void sendRawPexipRequest({
                nodeAddress: node,
                conferenceAlias: activeAliasRef.current,
                token: activeToken,
                method: 'POST',
                path: `participants/${encodeURIComponent(uuid)}/disconnect`,
                body: '{}',
            }).catch(() => undefined);
        },
        [activeAliasRef]
    );

    const applyParticipantsList = useCallback(
        (
            list: PexipParticipant[],
            myUuid: string,
            myName: string,
            purgeOwnOrphanCtx?: { node: string; token: string; role: string }
        ): PexipParticipant[] => {
            const nextMap: Record<string, PexipParticipant> = {};
            for (const p of list) {
                if (
                    purgeOwnOrphanCtx &&
                    purgeOwnOrphanCtx.role === 'HOST' &&
                    p.uuid !== myUuid &&
                    myName &&
                    p.display_name === myName
                ) {
                    disconnectParticipant(purgeOwnOrphanCtx.node, purgeOwnOrphanCtx.token, p.uuid);
                    continue;
                }
                if (isInternalApiBot(p, myUuid, myName)) continue;
                nextMap[p.uuid] = p;
            }
            participantsBufferRef.current = nextMap;
            setParticipants(nextMap);
            return Object.values(nextMap);
        },
        [disconnectParticipant, participantsBufferRef]
    );

    const patchParticipantLocal = useCallback(
        (uuid: string | string[] | '*', patch: Partial<PexipParticipant>) => {
            const current = participantsBufferRef.current;
            const next: Record<string, PexipParticipant> = { ...current };
            const unspotlightedUuids: string[] = [];
            const turnedVideoOffUuids: string[] = [];
            const turnedVideoOnUuids: string[] = [];

            const applyToOne = (targetId: string) => {
                const prevP = next[targetId];
                if (!prevP) return;
                const updatedP = { ...prevP, ...patch };
                if (patch.spotlight === 0 && getSpotlightTimestamp(prevP) > 0) {
                    unspotlightedUuids.push(targetId);
                }
                if (!isParticipantVideoOff(prevP) && isParticipantVideoOff(updatedP)) {
                    turnedVideoOffUuids.push(targetId);
                } else if (isParticipantVideoOff(prevP) && !isParticipantVideoOff(updatedP)) {
                    turnedVideoOnUuids.push(targetId);
                }
                next[targetId] = updatedP;
            };

            if (uuid === '*') {
                if (patch.spotlight === 0) {
                    const prevSpotlit = Object.values(current)
                        .filter((p) => getSpotlightTimestamp(p) > 0)
                        .sort((a, b) => getSpotlightTimestamp(a) - getSpotlightTimestamp(b));
                    for (const p of prevSpotlit) unspotlightedUuids.push(p.uuid);
                }
                for (const key of Object.keys(next)) {
                    next[key] = { ...next[key], ...patch };
                }
            } else if (Array.isArray(uuid)) {
                for (const id of uuid) applyToOne(id);
            } else {
                applyToOne(uuid);
            }
            participantsBufferRef.current = next;
            setParticipants(next);

            if (unspotlightedUuids.length > 0) {
                preserveVisualOrderOnUnspotlight(unspotlightedUuids);
            }
            if (turnedVideoOffUuids.length > 0) {
                demoteVideoOffParticipant(turnedVideoOffUuids);
            }
            if (turnedVideoOnUuids.length > 0) {
                clearVideoDemotedParticipant(turnedVideoOnUuids);
            }
        },
        [
            clearVideoDemotedParticipant,
            demoteVideoOffParticipant,
            participantsBufferRef,
            preserveVisualOrderOnUnspotlight,
        ]
    );

    const finalizeParticipantSync = useCallback(() => {
        clearSyncTimers();
        hasSseSyncedSessionRef.current = true;
        const synced = { ...participantsBufferRef.current };
        const syncedUuids = new Set(Object.keys(synced));
        const diff = computeParticipantSyncDiff(prevSyncSnapshotRef.current, synced);

        setParticipants(synced);
        pruneSyncedParticipants(syncedUuids);
        setPinnedSlotMap((prev) => prunePinnedSlotMap(prev, (id) => syncedUuids.has(id)));

        setSyncState((prev) => ({
            status: 'synced',
            syncCount: prev.syncCount + 1,
            inFlightCount: diff.total,
            lastSyncAt: formatTimeVi(),
            lastSummary: diff,
        }));
    }, [clearSyncTimers, participantsBufferRef, pruneSyncedParticipants]);

    const handleParticipantSyncBegin = useCallback(() => {
        prevSyncSnapshotRef.current = { ...participantsBufferRef.current };
        isSyncingRef.current = true;
        participantsBufferRef.current = {};
        setSyncState((prev) => ({ ...prev, status: 'syncing', inFlightCount: 0 }));

        if (syncFallbackTimerRef.current) window.clearTimeout(syncFallbackTimerRef.current);
        if (syncMaxTimerRef.current) window.clearTimeout(syncMaxTimerRef.current);
        syncFallbackTimerRef.current = window.setTimeout(() => {
            syncFallbackTimerRef.current = null;
            if (isSyncingRef.current) finalizeParticipantSync();
        }, 3000);
        syncMaxTimerRef.current = window.setTimeout(() => {
            syncMaxTimerRef.current = null;
            if (isSyncingRef.current) finalizeParticipantSync();
        }, SSE_SYNC_MAX_TIMEOUT_MS);
    }, [finalizeParticipantSync, participantsBufferRef]);

    const handleParticipantSseUpsert = useCallback(
        (evtName: 'participant_create' | 'participant_update', p: PexipParticipant) => {
            const myName = botDisplayNameRef.current;
            const myUuid = selfUuidRef.current;
            if (isInternalApiBot(p, myUuid, myName)) return;

            if (isSyncingRef.current) {
                participantsBufferRef.current[p.uuid] = p;
                if (syncFallbackTimerRef.current) window.clearTimeout(syncFallbackTimerRef.current);
                syncFallbackTimerRef.current = window.setTimeout(() => {
                    syncFallbackTimerRef.current = null;
                    if (isSyncingRef.current) finalizeParticipantSync();
                }, 3000);
                if (!syncCountThrottleTimerRef.current) {
                    syncCountThrottleTimerRef.current = window.setTimeout(() => {
                        syncCountThrottleTimerRef.current = null;
                        if (isSyncingRef.current) {
                            const count = Object.keys(participantsBufferRef.current).length;
                            setSyncState((prev) => ({ ...prev, inFlightCount: count }));
                        }
                    }, 80);
                }
                return;
            }

            const prevParticipant = participantsBufferRef.current[p.uuid];
            if (evtName === 'participant_create' && hasSseSyncedSessionRef.current && !prevParticipant) {
                markParticipantArrived(p.uuid);
            }
            const wasSpotlightTurnedOff =
                evtName === 'participant_update' &&
                Boolean(prevParticipant && getSpotlightTimestamp(prevParticipant) > 0) &&
                getSpotlightTimestamp(p) === 0;
            const wasSpotlightTurnedOn =
                evtName === 'participant_update' &&
                (!prevParticipant || getSpotlightTimestamp(prevParticipant) === 0) &&
                getSpotlightTimestamp(p) > 0;
            const wasVideoTurnedOff =
                evtName === 'participant_update' &&
                Boolean(prevParticipant && !isParticipantVideoOff(prevParticipant)) &&
                isParticipantVideoOff(p);
            const wasVideoTurnedOn =
                evtName === 'participant_update' &&
                Boolean(prevParticipant && isParticipantVideoOff(prevParticipant)) &&
                !isParticipantVideoOff(p);

            participantsBufferRef.current[p.uuid] = p;
            pendingDeletedUuidsRef.current.delete(p.uuid);
            const isPriorityChange =
                wasSpotlightTurnedOff ||
                wasSpotlightTurnedOn ||
                wasVideoTurnedOff ||
                wasVideoTurnedOn;
            const isSmallRoom =
                Object.keys(participantsBufferRef.current).length <= SSE_BATCH_PARTICIPANT_THRESHOLD;
            scheduleParticipantsFlush(isSmallRoom || isPriorityChange);
            if (wasSpotlightTurnedOff) preserveVisualOrderOnUnspotlight([p.uuid]);
            if (wasVideoTurnedOff) demoteVideoOffParticipant(p.uuid);
            else if (wasVideoTurnedOn) clearVideoDemotedParticipant(p.uuid);
        },
        [
            botDisplayNameRef,
            clearVideoDemotedParticipant,
            demoteVideoOffParticipant,
            finalizeParticipantSync,
            markParticipantArrived,
            participantsBufferRef,
            preserveVisualOrderOnUnspotlight,
            scheduleParticipantsFlush,
            selfUuidRef,
        ]
    );

    const handleParticipantSseDelete = useCallback(
        (uuid: string) => {
            delete participantsBufferRef.current[uuid];
            const arrivalTimer = arrivalTimersRef.current.get(uuid);
            if (arrivalTimer !== undefined) {
                window.clearTimeout(arrivalTimer);
                arrivalTimersRef.current.delete(uuid);
            }
            if (!isSyncingRef.current) {
                pendingDeletedUuidsRef.current.add(uuid);
                const isSmallRoom =
                    Object.keys(participantsBufferRef.current).length <= SSE_BATCH_PARTICIPANT_THRESHOLD;
                scheduleParticipantsFlush(isSmallRoom);
            }
        },
        [participantsBufferRef, scheduleParticipantsFlush]
    );

    const resetParticipantBuffer = useCallback(() => {
        clearSyncTimers();
        clearArrivalTimers();
        participantsBufferRef.current = {};
        prevSyncSnapshotRef.current = {};
        hasSseSyncedSessionRef.current = false;
        setParticipants({});
        setPinnedSlotMap({});
        setSyncState(INITIAL_SYNC_STATE);
    }, [clearArrivalTimers, clearSyncTimers, participantsBufferRef]);

    return {
        participants,
        pinnedSlotMap,
        setPinnedSlotMap,
        syncState,
        recentlyArrivedUuids,
        isSyncingRef,
        hasSseSyncedSessionRef,
        clearSyncTimers,
        disconnectParticipant,
        applyParticipantsList,
        patchParticipantLocal,
        finalizeParticipantSync,
        handleParticipantSyncBegin,
        handleParticipantSseUpsert,
        handleParticipantSseDelete,
        resetParticipantBuffer,
    };
}
