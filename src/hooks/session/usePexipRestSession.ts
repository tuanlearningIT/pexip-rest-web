import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_LAYOUT } from '@contracts/constants';
import { releaseTokenApi, requestTokenApi } from '@/services';
import type { LayoutGeometry, PexipParticipant } from '@/types/layout';
import type {
    ActivePresenterInfo,
    ConferenceStatusState,
    SessionDisconnectNotice,
    WebRtcSignalHandler,
} from '@/types/pexip';
import { formatTimeVi, safeTrim } from '@/utils/formatters';
import { buildUniqueOperatorDisplayName } from './clientIdentity';
import { useConnectTiming } from './useConnectTiming';
import { useParticipantSyncBuffer } from './useParticipantSyncBuffer';
import { usePexipSseStream } from './usePexipSseStream';
import { usePexipTokenLifecycle } from './usePexipTokenLifecycle';
import { useSessionAutoReconnect } from './useSessionAutoReconnect';
import { useSessionRoomSync } from './useSessionRoomSync';
import { useSessionSnapshot, type TriggerMeta } from './useSessionSnapshot';
import { useSessionSseRouter } from './useSessionSseRouter';
import { useStageOrderState } from './useStageOrderState';

const DEFAULT_INITIAL_LAYOUT = DEFAULT_LAYOUT;

const INITIAL_TRIGGER_META: TriggerMeta = {
    count: 0,
    isSameLayout: false,
    lastTriggeredAt: null,
    lastTriggeredBy: null,
    hasExplicitLocalLayout: false,
};

const INITIAL_CONFERENCE_STATUS: ConferenceStatusState = {
    locked: false,
    guestsMuted: false,
    guestsCanPresent: true,
};

