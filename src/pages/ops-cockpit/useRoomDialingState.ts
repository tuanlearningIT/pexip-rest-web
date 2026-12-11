import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type DragEvent,
    type MutableRefObject,
} from 'react';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { DIAL_DRAG_MIME, isSameEndpointAlias, normalizeEndpointAlias } from '@contracts/constants';
import { getActiveDialDrag, hasActiveDialDrag, setActiveDialDrag } from '@/constants/dnd';
import { opsApi } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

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
    const [isDragDialOver, setIsDragDialOver] = useState(false);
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

    useEffect(() => {
        optimisticDialingRef.current = optimisticDialing;
    }, [optimisticDialing]);

    useEffect(() => {
        optimisticCancelledRef.current = optimisticCancelled;
    }, [optimisticCancelled]);

    useEffect(() => {
        opsParticipantsRef.current = opsParticipants;
    }, [opsParticipants]);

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

    useEffect(() => {
        const clearDragState = () => {
            setIsDragDialOver(false);
        };
        window.addEventListener('dragend', clearDragState);
        return () => window.removeEventListener('dragend', clearDragState);
    }, []);

    const visibleParticipants = useMemo(() => {
        return participants.filter((p) => {
            if (p.service_type === 'connecting') return false;
            if (
                cancellingAliases.length > 0 &&
                cancellingAliases.some(
                    (a) => isSameEndpointAlias(p.uri, a) || isSameEndpointAlias(p.display_name, a)
                )
            ) {
                return false;
            }
            return true;
        });
    }, [cancellingAliases, participants]);

    const connectedAliasesKey = useMemo(() => {
        const list: string[] = [];
        for (const p of visibleParticipants) {
            if (p.uri) list.push(p.uri);
            else if (p.display_name) list.push(p.display_name);
        }
        for (const op of opsParticipants) {
            if (op.state === 'connected' && op.alias) list.push(op.alias);
        }
        return list.join('\u0001');
    }, [opsParticipants, visibleParticipants]);

    const connectedAliases = useMemo(
        () => (connectedAliasesKey ? connectedAliasesKey.split('\u0001') : []),
        [connectedAliasesKey]
    );

    const connectedAliasIndex = useMemo(() => {
        const fullSet = new Set<string>();
        const shortSet = new Set<string>();
        for (const raw of connectedAliases) {
            const n = normalizeEndpointAlias(raw);
            if (!n) continue;
            fullSet.add(n);
            const atIdx = n.indexOf('@');
            shortSet.add(atIdx >= 0 ? n.slice(0, atIdx) : n);
        }
        return { fullSet, shortSet };
    }, [connectedAliases]);

    const visibleOpsParticipants = useMemo(() => {
        const mapped =
            cancellingAliases.length === 0
                ? opsParticipants
                : opsParticipants.map((op) =>
                      op.state === 'connecting' &&
                      cancellingAliases.some((a) => isSameEndpointAlias(op.alias, a))
                          ? { ...op, state: 'disconnected' as const, failReason: 'Operator ngắt' }
                          : op
                  );
        if (optimisticCancelled.length === 0) return mapped;
        const extra = optimisticCancelled.filter(
            (c) => !mapped.some((op) => isSameEndpointAlias(op.alias, c.alias))
        );
        return extra.length > 0 ? [...mapped, ...extra] : mapped;
    }, [cancellingAliases, opsParticipants, optimisticCancelled]);

    const dialingAliasesKey = useMemo(() => {
        const isConnectedAlias = (alias: string): boolean => {
            const n = normalizeEndpointAlias(alias);
            if (!n) return false;
            if (connectedAliasIndex.fullSet.has(n)) return true;
            if (!n.includes('@') && connectedAliasIndex.shortSet.has(n)) return true;
            const atIdx = n.indexOf('@');
            return atIdx >= 0 && connectedAliasIndex.fullSet.has(n.slice(0, atIdx));
        };
        const list: string[] = [];
        const seenNorm = new Set<string>();
        for (const op of visibleOpsParticipants) {
            if (op.state === 'connecting' && op.alias && !isConnectedAlias(op.alias)) {
                const n = normalizeEndpointAlias(op.alias);
                if (n && !seenNorm.has(n)) {
                    seenNorm.add(n);
                    list.push(op.alias);
                }
            }
        }
        for (const target of optimisticDialing) {
            const alias = target.alias;
            if (!isConnectedAlias(alias)) {
                const n = normalizeEndpointAlias(alias);
                if (n && !seenNorm.has(n)) {
                    seenNorm.add(n);
                    list.push(alias);
                }
            }
        }
        return list.join('\u0001');
    }, [connectedAliasIndex, optimisticDialing, visibleOpsParticipants]);

    const dialingAliases = useMemo(
        () => (dialingAliasesKey ? dialingAliasesKey.split('\u0001') : []),
        [dialingAliasesKey]
    );

    const disconnectedAliasesKey = useMemo(() => {
        const dialingFull = new Set<string>();
        const dialingShort = new Set<string>();
        for (const raw of dialingAliases) {
            const n = normalizeEndpointAlias(raw);
            if (!n) continue;
            dialingFull.add(n);
            const atIdx = n.indexOf('@');
            dialingShort.add(atIdx >= 0 ? n.slice(0, atIdx) : n);
        }
        const matchesSet = (alias: string, full: Set<string>, short: Set<string>): boolean => {
            const n = normalizeEndpointAlias(alias);
            if (!n) return false;
            if (full.has(n)) return true;
            if (!n.includes('@') && short.has(n)) return true;
            const atIdx = n.indexOf('@');
            return atIdx >= 0 && full.has(n.slice(0, atIdx));
        };
        const seenNorm = new Set<string>();
        const list: string[] = [];
        for (const op of visibleOpsParticipants) {
            if (
                (op.state === 'disconnected' || op.state === 'failed') &&
                !matchesSet(op.alias, connectedAliasIndex.fullSet, connectedAliasIndex.shortSet) &&
                !matchesSet(op.alias, dialingFull, dialingShort)
            ) {
                const n = normalizeEndpointAlias(op.alias);
                if (n && seenNorm.has(n)) continue;
                if (n) seenNorm.add(n);
                list.push(op.alias);
            }
        }
        return list.join('\u0001');
    }, [connectedAliasIndex, dialingAliases, visibleOpsParticipants]);

    const disconnectedAliases = useMemo(
        () => (disconnectedAliasesKey ? disconnectedAliasesKey.split('\u0001') : []),
        [disconnectedAliasesKey]
    );

    const connectedAliasesRef = useRef(connectedAliases);
    const dialingAliasesRef = useRef(dialingAliases);
    useEffect(() => {
        connectedAliasesRef.current = connectedAliases;
        dialingAliasesRef.current = dialingAliases;
    }, [connectedAliases, dialingAliases]);

    const disconnectedCount = disconnectedAliases.length;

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
                    const targetId = backendConfId ?? conferenceAlias.trim();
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
                    }, 10_000);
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
        [backendConfId, backendOnline, conferenceAlias, handleDialOut, setDragNotice]
    );

    const handleCancelDialing = useCallback(
        (alias: string) => {
            const trimmed = alias.trim();
            if (!trimmed) return;
            const normKey = normalizeEndpointAlias(trimmed) || trimmed;
            const prevTimer = dialTimersRef.current.get(normKey);
            if (prevTimer !== undefined) {
                window.clearTimeout(prevTimer);
                dialTimersRef.current.delete(normKey);
            }
            cancelledDialMapRef.current.set(normKey, Date.now() + 15_000);
            setCancellingAliases((prev) =>
                prev.some((a) => isSameEndpointAlias(a, trimmed)) ? prev : [...prev, trimmed]
            );
            const optMatch = optimisticDialingRef.current.find((p) =>
                isSameEndpointAlias(p.alias, trimmed)
            );
            const hasExistingOp = opsParticipantsRef.current.some((op) =>
                isSameEndpointAlias(op.alias, trimmed)
            );
            if (!hasExistingOp) {
                const syntheticCancelled: OpsParticipant = {
                    id: `cancel:${trimmed}`,
                    conferenceId: conferenceAlias,
                    alias: trimmed,
                    displayName: optMatch?.displayName || trimmed,
                    protocol: optMatch?.protocol || 'sip',
                    role: optMatch?.role === 'chair' ? 'chair' : 'guest',
                    state: 'disconnected',
                    direction: 'out',
                    audioMuted: false,
                    videoMuted: false,
                    presenting: false,
                    isStreaming: false,
                    connectTime: 0,
                    endedAt: Date.now(),
                    failReason: 'Operator ngắt',
                    rxBitrate: 0,
                    txBitrate: 0,
                    packetLoss: 0,
                    vendor: '',
                    node: '',
                };
                setOptimisticCancelled((prev) => [
                    ...prev.filter((c) => !isSameEndpointAlias(c.alias, trimmed)),
                    syntheticCancelled,
                ]);
            }

            const prevCancelTimer = cancelTimersRef.current.get(normKey);
            if (prevCancelTimer !== undefined) window.clearTimeout(prevCancelTimer);
            const cancelTimerId = window.setTimeout(() => {
                cancelTimersRef.current.delete(normKey);
                setCancellingAliases((prev) => prev.filter((a) => !isSameEndpointAlias(a, trimmed)));
                setOptimisticCancelled((prev) =>
                    prev.filter((c) => !isSameEndpointAlias(c.alias, trimmed))
                );
            }, 8_000);
            cancelTimersRef.current.set(normKey, cancelTimerId);

            setOptimisticDialing((prev) =>
                prev.filter((p) => !isSameEndpointAlias(p.alias, trimmed))
            );
            setDragNotice(null);
            pendingSlotPinsRef.current = pendingSlotPinsRef.current.filter(
                (item) => !isSameEndpointAlias(item.alias, trimmed)
            );

            const backendIds = new Set<string>();
            const clientIds = new Set<string>();
            const liveMatch = participantsRef.current.find(
                (p) =>
                    isSameEndpointAlias(p.uri, trimmed) ||
                    isSameEndpointAlias(p.display_name, trimmed)
            );
            if (liveMatch) {
                backendIds.add(liveMatch.uuid);
                clientIds.add(liveMatch.uuid);
            }
            const opMatches = opsParticipantsRef.current.filter(
                (op) => op.state === 'connecting' && isSameEndpointAlias(op.alias, trimmed)
            );
            for (const op of opMatches) {
                if (op.id && !op.id.startsWith('opt:')) {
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
                    setCancellingAliases((prev) =>
                        prev.filter((a) => !isSameEndpointAlias(a, trimmed))
                    );
                    setDragNotice({
                        tone: 'error',
                        text: `Lỗi hủy cuộc gọi "${trimmed}": ${getErrorMessage(err)}`,
                    });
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

    const handleDialToSlot = useCallback(
        (target: DialTarget, targetSlotIndex: number) => {
            setIsDragDialOver(false);
            const existing = participantsRef.current.find(
                (p) =>
                    isSameEndpointAlias(p.uri, target.alias) ||
                    isSameEndpointAlias(p.display_name, target.alias)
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
                { alias: target.alias, slotIndex: targetSlotIndex, expiresAt: now + 30_000 },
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
        [handleInviteSubmit, handleReorderSlot, participantsRef, setDragNotice]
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
                        (isSameEndpointAlias(p.uri, item.alias) ||
                            isSameEndpointAlias(p.display_name, item.alias))
                );
                if (found) {
                    firstMatch = { uuid: found.uuid, slotIndex: item.slotIndex };
                    continue;
                }
            }
            remaining.push(item);
        }
        pendingSlotPinsRef.current = remaining;
        if (firstMatch) {
            void handleReorderSlot(firstMatch.uuid, firstMatch.slotIndex);
        }
    }, [handleReorderSlot, isConnected, isReordering, participants]);

    const handleReconnectParticipants = useCallback(
        (uuids: string[]) => {
            if (!backendOnline || uuids.length === 0) return;
            const realIds = uuids.filter((id) => !id.startsWith('cancel:'));
            const syntheticIds = uuids.filter((id) => id.startsWith('cancel:'));
            const matchedOps = opsParticipantsRef.current.filter((op) => realIds.includes(op.id));
            const matchedSynth = optimisticCancelledRef.current.filter((c) =>
                syntheticIds.includes(c.id)
            );
            const allTargets: DialTarget[] = [...matchedOps, ...matchedSynth]
                .filter((op) => Boolean(op.alias))
                .map((op) => ({
                    alias: op.alias,
                    displayName: op.displayName || op.alias,
                    protocol: op.protocol || 'sip',
                    role: op.role === 'chair' ? 'chair' : 'guest',
                }));
            const reconnectingAliases = allTargets.map((t) => t.alias);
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

            if (matchedSynth.length > 0) {
                const synthTargets: DialTarget[] = matchedSynth.map((c) => ({
                    alias: c.alias,
                    displayName: c.displayName || c.alias,
                    protocol: c.protocol || 'sip',
                    role: c.role === 'chair' ? 'chair' : 'guest',
                }));
                void handleInviteSubmit(synthTargets, false).catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi gọi lại: ${getErrorMessage(err)}` });
                });
            }

            if (realIds.length === 0) return;

            const realTargets: DialTarget[] = matchedOps
                .filter((op) => Boolean(op.alias))
                .map((op) => ({
                    alias: op.alias,
                    displayName: op.displayName || op.alias,
                    protocol: op.protocol || 'sip',
                    role: op.role === 'chair' ? 'chair' : 'guest',
                }));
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
                        setOptimisticDialing((prev) =>
                            prev.filter((p) => !isSameEndpointAlias(p.alias, alias))
                        );
                    }, 10_000);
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
                    (c) =>
                        !idSet.has(c.id) &&
                        !removedAliases.some((a) => isSameEndpointAlias(c.alias, a))
                )
            );
            const realIds = uuids.filter((id) => !id.startsWith('cancel:'));
            if (realIds.length > 0) {
                void opsApi.removeKeptParticipants(realIds).catch(() => undefined);
            }
        },
        [backendOnline]
    );

    const handleSetRoleParticipants = useCallback(
        (uuids: string[], nextRole: Role) => {
            if (!backendOnline || uuids.length === 0) return;
            setParticipantsActionBusy(true);
            void opsApi
                .setParticipantsRole(uuids, nextRole)
                .then(() => {
                    patchParticipantLocal(uuids, { role: nextRole });
                })
                .catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi đổi vai trò: ${getErrorMessage(err)}` });
                })
                .finally(() => setParticipantsActionBusy(false));
        },
        [backendOnline, patchParticipantLocal, setDragNotice]
    );

    const handleCenterDragEnter = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            const isDial =
                hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            setIsDragDialOver(true);
        },
        [canControlSlots]
    );

    const handleCenterDragOver = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            const isDial =
                hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setIsDragDialOver((prev) => (prev ? prev : true));
        },
        [canControlSlots]
    );

    const handleCenterDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
        const isDial =
            hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
        if (!isDial) return;
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
            return;
        }
        setIsDragDialOver(false);
    }, []);

    const handleCenterDrop = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            setIsDragDialOver(false);
            const fallbackPayload = getActiveDialDrag();
            const isDial =
                Boolean(fallbackPayload) ||
                Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            setActiveDialDrag(null);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            let parsed: unknown = fallbackPayload;
            const raw = e.dataTransfer.getData(DIAL_DRAG_MIME);
            if (raw) {
                try {
                    parsed = JSON.parse(raw);
                } catch {
                    // fallback to in-memory payload
                }
            }
            if (!parsed) return;
            if (
                typeof parsed === 'object' &&
                (parsed as { kind?: unknown }).kind === 'group' &&
                Array.isArray((parsed as { targets?: unknown }).targets)
            ) {
                const targets = (parsed as { targets: unknown[] }).targets.filter(
                    (t): t is DialTarget =>
                        Boolean(
                            t &&
                                typeof t === 'object' &&
                                typeof (t as { alias?: unknown }).alias === 'string' &&
                                (t as { alias: string }).alias.trim()
                        )
                );
                if (targets.length > 0) {
                    void handleInviteSubmit(targets, false).catch((err) => {
                        setDragNotice({
                            tone: 'error',
                            text: `Lỗi gọi nhóm: ${getErrorMessage(err)}`,
                        });
                    });
                }
            } else if (
                typeof parsed === 'object' &&
                typeof (parsed as { alias?: unknown }).alias === 'string' &&
                (parsed as { alias: string }).alias.trim()
            ) {
                handleDialFromDrawer(parsed as DialTarget);
            }
        },
        [canControlSlots, handleDialFromDrawer, handleInviteSubmit, setDragNotice]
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
