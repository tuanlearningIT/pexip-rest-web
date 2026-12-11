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
    isEligibleParticipant,
    parsePinningConfigToSlotMap,
    resolveLayoutGeometry,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import { buildUniqueOperatorDisplayName } from './clientIdentity';
import {
    cacheNodeLayoutAssets,
    getFreshNodeLayoutAssets,
    mergeConferenceStatus,
    parseAvailableLayoutsResult,
    parseLayoutSvgsResult,
} from './roomAssetCache';
import { deriveOverflowParticipants } from './stageOrderHelpers';
import { useConnectTiming } from './useConnectTiming';
import { useParticipantSyncBuffer } from './useParticipantSyncBuffer';
import { usePexipSseStream } from './usePexipSseStream';
import { usePexipTokenLifecycle } from './usePexipTokenLifecycle';
import { useStageOrderState } from './useStageOrderState';

const DEFAULT_GEOMETRY: LayoutGeometry = { maxSlots: 8, rects: [] };
const DEFAULT_INITIAL_LAYOUT = DEFAULT_LAYOUT;
const MAX_AUTO_RECONNECT_ATTEMPTS = 5;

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

export function usePexipRestSession(nodeAddress: string, conferenceAlias: string) {
    const [token, setTokenState] = useState('');
    const [connectedNode, setConnectedNode] = useState(nodeAddress);
    const [selfUuid, setSelfUuid] = useState('');
    const [role, setRole] = useState('');
    const [botDisplayName, setBotDisplayName] = useState('');

    const [currentView, setCurrentView] = useState<string>(DEFAULT_INITIAL_LAYOUT);
    const [layoutGeometries, setLayoutGeometries] = useState<Record<string, LayoutGeometry>>({});
    const [availableLayouts, setAvailableLayouts] = useState<string[]>([]);
    const [triggerMeta, setTriggerMeta] = useState<TriggerMeta>(INITIAL_TRIGGER_META);

    const [breakoutUuid, setBreakoutUuid] = useState('');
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

    const participantsBufferRef = useRef<Record<string, PexipParticipant>>({});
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

    const {
        participants,
        pinnedSlotMap,
        setPinnedSlotMap,
        syncState,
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
    } = useParticipantSyncBuffer({
        activeAliasRef,
        botDisplayNameRef,
        selfUuidRef,
        participantsBufferRef,
        preserveVisualOrderOnUnspotlight,
        demoteVideoOffParticipant,
        clearVideoDemotedParticipant,
        pruneDeletedParticipant,
        pruneSyncedParticipants,
    });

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
        [applyParticipantsList, disconnectParticipant, hasSseSyncedSessionRef, isSyncingRef, setPinnedSlotMap]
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
        [applyParticipantsList, setPinnedSlotMap]
    );

    const handleSseEvent = useCallback(
        (evtName: string, parsed: unknown) => {
            if (evtName === 'participant_sync_begin') {
                handleParticipantSyncBegin();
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
                handleParticipantSseUpsert(evtName, parsed as PexipParticipant);
                return;
            }

            if (evtName === 'participant_delete' && parsed && typeof parsed === 'object' && 'uuid' in parsed) {
                handleParticipantSseDelete((parsed as { uuid: string }).uuid);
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
            finalizeParticipantSync,
            handleLayoutParticipantsSseEvent,
            handleParticipantSseDelete,
            handleParticipantSseUpsert,
            handleParticipantSyncBegin,
            handleStageSseEvent,
            recordLayoutEventTiming,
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
            resetParticipantBuffer();
            resetStageOrder();
            resetTiming();
            currentViewRef.current = DEFAULT_INITIAL_LAYOUT;
            selfUuidRef.current = '';
            roleRef.current = '';
            botDisplayNameRef.current = '';

            setToken('');
            setSelfUuid('');
            setRole('');
            setBotDisplayName('');
            setCurrentView(DEFAULT_INITIAL_LAYOUT);
            setAvailableLayouts([]);
            setTriggerMeta(INITIAL_TRIGGER_META);
            setConferenceStatus(INITIAL_CONFERENCE_STATUS);
            setPresenter(null);
            setBreakoutUuid('');

            if (noticeReason) {
                setDisconnectNotice({ reason: noticeReason, at: formatTimeVi() });
            }
        },
        [
            clearAutoReconnectTimer,
            resetParticipantBuffer,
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
            hasSseSyncedSessionRef,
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