export function usePexipRestSession(
    nodeAddress: string,
    conferenceAlias: string,
    isActive = true
) {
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

    const tokenRef = useRef('');
    const lastCredentialsRef = useRef<{ displayName: string; pin: string } | null>(null);
    const manualDisconnectRef = useRef(false);
    const recoverSessionRef = useRef<(reason: string, immediate?: boolean) => void>(() => undefined);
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
    const mountedRef = useRef(true);
    const isActiveRef = useRef(isActive);
    const sessionGenRef = useRef(0);

    const timing = useConnectTiming(activeAliasRef);
    const stageOrder = useStageOrderState({
        activeNodeRef,
        activeAliasRef,
        currentViewRef,
        layoutGeometriesRef,
        participantsBufferRef,
    });

    useEffect(() => {
        isActiveRef.current = isActive;
    }, [isActive]);

    useEffect(() => {
        if (!tokenRef.current) activeAliasRef.current = conferenceAlias;
    }, [conferenceAlias]);

    useEffect(() => {
        layoutGeometriesRef.current = layoutGeometries;
    }, [layoutGeometries]);

    const setToken = useCallback((nextToken: string) => {
        tokenRef.current = nextToken;
        setTokenState(nextToken);
    }, []);

    const syncBuffer = useParticipantSyncBuffer({
        activeAliasRef,
        botDisplayNameRef,
        selfUuidRef,
        participantsBufferRef,
        preserveVisualOrderOnUnspotlight: stageOrder.preserveVisualOrderOnUnspotlight,
        demoteVideoOffParticipant: stageOrder.demoteVideoOffParticipant,
        clearVideoDemotedParticipant: stageOrder.clearVideoDemotedParticipant,
        pruneDeletedParticipant: stageOrder.pruneDeletedParticipant,
        pruneSyncedParticipants: stageOrder.pruneSyncedParticipants,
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
                hasExplicitLocalLayout: prev.hasExplicitLocalLayout || source === 'local_api',
            }));
        },
        []
    );

    const { fetchInitialRoomData, refreshParticipants } = useSessionRoomSync({
        mountedRef,
        tokenRef,
        activeNodeRef,
        activeAliasRef,
        selfUuidRef,
        botDisplayNameRef,
        participantsBufferRef,
        isSyncingRef: syncBuffer.isSyncingRef,
        hasSseSyncedSessionRef: syncBuffer.hasSseSyncedSessionRef,
        setLayoutGeometries,
        setAvailableLayouts,
        setConferenceStatus,
        setPinnedSlotMap: syncBuffer.setPinnedSlotMap,
        applyParticipantsList: syncBuffer.applyParticipantsList,
        disconnectParticipant: syncBuffer.disconnectParticipant,
    });

    const handleSseEvent = useSessionSseRouter({
        activeAliasRef,
        manualDisconnectRef,
        webRtcSignalHandlerRef,
        resetSessionStateRef,
        handleParticipantSyncBegin: syncBuffer.handleParticipantSyncBegin,
        finalizeParticipantSync: syncBuffer.finalizeParticipantSync,
        handleParticipantSseUpsert: syncBuffer.handleParticipantSseUpsert,
        handleParticipantSseDelete: syncBuffer.handleParticipantSseDelete,
        handleStageSseEvent: stageOrder.handleStageSseEvent,
        handleLayoutParticipantsSseEvent: stageOrder.handleLayoutParticipantsSseEvent,
        recordLayoutEventTiming: timing.recordLayoutEventTiming,
        applyLayoutUpdate,
        setConferenceStatus,
        setPresenter,
        setBreakoutUuid,
    });

    const refreshParticipantsRef = useRef(refreshParticipants);
    useEffect(() => {
        refreshParticipantsRef.current = refreshParticipants;
    }, [refreshParticipants]);

    const sse = usePexipSseStream({
        conferenceAlias,
        isActive,
        activeAliasRef,
        tokenRef,
        activeNodeRef,
        onEvent: handleSseEvent,
        onOpen: timing.recordSseOpenMs,
        onResumeFromBackground: () => {
            void refreshParticipantsRef.current(true);
        },
        onSessionRecoveryNeeded: (reason) => recoverSessionRef.current(reason),
        onErrorCleanupSync: syncBuffer.clearSyncTimers,
    });

    const tokenLifecycle = usePexipTokenLifecycle({
        tokenRef,
        activeNodeRef,
        activeAliasRef,
        onTokenUpdated: setToken,
        onAutoDisconnect: (reason, immediate) => recoverSessionRef.current(reason, immediate),
        onNetworkOnline: () => {
            if (!manualDisconnectRef.current && lastCredentialsRef.current && !tokenRef.current) {
                recoverSessionRef.current('Mạng vừa kết nối lại', true);
            }
        },
        onUnloadCleanup: sse.forceCloseForUnload,
    });

    const { reconnectingAttempt, clearAutoReconnectTimer, suppressAutoReconnect } =
        useSessionAutoReconnect({
            mountedRef,
            isActiveRef,
            sessionGenRef,
            manualDisconnectRef,
            lastCredentialsRef,
            tokenRef,
            activeNodeRef,
            activeAliasRef,
            requestTokenRef,
            resetSessionStateRef,
            recoverSessionRef,
            setToken,
            setDisconnectNotice,
            openSSE: sse.openSSE,
            markSsePausedForBackground: sse.markPausedForBackground,
            resetSseState: sse.resetSseState,
            startRefreshLoop: tokenLifecycle.startRefreshLoop,
            resetLifecycle: tokenLifecycle.resetLifecycle,
            clearSyncTimers: syncBuffer.clearSyncTimers,
            refreshParticipants,
        });

    const {
        hasSseSyncedSessionRef,
        clearSyncTimers,
        resetParticipantBuffer,
    } = syncBuffer;
    const { openSSE, resetSseState } = sse;
    const { restoreForRoom, resetStageOrder } = stageOrder;
    const { startTiming, recordTokenMs, recordInitialDataMs, resetTiming } = timing;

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
            resetSseState,
            resetStageOrder,
            resetTiming,
            setToken,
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
            const targetNode = safeTrim(nodeAddressOverride ?? nodeAddress);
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

                activeNodeRef.current = res.node;
                activeAliasRef.current = targetAlias;
                botDisplayNameRef.current = effectiveDisplayName;
                selfUuidRef.current = result.participant_uuid;
                roleRef.current = result.role;

                restoreForRoom(res.node, targetAlias);
                hasSseSyncedSessionRef.current = false;
                setPresenter(null);
                setConnectedNode(res.node);
                setToken(result.token);
                setSelfUuid(result.participant_uuid);
                setRole(result.role);
                setBotDisplayName(effectiveDisplayName);

                const expiresSec = parseInt(result.expires || '120', 10) || 120;
                tokenLifecycle.startRefreshLoop(expiresSec);
                if (isActiveRef.current) {
                    openSSE(res.node, result.token, targetAlias);
                } else {
                    sse.markPausedForBackground();
                }
                await fetchInitialRoomData(
                    res.node,
                    result.token,
                    result.participant_uuid,
                    effectiveDisplayName,
                    result.role
                );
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
            openSSE,
            recordInitialDataMs,
            recordTokenMs,
            resetSseState,
            restoreForRoom,
            setToken,
            startTiming,
            tokenLifecycle,
        ]
    );

    useEffect(() => {
        requestTokenRef.current = requestToken;
    }, [requestToken]);

    const releaseToken = useCallback(async () => {
        sessionGenRef.current += 1;
        manualDisconnectRef.current = true;
        const activeToken = tokenRef.current;
        const activeNode = activeNodeRef.current;
        const activeAlias = activeAliasRef.current;
        setDisconnectNotice(null);
        resetSessionState();
        if (activeToken) await releaseTokenApi(activeNode, activeAlias, activeToken);
    }, [resetSessionState]);

    const clearDisconnectNotice = useCallback(() => setDisconnectNotice(null), []);
    const registerWebRtcSignalHandler = useCallback((handler: WebRtcSignalHandler | null) => {
        webRtcSignalHandlerRef.current = handler;
    }, []);

    const participantList = useMemo(
        () => Object.values(syncBuffer.participants),
        [syncBuffer.participants]
    );

    const { activeGeometry, snapshot, overflowParticipants } = useSessionSnapshot({
        token,
        conferenceAlias,
        participantList,
        stageList: stageOrder.stageList,
        layoutParticipants: stageOrder.layoutParticipants,
        restoredOrderUuids: stageOrder.restoredOrderUuids,
        videoDemotedUuids: stageOrder.videoDemotedUuids,
        stickyRecencyMap: stageOrder.stickyRecencyMap,
        currentView,
        layoutGeometries,
        pinnedSlotMap: syncBuffer.pinnedSlotMap,
        selfUuid,
        botDisplayName,
        triggerMeta,
        persistVisualOrder: stageOrder.persistVisualOrder,
        clearVisualOrderRef: stageOrder.clearVisualOrderRef,
    });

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
        syncState: syncBuffer.syncState,
        conferenceStatus,
        presenter,
        disconnectNotice,
        clearDisconnectNotice,
        connectTiming: timing.connectTiming,
        markMcuSyncFinished: timing.markMcuSyncFinished,
        setMcuProbeActive: stageOrder.setMcuProbeActive,
        clearLayoutParticipants: stageOrder.clearLayoutParticipants,
        subscribeLayoutParticipants: stageOrder.subscribeLayoutParticipants,
        getLatestLayoutParticipants: stageOrder.getLatestLayoutParticipants,
        registerWebRtcSignalHandler,
        snapshot,
        currentView,
        layoutGeometries,
        activeGeometry,
        availableLayouts,
        pinnedSlotMap: syncBuffer.pinnedSlotMap,
        setPinnedSlotMap: syncBuffer.setPinnedSlotMap,
        overflowParticipants,
        recentlyArrivedUuids: syncBuffer.recentlyArrivedUuids,
        applyLayoutUpdate,
        patchParticipantLocal: syncBuffer.patchParticipantLocal,
        refreshParticipants,
    };
}
