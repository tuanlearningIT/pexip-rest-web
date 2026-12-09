import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { DEFAULT_LAYOUT } from '@contracts/constants';
import { recordStageActivity } from '@/context/speakerActivity';
import {
    refreshTokenApi,
    releaseTokenApi,
    requestTokenApi,
    sendRawPexipRequest,
} from '@/services';
import type {
    LayoutGeometry,
    PexipLayoutEvent,
    PexipParticipant,
    PexipStageItem,
    RoomSlotsSnapshot,
} from '@/types/layout';
import type {
    ActivePresenterInfo,
    ConferenceStatusState,
    ParticipantSyncState,
    SessionDisconnectNotice,
    WebRtcSignalHandler,
} from '@/types/pexip';
import { formatTimeVi, isPexipApiSuccess } from '@/utils/formatters';
import {
    calculateRoomSlots,
    ensureCustomLayoutSynced,
    extractRequestedLayouts,
    getCustomLayoutsVersion,
    getMaxSlotsForLayout,
    getSpotlightTimestamp,
    isEligibleParticipant,
    isInternalApiBot,
    isParticipantVideoOff,
    parsePinningConfigToSlotMap,
    resolveLayoutGeometry,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import {
    cacheNodeLayoutAssets,
    getFreshNodeLayoutAssets,
    mergeConferenceStatus,
    parseAvailableLayoutsResult,
    parseLayoutSvgsResult,
} from './roomAssetCache';
import {
    computeParticipantSyncDiff,
    deriveOverflowParticipants,
    prunePinnedSlotMap,
} from './stageOrderHelpers';
import { useConnectTiming } from './useConnectTiming';
import { usePexipSseStream } from './usePexipSseStream';
import { usePexipTokenLifecycle } from './usePexipTokenLifecycle';
import { useStageOrderState } from './useStageOrderState';

const DEFAULT_GEOMETRY: LayoutGeometry = { maxSlots: 8, rects: [] };
const DEFAULT_INITIAL_LAYOUT = DEFAULT_LAYOUT;
const SSE_BATCH_PARTICIPANT_THRESHOLD = 50;
const SSE_PARTICIPANT_COALESCE_MS = 100;
const SSE_SYNC_MAX_TIMEOUT_MS = 30_000;
const MAX_AUTO_RECONNECT_ATTEMPTS = 5;
const CLIENT_INSTANCE_STORAGE_KEY = 'pexip_ops_client_instance_v1';

let cachedClientInstanceId: string | null = null;

function getClientInstanceId(): string {
    if (cachedClientInstanceId) return cachedClientInstanceId;
    try {
        const existing = window.sessionStorage.getItem(CLIENT_INSTANCE_STORAGE_KEY);
        if (existing && /^[a-z0-9]{4,8}$/i.test(existing)) {
            cachedClientInstanceId = existing;
            return existing;
        }
    } catch {
        // ignore storage errors
    }
    const generated = Math.random().toString(36).slice(2, 6);
    cachedClientInstanceId = generated;
    try {
        window.sessionStorage.setItem(CLIENT_INSTANCE_STORAGE_KEY, generated);
    } catch {
        // ignore storage errors
    }
    return generated;
}

function buildUniqueOperatorDisplayName(rawName: string): string {
    const clean = rawName.trim() || 'Meeting_Operator';
    const tag = getClientInstanceId();
    if (clean.endsWith(`[${tag}]`)) return clean;
    return `${clean} [${tag}]`;
}

interface TriggerMeta {
    count: number;
    isSameLayout: boolean;
    lastTriggeredAt: string | null;
    lastTriggeredBy: string | null;
}

const INITIAL_TRIGGER_META: TriggerMeta = {
    count: 0,
    isSameLayout: false,
    lastTriggeredAt: null,
    lastTriggeredBy: null,
};

const INITIAL_CONFERENCE_STATUS: ConferenceStatusState = {
    locked: false,
    guestsMuted: false,
    guestsCanPresent: true,
};

const INITIAL_SYNC_STATE: ParticipantSyncState = {
    status: 'idle',
    syncCount: 0,
    inFlightCount: 0,
    lastSyncAt: null,
    lastSummary: null,
};

export function usePexipRestSession(nodeAddress: string, conferenceAlias: string) {
    const [token, setTokenState] = useState('');
    const [connectedNode, setConnectedNode] = useState(nodeAddress);
    const [selfUuid, setSelfUuid] = useState('');
    const [role, setRole] = useState('');
    const [botDisplayName, setBotDisplayName] = useState('');

    const [participants, setParticipants] = useState<Record<string, PexipParticipant>>({});
    const [currentView, setCurrentView] = useState<string>(DEFAULT_INITIAL_LAYOUT);
    const [layoutGeometries, setLayoutGeometries] = useState<Record<string, LayoutGeometry>>({});
    const [availableLayouts, setAvailableLayouts] = useState<string[]>([]);
    const [pinnedSlotMap, setPinnedSlotMap] = useState<Record<number, string>>({});
    const [triggerMeta, setTriggerMeta] = useState<TriggerMeta>(INITIAL_TRIGGER_META);

    const [breakoutUuid, setBreakoutUuid] = useState('');
    const [syncState, setSyncState] = useState<ParticipantSyncState>(INITIAL_SYNC_STATE);
    const [conferenceStatus, setConferenceStatus] =
        useState<ConferenceStatusState>(INITIAL_CONFERENCE_STATUS);
    const [presenter, setPresenter] = useState<ActivePresenterInfo | null>(null);
    const [disconnectNotice, setDisconnectNotice] = useState<SessionDisconnectNotice | null>(null);
    const [reconnectingAttempt, setReconnectingAttempt] = useState(0);

    const tokenRef = useRef('');
    const lastCredentialsRef = useRef<{ displayName: string; pin: string } | null>(null);
    const manualDisconnectRef = useRef(false);
    const autoReconnectTimerRef = useRef<number | null>(null);
    const autoReconnectAttemptRef = useRef(0);
    const isRecoveringRef = useRef(false);
    const recoverSessionRef = useRef<(reason: string, immediate?: boolean) => void>(() => undefined);
    const scheduleFullReconnectRef = useRef<(reason: string, immediate?: boolean) => void>(
        () => undefined
    );
    const requestTokenRef = useRef<
        (
            displayName: string,
            pin: string,
            isAutoReconnect?: boolean,
            nodeAddressOverride?: string
        ) => Promise<Record<string, unknown>>
    >(async () => ({ status: 'failed' }));
    const activeNodeRef = useRef(nodeAddress);
    const activeAliasRef = useRef(conferenceAlias);
    const botDisplayNameRef = useRef('');
    const selfUuidRef = useRef('');
    const roleRef = useRef('');
    const currentViewRef = useRef(DEFAULT_INITIAL_LAYOUT);
    const layoutGeometriesRef = useRef<Record<string, LayoutGeometry>>({});

    const isSyncingRef = useRef(false);
    const hasSseSyncedSessionRef = useRef(false);
    const syncFallbackTimerRef = useRef<number | null>(null);
    const syncMaxTimerRef = useRef<number | null>(null);
    const syncCountThrottleTimerRef = useRef<number | null>(null);
    const participantsFlushTimerRef = useRef<number | null>(null);
    const pendingDeletedUuidsRef = useRef<Set<string>>(new Set());
    const participantsBufferRef = useRef<Record<string, PexipParticipant>>({});
    const prevSyncSnapshotRef = useRef<Record<string, PexipParticipant>>({});
    const webRtcSignalHandlerRef = useRef<WebRtcSignalHandler | null>(null);
    const resetSessionStateRef = useRef<(noticeReason?: string) => void>(() => undefined);

    const {
        connectTiming,
        startTiming,
        recordTokenMs,
        recordInitialDataMs,
        recordSseOpenMs,
        recordLayoutEventTiming,
        markMcuSyncFinished,
        resetTiming,
    } = useConnectTiming(activeAliasRef);
    const {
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
        restoreForRoom,
        persistVisualOrder,
        clearVisualOrderRef,
        setMcuProbeActive,
        clearLayoutParticipants,
        subscribeLayoutParticipants,
        getLatestLayoutParticipants,
        resetStageOrder,
    } = useStageOrderState({
        activeNodeRef,
        activeAliasRef,
        currentViewRef,
        layoutGeometriesRef,
        participantsBufferRef,
    });

    const mountedRef = useRef(true);
    const sessionGenRef = useRef(0);

    useEffect(() => {
        if (!tokenRef.current) {
            activeAliasRef.current = conferenceAlias;
        }
    }, [conferenceAlias]);

    useEffect(() => {
        layoutGeometriesRef.current = layoutGeometries;
    }, [layoutGeometries]);

    const setToken = useCallback((nextToken: string) => {
        tokenRef.current = nextToken;
        setTokenState(nextToken);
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
    }, [pruneDeletedParticipant]);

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

    const applyLayoutUpdate = useCallback(
        (newLayout: string, source = 'external', allowSingleLayout = false) => {
            if (!newLayout) return;
            if (newLayout === '1:0' && source !== 'local_api' && !allowSingleLayout) return;

            const isSameLayout = currentViewRef.current === newLayout;
            if (source !== 'local_api' && isSameLayout) return;

            currentViewRef.current = newLayout;
            setCurrentView(newLayout);
            setTriggerMeta((prev) => ({
                count: prev.count + 1,
                isSameLayout,
                lastTriggeredAt: new Date().toISOString(),
                lastTriggeredBy: source,
            }));
        },
        []
    );

    const disconnectParticipant = useCallback((node: string, activeToken: string, uuid: string) => {
        void sendRawPexipRequest({
            nodeAddress: node,
            conferenceAlias: activeAliasRef.current,
            token: activeToken,
            method: 'POST',
            path: `participants/${encodeURIComponent(uuid)}/disconnect`,
            body: '{}',
        }).catch(() => undefined);
    }, []);

    const applyParticipantsList = useCallback(
        (
            list: PexipParticipant[],
            myUuid: string,
            myName: string,
            purgeOwnOrphanCtx?: { node: string; token: string; role: string }
        ): PexipParticipant[] => {
            const nextMap: Record<string, PexipParticipant> = {};
            for (const p of list) {
                // Chỉ dọn phiên mồ côi của CHÍNH tab này sau F5 (trùng đúng mã [xxxx] theo sessionStorage),
                // tuyệt đối không đụng tới máy/tab khác (khác mã [xxxx]).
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
        [disconnectParticipant]
    );

    const fetchInitialRoomData = useCallback(
        async (node: string, activeToken: string, myUuid: string, myName: string, myRole: string) => {
            void syncCustomLayoutsFromBackend();
            const cachedAssets = getFreshNodeLayoutAssets(node);
            const hasFreshAssets = Boolean(cachedAssets);

            if (cachedAssets) {
                setLayoutGeometries(cachedAssets.geometries);
                setAvailableLayouts(cachedAssets.availableLayouts);
            }

            const activeAlias = activeAliasRef.current;
            const [svgsRes, participantsRes, layoutsRes, pinningRes, statusRes] = await Promise.all([
                hasFreshAssets
                    ? Promise.resolve(null)
                    : sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'layout_svgs' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'participants' }).catch(() => null),
                hasFreshAssets
                    ? Promise.resolve(null)
                    : sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'available_layouts' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'get_pinning_config' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'conference_status' }).catch(() => null),
            ]);

            if (!mountedRef.current || tokenRef.current !== activeToken) return;

            if (isPexipApiSuccess(statusRes) && statusRes.data.result && typeof statusRes.data.result === 'object') {
                const st = statusRes.data.result as {
                    locked?: unknown;
                    guests_muted?: unknown;
                    guests_can_present?: unknown;
                };
                setConferenceStatus((prev) => mergeConferenceStatus(prev, st, false));
            }

            let parsedGeometries: Record<string, LayoutGeometry> | null = cachedAssets?.geometries ?? null;
            if (isPexipApiSuccess(svgsRes) && svgsRes.data.result && typeof svgsRes.data.result === 'object') {
                parsedGeometries = parseLayoutSvgsResult(svgsRes.data.result as Record<string, string>);
                setLayoutGeometries(parsedGeometries);
            }

            let parsedLayouts: string[] | null = cachedAssets?.availableLayouts ?? null;
            if (isPexipApiSuccess(layoutsRes) && Array.isArray(layoutsRes.data.result)) {
                parsedLayouts = parseAvailableLayoutsResult(layoutsRes.data.result);
                setAvailableLayouts(parsedLayouts);
            }

            if (!hasFreshAssets && parsedGeometries && parsedLayouts) {
                cacheNodeLayoutAssets(node, parsedGeometries, parsedLayouts);
            }

            let loadedParticipants: PexipParticipant[] = Object.values(participantsBufferRef.current);
            if (isPexipApiSuccess(participantsRes) && Array.isArray(participantsRes.data.result)) {
                const rawList = participantsRes.data.result as PexipParticipant[];
                if (!isSyncingRef.current && !hasSseSyncedSessionRef.current) {
                    loadedParticipants = applyParticipantsList(rawList, myUuid, myName, {
                        node,
                        token: activeToken,
                        role: myRole,
                    });
                } else if (myRole === 'HOST' && myName) {
                    for (const p of rawList) {
                        if (p.uuid !== myUuid && p.display_name === myName) {
                            disconnectParticipant(node, activeToken, p.uuid);
                        }
                    }
                }
            }

            if (isPexipApiSuccess(pinningRes)) {
                setPinnedSlotMap(parsePinningConfigToSlotMap(pinningRes.data.result, loadedParticipants));
            }
        },
        [applyParticipantsList, disconnectParticipant]
    );

    const refreshParticipants = useCallback(
        async (includePinning = false) => {
            const activeToken = tokenRef.current;
            if (!activeToken) return;
            const activeAlias = activeAliasRef.current;
            const [participantsRes, pinningRes] = await Promise.all([
                sendRawPexipRequest({
                    nodeAddress: activeNodeRef.current,
                    conferenceAlias: activeAlias,
                    token: activeToken,
                    method: 'GET',
                    path: 'participants',
                }).catch(() => null),
                includePinning
                    ? sendRawPexipRequest({
                          nodeAddress: activeNodeRef.current,
                          conferenceAlias: activeAlias,
                          token: activeToken,
                          method: 'GET',
                          path: 'get_pinning_config',
                      }).catch(() => null)
                    : Promise.resolve(null),
            ]);

            if (!mountedRef.current || tokenRef.current !== activeToken) return;

            let loadedParticipants: PexipParticipant[] = Object.values(participantsBufferRef.current);
            if (isPexipApiSuccess(participantsRes) && Array.isArray(participantsRes.data.result)) {
                loadedParticipants = applyParticipantsList(
                    participantsRes.data.result as PexipParticipant[],
                    selfUuidRef.current,
                    botDisplayNameRef.current
                );
            }

            if (isPexipApiSuccess(pinningRes)) {
                setPinnedSlotMap(parsePinningConfigToSlotMap(pinningRes.data.result, loadedParticipants));
            }
        },
        [applyParticipantsList]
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
        [clearVideoDemotedParticipant, demoteVideoOffParticipant, preserveVisualOrderOnUnspotlight]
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
    }, [clearSyncTimers, pruneSyncedParticipants]);

    const handleSseEvent = useCallback(
        (evtName: string, parsed: unknown) => {
            if (evtName === 'participant_sync_begin') {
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
                return;
            }

            if (evtName === 'participant_sync_end') {
                finalizeParticipantSync();
                return;
            }

            if (
                (evtName === 'participant_create' || evtName === 'participant_update') &&
                parsed &&
                typeof parsed === 'object' &&
                'uuid' in parsed
            ) {
                const p = parsed as PexipParticipant;
                const myName = botDisplayNameRef.current;
                const myUuid = selfUuidRef.current;
                if (isInternalApiBot(p, myUuid, myName)) return;

                if (isSyncingRef.current) {
                    participantsBufferRef.current[p.uuid] = p;
                    // Sliding 3s inactivity timer cho phòng 1.000+ điểm cầu qua WAN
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
                return;
            }

            if (evtName === 'participant_delete' && parsed && typeof parsed === 'object' && 'uuid' in parsed) {
                const { uuid } = parsed as { uuid: string };
                delete participantsBufferRef.current[uuid];
                if (!isSyncingRef.current) {
                    pendingDeletedUuidsRef.current.add(uuid);
                    const isSmallRoom =
                        Object.keys(participantsBufferRef.current).length <= SSE_BATCH_PARTICIPANT_THRESHOLD;
                    scheduleParticipantsFlush(isSmallRoom);
                }
                return;
            }

            if (evtName === 'stage' && Array.isArray(parsed)) {
                const stageItems = parsed as PexipStageItem[];
                recordStageActivity(activeAliasRef.current, stageItems);
                handleStageSseEvent(stageItems);
                return;
            }

            if (evtName === 'layout' && parsed && typeof parsed === 'object') {
                const data = parsed as PexipLayoutEvent;
                const clean = Array.isArray(data.participants)
                    ? data.participants.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
                    : null;
                recordLayoutEventTiming(Boolean(clean && clean.length > 0));
                if (clean) {
                    handleLayoutParticipantsSseEvent(clean);
                }
                const { chairLayout } = extractRequestedLayouts(data.requested_layout);
                const resolvedLayout = (data.view && data.view !== '1:0' ? data.view : '') || chairLayout;
                if (resolvedLayout) {
                    applyLayoutUpdate(resolvedLayout, 'sse:layout', Boolean(chairLayout));
                }
                return;
            }

            if (evtName === 'conference_update' && parsed && typeof parsed === 'object') {
                const props = parsed as {
                    layout?: string;
                    view?: string;
                    locked?: boolean;
                    guests_muted?: boolean;
                    guests_can_present?: boolean;
                    transforms?: { layout?: string; guest_layout?: string };
                };
                setConferenceStatus((prev) => mergeConferenceStatus(prev, props, true));
                const explicitTransformLayout = props.transforms?.layout;
                const newLayout = explicitTransformLayout || props.layout || props.view;
                if (newLayout && (newLayout !== '1:0' || Boolean(explicitTransformLayout))) {
                    applyLayoutUpdate(
                        newLayout,
                        'sse:conference_update',
                        Boolean(explicitTransformLayout)
                    );
                }
                return;
            }

            if (evtName === 'presentation_start' && parsed && typeof parsed === 'object') {
                const info = parsed as { presenter_name?: string; presenter_uri?: string };
                setPresenter({ name: info.presenter_name || 'Đang chia sẻ', uri: info.presenter_uri || '' });
                return;
            }

            if (evtName === 'presentation_stop') {
                setPresenter(null);
                return;
            }

            if (evtName === 'new_candidate' || evtName === 'call_disconnected') {
                webRtcSignalHandlerRef.current?.(evtName, parsed);
                return;
            }

            if (evtName === 'disconnect') {
                const reasonText =
                    parsed &&
                    typeof parsed === 'object' &&
                    'reason' in parsed &&
                    typeof (parsed as { reason?: unknown }).reason === 'string'
                        ? String((parsed as { reason: string }).reason)
                        : 'Phiên bị ngắt từ máy chủ Pexip';
                manualDisconnectRef.current = true;
                resetSessionStateRef.current(`Pexip đã ngắt phiên: ${reasonText}`);
                return;
            }

            if (
                evtName === 'breakout_begin' &&
                parsed &&
                typeof parsed === 'object' &&
                'breakout_uuid' in parsed
            ) {
                setBreakoutUuid(String((parsed as { breakout_uuid: string }).breakout_uuid));
            }
        },
        [
            applyLayoutUpdate,
            clearVideoDemotedParticipant,
            demoteVideoOffParticipant,
            finalizeParticipantSync,
            handleLayoutParticipantsSseEvent,
            handleStageSseEvent,
            preserveVisualOrderOnUnspotlight,
            recordLayoutEventTiming,
            scheduleParticipantsFlush,
        ]
    );

    const sse = usePexipSseStream({
        conferenceAlias,
        activeAliasRef,
        tokenRef,
        activeNodeRef,
        onEvent: handleSseEvent,
        onOpen: recordSseOpenMs,
        onSessionRecoveryNeeded: (reason) => recoverSessionRef.current(reason),
        onErrorCleanupSync: clearSyncTimers,
    });

    const tokenLifecycle = usePexipTokenLifecycle({
        tokenRef,
        activeNodeRef,
        activeAliasRef,
        onTokenUpdated: setToken,
        onAutoDisconnect: (reason) => recoverSessionRef.current(reason),
        onNetworkOnline: () => {
            if (!manualDisconnectRef.current && lastCredentialsRef.current && !tokenRef.current) {
                recoverSessionRef.current('Mạng vừa kết nối lại', true);
            }
        },
        onUnloadCleanup: sse.forceCloseForUnload,
    });

    const clearAutoReconnectTimer = useCallback(() => {
        if (autoReconnectTimerRef.current) {
            window.clearTimeout(autoReconnectTimerRef.current);
            autoReconnectTimerRef.current = null;
        }
        autoReconnectAttemptRef.current = 0;
        isRecoveringRef.current = false;
        setReconnectingAttempt(0);
    }, []);

    const { openSSE, resetSseState } = sse;

    const resetSessionState = useCallback(
        (noticeReason?: string) => {
            clearAutoReconnectTimer();
            resetSseState();
            tokenLifecycle.resetLifecycle();
            clearSyncTimers();
            resetStageOrder();
            resetTiming();
            participantsBufferRef.current = {};
            prevSyncSnapshotRef.current = {};
            hasSseSyncedSessionRef.current = false;
            currentViewRef.current = DEFAULT_INITIAL_LAYOUT;
            selfUuidRef.current = '';
            roleRef.current = '';
            botDisplayNameRef.current = '';

            setToken('');
            setSelfUuid('');
            setRole('');
            setBotDisplayName('');
            setParticipants({});
            setCurrentView(DEFAULT_INITIAL_LAYOUT);
            setAvailableLayouts([]);
            setPinnedSlotMap({});
            setTriggerMeta(INITIAL_TRIGGER_META);
            setSyncState(INITIAL_SYNC_STATE);
            setConferenceStatus(INITIAL_CONFERENCE_STATUS);
            setPresenter(null);
            setBreakoutUuid('');

            if (noticeReason) {
                setDisconnectNotice({ reason: noticeReason, at: formatTimeVi() });
            }
        },
        [
            clearAutoReconnectTimer,
            clearSyncTimers,
            resetStageOrder,
            resetTiming,
            setToken,
            resetSseState,
            tokenLifecycle,
        ]
    );

    useEffect(() => {
        resetSessionStateRef.current = resetSessionState;
    }, [resetSessionState]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            sessionGenRef.current += 1;
            clearSyncTimers();
            clearAutoReconnectTimer();
        };
    }, [clearAutoReconnectTimer, clearSyncTimers]);

    const requestToken = useCallback(
        async (
            displayName: string,
            pin: string,
            isAutoReconnect = false,
            nodeAddressOverride?: string
        ) => {
            const gen = ++sessionGenRef.current;
            const targetAlias = conferenceAlias;
            const targetNode = (nodeAddressOverride ?? nodeAddress).trim();
            manualDisconnectRef.current = false;
            lastCredentialsRef.current = { displayName, pin };
            if (!isAutoReconnect) {
                clearAutoReconnectTimer();
                setDisconnectNotice(null);
            }

            const prevToken = tokenRef.current;
            if (prevToken) {
                const prevNode = activeNodeRef.current;
                const prevAlias = activeAliasRef.current;
                resetSseState();
                tokenLifecycle.resetLifecycle();
                clearSyncTimers();
                setToken('');
                void releaseTokenApi(prevNode, prevAlias, prevToken).catch(() => undefined);
            }

            if (!mountedRef.current || sessionGenRef.current !== gen || manualDisconnectRef.current) {
                return { status: 'cancelled' };
            }

            const t0 = startTiming();
            const effectiveDisplayName = buildUniqueOperatorDisplayName(displayName);
            const res = await requestTokenApi(targetNode, targetAlias, effectiveDisplayName, pin);
            if (res.ok && res.json.status === 'success' && res.json.result) {
                const result = res.json.result as {
                    token: string;
                    participant_uuid: string;
                    role: string;
                    expires?: string;
                };
                if (!mountedRef.current || sessionGenRef.current !== gen || manualDisconnectRef.current) {
                    if (result.token) {
                        void releaseTokenApi(res.node, targetAlias, result.token, !mountedRef.current);
                    }
                    return res.json;
                }

                clearAutoReconnectTimer();
                setDisconnectNotice(null);
                recordTokenMs(t0);

                const cleanName = effectiveDisplayName;
                activeNodeRef.current = res.node;
                activeAliasRef.current = targetAlias;
                botDisplayNameRef.current = cleanName;
                selfUuidRef.current = result.participant_uuid;
                roleRef.current = result.role;

                restoreForRoom(res.node, targetAlias);
                hasSseSyncedSessionRef.current = false;
                setPresenter(null);

                setConnectedNode(res.node);
                setToken(result.token);
                setSelfUuid(result.participant_uuid);
                setRole(result.role);
                setBotDisplayName(cleanName);

                const expiresSec = parseInt(result.expires || '120', 10) || 120;
                tokenLifecycle.startRefreshLoop(expiresSec);

                openSSE(res.node, result.token, targetAlias);
                await fetchInitialRoomData(res.node, result.token, result.participant_uuid, cleanName, result.role);
                if (mountedRef.current && sessionGenRef.current === gen) {
                    recordInitialDataMs(t0);
                }
            }
            return res.json;
        },
        [
            clearAutoReconnectTimer,
            clearSyncTimers,
            conferenceAlias,
            fetchInitialRoomData,
            nodeAddress,
            recordInitialDataMs,
            recordTokenMs,
            restoreForRoom,
            setToken,
            openSSE,
            resetSseState,
            startTiming,
            tokenLifecycle,
        ]
    );

    useEffect(() => {
        requestTokenRef.current = requestToken;
    }, [requestToken]);

    const scheduleFullReconnect = useCallback(
        (reason: string, immediate = false) => {
            if (!mountedRef.current || manualDisconnectRef.current) return;
            const creds = lastCredentialsRef.current;
            if (!creds) {
                resetSessionState(reason);
                return;
            }
            if (autoReconnectTimerRef.current) {
                if (!immediate) return;
                window.clearTimeout(autoReconnectTimerRef.current);
                autoReconnectTimerRef.current = null;
            }

            const attempt = autoReconnectAttemptRef.current + 1;
            if (attempt > MAX_AUTO_RECONNECT_ATTEMPTS) {
                resetSessionState(
                    `${reason} (đã thử kết nối lại ${MAX_AUTO_RECONNECT_ATTEMPTS} lần không thành công)`
                );
                return;
            }
            autoReconnectAttemptRef.current = attempt;
            setReconnectingAttempt(attempt);

            resetSseState();
            tokenLifecycle.resetLifecycle();
            clearSyncTimers();
            setToken('');

            const delayMs = immediate
                ? 200
                : Math.min(15_000, 1500 * Math.pow(2, Math.min(attempt - 1, 3)));

            setDisconnectNotice({
                reason: `${reason} — Đang tự động kết nối lại phiên (lần #${attempt}, sau ${Math.round(
                    delayMs / 1000
                )}s)...`,
                at: formatTimeVi(),
            });

            autoReconnectTimerRef.current = window.setTimeout(async () => {
                autoReconnectTimerRef.current = null;
                if (!mountedRef.current || manualDisconnectRef.current) return;
                const reconnectGen = sessionGenRef.current;
                try {
                    const json = await requestTokenRef.current(creds.displayName, creds.pin, true);
                    if (!mountedRef.current || manualDisconnectRef.current) return;
                    if (json && (json.status === 'success' || json.status === 'cancelled')) return;
                    if (sessionGenRef.current !== reconnectGen + 1 && sessionGenRef.current !== reconnectGen) {
                        return;
                    }
                    const errHint =
                        typeof json?.result === 'string' ? json.result : 'Không thể lấy token mới';
                    scheduleFullReconnectRef.current(errHint);
                } catch {
                    if (!mountedRef.current || manualDisconnectRef.current) return;
                    if (sessionGenRef.current !== reconnectGen + 1 && sessionGenRef.current !== reconnectGen) {
                        return;
                    }
                    scheduleFullReconnectRef.current('Mất kết nối tới Conferencing Node');
                }
            }, delayMs);
        },
        [clearSyncTimers, resetSessionState, setToken, resetSseState, tokenLifecycle]
    );

    useEffect(() => {
        scheduleFullReconnectRef.current = scheduleFullReconnect;
    }, [scheduleFullReconnect]);

    const recoverSession = useCallback(
        async (reason: string, immediate = false) => {
            if (!mountedRef.current || manualDisconnectRef.current || isRecoveringRef.current) return;
            isRecoveringRef.current = true;
            const recoverGen = sessionGenRef.current;
            try {
                const currentToken = tokenRef.current;
                if (currentToken && !immediate) {
                    try {
                        const refRes = await refreshTokenApi(
                            activeNodeRef.current,
                            activeAliasRef.current,
                            currentToken
                        );
                        if (
                            !mountedRef.current ||
                            manualDisconnectRef.current ||
                            sessionGenRef.current !== recoverGen ||
                            tokenRef.current !== currentToken
                        ) {
                            return;
                        }
                        if (refRes.ok && refRes.token) {
                            setToken(refRes.token);
                            setReconnectingAttempt(0);
                            setDisconnectNotice(null);
                            openSSE(activeNodeRef.current, refRes.token, activeAliasRef.current);
                            void refreshParticipants(true);
                            return;
                        }
                    } catch {
                        // Tiếp tục chuyển sang cấp lại token mới (full reconnect)
                    }
                }
                if (
                    !mountedRef.current ||
                    manualDisconnectRef.current ||
                    sessionGenRef.current !== recoverGen
                ) {
                    return;
                }
                scheduleFullReconnect(reason, immediate);
            } finally {
                isRecoveringRef.current = false;
            }
        },
        [openSSE, refreshParticipants, scheduleFullReconnect, setToken]
    );

    useEffect(() => {
        recoverSessionRef.current = (reason: string, immediate?: boolean) => {
            void recoverSession(reason, immediate);
        };
    }, [recoverSession]);

    const suppressAutoReconnect = useCallback(() => {
        manualDisconnectRef.current = true;
        clearAutoReconnectTimer();
    }, [clearAutoReconnectTimer]);

    const releaseToken = useCallback(async () => {
        sessionGenRef.current += 1;
        manualDisconnectRef.current = true;
        const activeToken = tokenRef.current;
        const activeNode = activeNodeRef.current;
        const activeAlias = activeAliasRef.current;
        setDisconnectNotice(null);
        resetSessionState();
        if (activeToken) {
            await releaseTokenApi(activeNode, activeAlias, activeToken);
        }
    }, [resetSessionState]);

    const clearDisconnectNotice = useCallback(() => setDisconnectNotice(null), []);
    const registerWebRtcSignalHandler = useCallback((handler: WebRtcSignalHandler | null) => {
        webRtcSignalHandlerRef.current = handler;
    }, []);

    const participantList = useMemo(() => Object.values(participants), [participants]);

    const effectiveSlotDemand = useMemo(() => {
        let eligibleCount = 0;
        for (const p of participantList) {
            if (isEligibleParticipant(p, selfUuid, botDisplayName)) {
                eligibleCount += 1;
            }
        }
        if (eligibleCount === 0) return 0;

        let maxPinnedSlot = -1;
        for (const idxStr of Object.keys(pinnedSlotMap)) {
            const idx = Number(idxStr);
            if (Number.isInteger(idx) && idx > maxPinnedSlot) {
                maxPinnedSlot = idx;
            }
        }
        return Math.max(eligibleCount, maxPinnedSlot + 1);
    }, [participantList, selfUuid, botDisplayName, pinnedSlotMap]);

    const customLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );

    useEffect(() => {
        if (token && currentView) {
            ensureCustomLayoutSynced(currentView);
        }
    }, [token, currentView]);

    const activeGeometry = useMemo<LayoutGeometry>(() => {
        void customLayoutsVersion;
        const matched = resolveLayoutGeometry(currentView, layoutGeometries, effectiveSlotDemand);
        if (matched && matched.maxSlots > 0) return matched;
        const knownMax = getMaxSlotsForLayout(currentView);
        if (knownMax) return { maxSlots: knownMax, rects: [] };
        return DEFAULT_GEOMETRY;
    }, [layoutGeometries, currentView, effectiveSlotDemand, customLayoutsVersion]);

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

    return {
        token,
        setToken,
        connectedNode,
        selfUuid,
        role,
        sseConnected: sse.sseConnected,
        sseRetryCount: sse.sseRetryCount,
        reconnectingAttempt,
        participants: participantList,
        breakoutUuid,
        setBreakoutUuid,
        subscribeSseEvents: sse.subscribeSseEvents,
        getSseEventsSnapshot: sse.getSseEventsSnapshot,
        clearSseEvents: sse.clearSseEvents,
        requestToken,
        toggleSSE: sse.toggleSSE,
        resyncSSE: sse.resyncSSE,
        suppressAutoReconnect,
        releaseToken,
        syncState,
        conferenceStatus,
        presenter,
        disconnectNotice,
        clearDisconnectNotice,
        connectTiming,
        markMcuSyncFinished,
        setMcuProbeActive,
        clearLayoutParticipants,
        subscribeLayoutParticipants,
        getLatestLayoutParticipants,
        registerWebRtcSignalHandler,
        snapshot,
        currentView,
        layoutGeometries,
        activeGeometry,
        availableLayouts,
        pinnedSlotMap,
        setPinnedSlotMap,
        overflowParticipants,
        applyLayoutUpdate,
        patchParticipantLocal,
        refreshParticipants,
    };
}
