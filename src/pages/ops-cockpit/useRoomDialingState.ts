import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { isSameEndpointAlias, normalizeEndpointAlias } from '@contracts/constants';
import { opsApi } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction } from '@/types/pexip';
import { getErrorMessage, safeTrim } from '@/utils/formatters';
import {
    buildSyntheticCancelledParticipant,
    CANCEL_BADGE_TTL_MS,
    CANCEL_SUPPRESS_TTL_MS,
    opsToDialTarget,
    OPTIMISTIC_DIAL_TTL_MS,
    PENDING_SLOT_PIN_TTL_MS,
} from './dialingHelpers';
import { useCenterDialDrop } from './useCenterDialDrop';
import { useDialingAliases } from './useDialingAliases';

interface DialOutParams {
    destination: string;
    protocol: 'sip' | 'h323' | 'rtmp' | 'mssip';
    role: 'GUEST' | 'HOST';
    sourceDisplayName: string;
}

interface DragNotice {
    tone: 'info' | 'error';
    text: string;
}

interface UseRoomDialingStateParams {
    backendOnline: boolean;
    backendConfId: string | undefined;
    conferenceAlias: string;
    isConnected: boolean;
    canControlSlots: boolean;
    isReordering: boolean;
    participants: PexipParticipant[];
    participantsRef: MutableRefObject<PexipParticipant[]>;
    opsParticipants: OpsParticipant[];
    handleDialOut: (payload: DialOutParams) => void;
    handleBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    handleReorderSlot: (uuid: string, targetSlotIndex: number) => Promise<void>;
    patchParticipantLocal: (uuid: string | string[] | '*', patch: Partial<PexipParticipant>) => void;
    setDragNotice: (notice: DragNotice | null) => void;
}

export function useRoomDialingState({
    backendOnline,
    backendConfId,
    conferenceAlias,
    isConnected,
    canControlSlots,
    isReordering,
    participants,
    participantsRef,
    opsParticipants,
    handleDialOut,
    handleBatchAction,
    handleReorderSlot,
    patchParticipantLocal,
    setDragNotice,
}: UseRoomDialingStateParams) {
    const [participantsActionBusy, setParticipantsActionBusy] = useState(false);
    const [optimisticDialing, setOptimisticDialing] = useState<DialTarget[]>(() => []);
    const [cancellingAliases, setCancellingAliases] = useState<string[]>(() => []);
    const [optimisticCancelled, setOptimisticCancelled] = useState<OpsParticipant[]>(() => []);

    const optimisticDialingRef = useRef(optimisticDialing);
    const optimisticCancelledRef = useRef(optimisticCancelled);
    const opsParticipantsRef = useRef(opsParticipants);
    const dialTimersRef = useRef<Map<string, number>>(new Map());
    const cancelTimersRef = useRef<Map<string, number>>(new Map());
    const cancelledDialMapRef = useRef<Map<string, number>>(new Map());
    const cancelSentIdsRef = useRef<Set<string>>(new Set());
    const pendingSlotPinsRef = useRef<Array<{ alias: string; slotIndex: number; expiresAt: number }>>([]);

    useEffect(() => { optimisticDialingRef.current = optimisticDialing; }, [optimisticDialing]);
    useEffect(() => { optimisticCancelledRef.current = optimisticCancelled; }, [optimisticCancelled]);
    useEffect(() => { opsParticipantsRef.current = opsParticipants; }, [opsParticipants]);

    useEffect(() => {
        const dialTimers = dialTimersRef.current;
        const cancelTimers = cancelTimersRef.current;
        return () => {
            for (const id of dialTimers.values()) window.clearTimeout(id);
            dialTimers.clear();
            for (const id of cancelTimers.values()) window.clearTimeout(id);
            cancelTimers.clear();
        };
    }, []);

    useEffect(() => {
        pendingSlotPinsRef.current = [];
    }, [conferenceAlias, isConnected]);

    const {
        visibleParticipants,
        visibleOpsParticipants,
        connectedAliases,
        dialingAliases,
        disconnectedAliases,
        disconnectedCount,
        connectedAliasesRef,
        dialingAliasesRef,
    } = useDialingAliases({
        participants,
        opsParticipants,
        optimisticDialing,
        cancellingAliases,
        optimisticCancelled,
    });

    const handleInviteSubmit = useCallback(
        async (targets: DialTarget[], saveToGuests: boolean, silentNotice = false) => {
            const eligibleTargets: DialTarget[] = [];
            for (const t of targets) {
                if (
                    connectedAliasesRef.current.some((a) => isSameEndpointAlias(a, t.alias)) ||
                    dialingAliasesRef.current.some((a) => isSameEndpointAlias(a, t.alias)) ||
                    eligibleTargets.some((e) => isSameEndpointAlias(e.alias, t.alias))
                ) {
                    continue;
                }
                eligibleTargets.push(t);
            }
            if (eligibleTargets.length === 0) {
                if (!silentNotice) {
                    setDragNotice({
                        tone: 'info',
                        text: 'Các đầu cuối đã chọn hiện đã có mặt hoặc đang được gọi trong phòng.',
                    });
                }
                return;
            }

            const dialedNow = eligibleTargets.map((t) => t.alias);
            for (const alias of dialedNow) {
                const normKey = normalizeEndpointAlias(alias) || alias;
                cancelledDialMapRef.current.delete(normKey);
                const prevCancelTimer = cancelTimersRef.current.get(normKey);
                if (prevCancelTimer !== undefined) {
                    window.clearTimeout(prevCancelTimer);
                    cancelTimersRef.current.delete(normKey);
                }
            }
            setCancellingAliases((prev) =>
                prev.filter((a) => !dialedNow.some((d) => isSameEndpointAlias(a, d)))
            );
            setOptimisticCancelled((prev) =>
                prev.filter((c) => !dialedNow.some((d) => isSameEndpointAlias(c.alias, d)))
            );
            setOptimisticDialing((prev) => [
                ...prev.filter((p) => !dialedNow.some((d) => isSameEndpointAlias(p.alias, d))),
                ...eligibleTargets,
            ]);
            const clearOptimistic = (aliases: string[]) => {
                setOptimisticDialing((prev) =>
                    prev.filter((p) => !aliases.some((d) => isSameEndpointAlias(p.alias, d)))
                );
            };

            try {
                if (backendOnline) {
                    if (!silentNotice) {
                        setDragNotice({
                            tone: 'info',
                            text: `Đã gửi lệnh mời ${eligibleTargets.length} đầu cuối vào phòng ${conferenceAlias}.`,
                        });
                    }
                    const targetId = backendConfId ?? safeTrim(conferenceAlias);
                    await opsApi.inviteParticipants(targetId, eligibleTargets, saveToGuests);
                } else {
                    for (const t of eligibleTargets) {
                        const proto =
                            t.protocol === 'h323' || t.protocol === 'rtmp' || t.protocol === 'mssip'
                                ? t.protocol
                                : 'sip';
                        handleDialOut({
                            destination: t.alias,
                            protocol: proto,
                            role: t.role === 'chair' ? 'HOST' : 'GUEST',
                            sourceDisplayName: t.displayName,
                        });
                    }
                }
                for (const alias of dialedNow) {
                    const normKey = normalizeEndpointAlias(alias) || alias;
                    const prevTimer = dialTimersRef.current.get(normKey);
                    if (prevTimer !== undefined) window.clearTimeout(prevTimer);
                    const timerId = window.setTimeout(() => {
                        dialTimersRef.current.delete(normKey);
                        clearOptimistic([alias]);
                    }, OPTIMISTIC_DIAL_TTL_MS);
                    dialTimersRef.current.set(normKey, timerId);
                }
            } catch (err) {
                for (const alias of dialedNow) {
                    const normKey = normalizeEndpointAlias(alias) || alias;
                    const prevTimer = dialTimersRef.current.get(normKey);
                    if (prevTimer !== undefined) {
                        window.clearTimeout(prevTimer);
                        dialTimersRef.current.delete(normKey);
                    }
                }
                clearOptimistic(dialedNow);
                throw err;
            }
        },
        [backendConfId, backendOnline, conferenceAlias, connectedAliasesRef, dialingAliasesRef, handleDialOut, setDragNotice]
    );

    const handleCancelDialing = useCallback(
        (alias: string) => {
            const trimmed = safeTrim(alias);
            if (!trimmed) return;
            const normKey = normalizeEndpointAlias(trimmed) || trimmed;
            const prevTimer = dialTimersRef.current.get(normKey);
            if (prevTimer !== undefined) {
                window.clearTimeout(prevTimer);
                dialTimersRef.current.delete(normKey);
            }
            cancelledDialMapRef.current.set(normKey, Date.now() + CANCEL_SUPPRESS_TTL_MS);
            setCancellingAliases((prev) =>
                prev.some((a) => isSameEndpointAlias(a, trimmed)) ? prev : [...prev, trimmed]
            );
            const optMatch = optimisticDialingRef.current.find((p) => isSameEndpointAlias(p.alias, trimmed));
            const hasExistingOp = opsParticipantsRef.current.some((op) => isSameEndpointAlias(op.alias, trimmed));
            if (!hasExistingOp) {
                const synthetic = buildSyntheticCancelledParticipant(trimmed, conferenceAlias, optMatch);
                setOptimisticCancelled((prev) => [
                    ...prev.filter((c) => !isSameEndpointAlias(c.alias, trimmed)),
                    synthetic,
                ]);
            }

            const prevCancelTimer = cancelTimersRef.current.get(normKey);
            if (prevCancelTimer !== undefined) window.clearTimeout(prevCancelTimer);
            const cancelTimerId = window.setTimeout(() => {
                cancelTimersRef.current.delete(normKey);
                setCancellingAliases((prev) => prev.filter((a) => !isSameEndpointAlias(a, trimmed)));
                setOptimisticCancelled((prev) => prev.filter((c) => !isSameEndpointAlias(c.alias, trimmed)));
            }, CANCEL_BADGE_TTL_MS);
            cancelTimersRef.current.set(normKey, cancelTimerId);

            setOptimisticDialing((prev) => prev.filter((p) => !isSameEndpointAlias(p.alias, trimmed)));
            setDragNotice(null);
            pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
                (item) => !isSameEndpointAlias(item.alias, trimmed)
            );

            const backendIds = new Set<string>();
            const clientIds = new Set<string>();
            const liveMatch = participantsRef.current.find(
                (p) => isSameEndpointAlias(p.uri, trimmed) || isSameEndpointAlias(p.display_name, trimmed)
            );
            if (liveMatch) {
                backendIds.add(liveMatch.uuid);
                clientIds.add(liveMatch.uuid);
            }
            for (const op of opsParticipantsRef.current) {
                if (op.state === 'connecting' && isSameEndpointAlias(op.alias, trimmed) && op.id && !op.id.startsWith('opt:')) {
                    backendIds.add(op.id);
                    clientIds.add(op.id);
                }
            }

            if (backendOnline && backendIds.size > 0) {
                const ids = [...backendIds];
                for (const id of ids) cancelSentIdsRef.current.add(id);
                void opsApi.disconnectParticipants(ids).catch((err) => {
                    for (const id of ids) cancelSentIdsRef.current.delete(id);
                    cancelledDialMapRef.current.delete(normKey);
                    setCancellingAliases((prev) => prev.filter((a) => !isSameEndpointAlias(a, trimmed)));
                    setDragNotice({ tone: 'error', text: `Lỗi hủy cuộc gọi "${trimmed}": ${getErrorMessage(err)}` });
                });
            } else if (clientIds.size > 0) {
                handleBatchAction([...clientIds], 'disconnect');
            }
        },
        [backendOnline, conferenceAlias, handleBatchAction, participantsRef, setDragNotice]
    );

    useEffect(() => {
        const map = cancelledDialMapRef.current;
        if (map.size === 0) return;
        const now = Date.now();
        for (const [k, exp] of map.entries()) {
            if (exp <= now) map.delete(k);
        }
        if (map.size === 0) return;

        const lateIds: string[] = [];
        for (const op of opsParticipants) {
            if (op.state !== 'connecting' || !op.id || op.id.startsWith('opt:')) continue;
            if (cancelSentIdsRef.current.has(op.id)) continue;
            for (const normKey of map.keys()) {
                if (isSameEndpointAlias(op.alias, normKey)) {
                    lateIds.push(op.id);
                    cancelSentIdsRef.current.add(op.id);
                    break;
                }
            }
        }
        for (const p of participants) {
            if (!p.uuid || cancelSentIdsRef.current.has(p.uuid)) continue;
            for (const normKey of map.keys()) {
                if (isSameEndpointAlias(p.uri, normKey) || isSameEndpointAlias(p.display_name, normKey)) {
                    lateIds.push(p.uuid);
                    cancelSentIdsRef.current.add(p.uuid);
                    break;
                }
            }
        }
        if (lateIds.length === 0) return;

        if (backendOnline) {
            void opsApi.disconnectParticipants(lateIds).catch(() => {
                for (const id of lateIds) cancelSentIdsRef.current.delete(id);
            });
        } else {
            handleBatchAction(lateIds, 'disconnect');
        }
    }, [backendOnline, handleBatchAction, opsParticipants, participants]);

    const handleDialFromDrawer = useCallback(
        (target: DialTarget) => {
            void handleInviteSubmit([target], false).catch((err) => {
                setDragNotice({ tone: 'error', text: `Lỗi gọi ra: ${getErrorMessage(err)}` });
            });
        },
        [handleInviteSubmit, setDragNotice]
    );

    const handleDropError = useCallback(
        (message: string) => setDragNotice({ tone: 'error', text: message }),
        [setDragNotice]
    );

    const {
        isDragDialOver,
        setIsDragDialOver,
        handleCenterDragEnter,
        handleCenterDragOver,
        handleCenterDragLeave,
        handleCenterDrop,
    } = useCenterDialDrop({
        canControlSlots,
        onInviteTargets: handleInviteSubmit,
        onDialSingle: handleDialFromDrawer,
        onError: handleDropError,
    });

    const handleDialToSlot = useCallback(
        (target: DialTarget, targetSlotIndex: number) => {
            setIsDragDialOver(false);
            const existing = participantsRef.current.find(
                (p) => isSameEndpointAlias(p.uri, target.alias) || isSameEndpointAlias(p.display_name, target.alias)
            );
            if (existing) {
                void handleReorderSlot(existing.uuid, targetSlotIndex);
                return;
            }
            const now = Date.now();
            pendingSlotPinsRef.current = [
                ...pendingSlotPinsRef.current.filter(
                    (item) =>
                        item.expiresAt > now &&
                        !isSameEndpointAlias(item.alias, target.alias) &&
                        item.slotIndex !== targetSlotIndex
                ),
                { alias: target.alias, slotIndex: targetSlotIndex, expiresAt: now + PENDING_SLOT_PIN_TTL_MS },
            ];
            setDragNotice({
                tone: 'info',
                text: `Đang gọi "${target.displayName || target.alias}" và sẽ tự động ghim vào ô #${targetSlotIndex + 1} khi kết nối.`,
            });
            void handleInviteSubmit([target], false, true).catch((err) => {
                pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
                    (item) => !isSameEndpointAlias(item.alias, target.alias)
                );
                setDragNotice({ tone: 'error', text: `Lỗi gọi ra: ${getErrorMessage(err)}` });
            });
        },
        [handleInviteSubmit, handleReorderSlot, participantsRef, setDragNotice, setIsDragDialOver]
    );

    useEffect(() => {
        const pending = pendingSlotPinsRef.current;
        if (!isConnected || isReordering || pending.length === 0) return;
        const now = Date.now();
        const remaining: typeof pending = [];
        let firstMatch: { uuid: string; slotIndex: number } | null = null;
        for (const item of pending) {
            if (item.expiresAt <= now) continue;
            if (!firstMatch) {
                const found = participants.find(
                    (p) =>
                        p.service_type !== 'connecting' &&
                        (isSameEndpointAlias(p.uri, item.alias) || isSameEndpointAlias(p.display_name, item.alias))
                );
                if (found) {
                    firstMatch = { uuid: found.uuid, slotIndex: item.slotIndex };
                    continue;
                }
            }
            remaining.push(item);
        }
        pendingSlotPinsRef.current = remaining;
        if (firstMatch) void handleReorderSlot(firstMatch.uuid, firstMatch.slotIndex);
    }, [handleReorderSlot, isConnected, isReordering, participants]);

    const handleReconnectParticipants = useCallback(
        (uuids: string[]) => {
            if (!backendOnline || uuids.length === 0) return;
            const realIds: string[] = [];
            const syntheticIds: string[] = [];
            for (const id of uuids) {
                if (id.startsWith('cancel:')) syntheticIds.push(id);
                else realIds.push(id);
            }
            const realIdSet = new Set(realIds);
            const syntheticIdSet = new Set(syntheticIds);
            const matchedOps = opsParticipantsRef.current.filter((op) => realIdSet.has(op.id));
            const matchedSynth = optimisticCancelledRef.current.filter((c) => syntheticIdSet.has(c.id));

            const realTargets = matchedOps.filter((op) => Boolean(op.alias)).map(opsToDialTarget);
            const synthTargets = matchedSynth.filter((c) => Boolean(c.alias)).map(opsToDialTarget);
            const reconnectingAliases = [...realTargets, ...synthTargets].map((t) => t.alias);

            if (reconnectingAliases.length > 0) {
                for (const alias of reconnectingAliases) {
                    const normKey = normalizeEndpointAlias(alias) || alias;
                    cancelledDialMapRef.current.delete(normKey);
                    const prevCancelTimer = cancelTimersRef.current.get(normKey);
                    if (prevCancelTimer !== undefined) {
                        window.clearTimeout(prevCancelTimer);
                        cancelTimersRef.current.delete(normKey);
                    }
                }
                setCancellingAliases((prev) =>
                    prev.filter((a) => !reconnectingAliases.some((r) => isSameEndpointAlias(a, r)))
                );
                setOptimisticCancelled((prev) =>
                    prev.filter((c) => !reconnectingAliases.some((r) => isSameEndpointAlias(c.alias, r)))
                );
            }

            if (synthTargets.length > 0) {
                void handleInviteSubmit(synthTargets, false).catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi gọi lại: ${getErrorMessage(err)}` });
                });
            }
            if (realIds.length === 0) return;

            if (realTargets.length > 0) {
                const realAliases = realTargets.map((t) => t.alias);
                setOptimisticDialing((prev) => [
                    ...prev.filter((p) => !realAliases.some((d) => isSameEndpointAlias(p.alias, d))),
                    ...realTargets,
                ]);
                for (const alias of realAliases) {
                    const normKey = normalizeEndpointAlias(alias) || alias;
                    const prevTimer = dialTimersRef.current.get(normKey);
                    if (prevTimer !== undefined) window.clearTimeout(prevTimer);
                    const timerId = window.setTimeout(() => {
                        dialTimersRef.current.delete(normKey);
                        setOptimisticDialing((prev) => prev.filter((p) => !isSameEndpointAlias(p.alias, alias)));
                    }, OPTIMISTIC_DIAL_TTL_MS);
                    dialTimersRef.current.set(normKey, timerId);
                }
            }

            setDragNotice({ tone: 'info', text: `Đã gửi lệnh gọi lại ${realIds.length} điểm cầu.` });
            setParticipantsActionBusy(true);
            void opsApi
                .reconnectParticipants(realIds)
                .catch((err) => {
                    if (realTargets.length > 0) {
                        const realAliases = realTargets.map((t) => t.alias);
                        setOptimisticDialing((prev) =>
                            prev.filter((p) => !realAliases.some((d) => isSameEndpointAlias(p.alias, d)))
                        );
                    }
                    setDragNotice({ tone: 'error', text: `Lỗi gọi lại: ${getErrorMessage(err)}` });
                })
                .finally(() => setParticipantsActionBusy(false));
        },
        [backendOnline, handleInviteSubmit, setDragNotice]
    );

    const handleRemoveKeptParticipants = useCallback(
        (uuids: string[]) => {
            if (!backendOnline || uuids.length === 0) return;
            const idSet = new Set(uuids);
            const removedAliases = opsParticipantsRef.current
                .filter((op) => idSet.has(op.id) && op.alias)
                .map((op) => op.alias);
            setOptimisticCancelled((prev) =>
                prev.filter(
                    (c) => !idSet.has(c.id) && !removedAliases.some((a) => isSameEndpointAlias(c.alias, a))
                )
            );
            const realIds = uuids.filter((id) => !id.startsWith('cancel:'));
            if (realIds.length > 0) void opsApi.removeKeptParticipants(realIds).catch(() => undefined);
        },
        [backendOnline]
    );

    const handleSetRoleParticipants = useCallback(
        (uuids: string[], nextRole: Role) => {
            if (!backendOnline || uuids.length === 0) return;
            setParticipantsActionBusy(true);
            void opsApi
                .setParticipantsRole(uuids, nextRole)
                .then(() => patchParticipantLocal(uuids, { role: nextRole }))
                .catch((err) => setDragNotice({ tone: 'error', text: `Lỗi đổi vai trò: ${getErrorMessage(err)}` }))
                .finally(() => setParticipantsActionBusy(false));
        },
        [backendOnline, patchParticipantLocal, setDragNotice]
    );

    return {
        participantsActionBusy,
        optimisticDialing,
        visibleParticipants,
        visibleOpsParticipants,
        connectedAliases,
        dialingAliases,
        disconnectedAliases,
        disconnectedCount,
        isDragDialOver,
        handleInviteSubmit,
        handleCancelDialing,
        handleDialFromDrawer,
        handleDialToSlot,
        handleReconnectParticipants,
        handleRemoveKeptParticipants,
        handleSetRoleParticipants,
        handleCenterDragEnter,
        handleCenterDragOver,
        handleCenterDragLeave,
        handleCenterDrop,
    };
}
