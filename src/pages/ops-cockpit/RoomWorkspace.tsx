import {
    lazy,
    memo,
    Suspense,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FC,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import {
    useConferenceByAlias,
    useOpsAuth,
    useParticipantsForConference,
} from '@/context/OpsBackendContext';
import { setSpeakerBackendTarget } from '@/context/speakerActivity';
import { useAutoMcuProbe } from '@/features/workspace/hooks/useAutoMcuProbe';
import { usePinningController } from '@/features/workspace/hooks/usePinningController';
import { useRoomCommands } from '@/features/workspace/hooks/useRoomCommands';
import { useRoomQosPolling } from '@/features/workspace/hooks/useRoomQosPolling';
import { useRoomShortcuts } from '@/features/workspace/hooks/useRoomShortcuts';
import { RoomCommandStrip } from '@/features/workspace/quick-bar/RoomCommandStrip';
import { usePexipRestSession } from '@/hooks/session/usePexipRestSession';
import { usePexipLiveMonitor } from '@/hooks/usePexipLiveMonitor';
import { useOpsStore, type StageViewMode } from '@/stores';
import type { PexipParticipant } from '@/types/layout';
import type {
    ClusterRoomOverview,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '@/types/pexip';
import { coerceAliasList, safeTrim } from '@/utils/formatters';
import { RightStudioRail } from './RightStudioRail';
import { RoomWorkspaceCenterPane } from './RoomWorkspaceCenterPane';
import {
    RoomConnectionEditorBanner,
    RoomDisconnectedConnectView,
} from './RoomWorkspaceConnectionEditor';
import type { WorkbenchTab } from './RoomWorkbenchSection';
import { useRoomConnectionFlow } from './useRoomConnectionFlow';
import { useRoomDialingState } from './useRoomDialingState';
import { useRoomLifecycleActions } from './useRoomLifecycleActions';
import { useStageHeightResize } from './useStageHeightResize';
import { useStandbyStagePreview } from './useStandbyStagePreview';

const LazyInviteDialog = lazy(() =>
    import('@/features/operations/InviteDialog').then((m) => ({ default: m.InviteDialog }))
);

const EMPTY_RAISED_HANDS: PexipParticipant[] = [];
const EMPTY_SPOTLIGHT_QUEUE: string[] = [];

const NOOP_SYNC_ENDPOINT = () => undefined;
const NOOP_SET_LAST_RESPONSE = () => undefined;

interface RoomWorkspaceProps {
    tabId: string;
    roomLabel?: string;
    isActive: boolean;
    initialNodeAddress: string;
    initialConferenceAlias: string;
    initialDisplayName: string;
    initialPin: string;
    initialDefaultLayout?: string;
    autoConnect?: boolean;
    mgmtNode: string;
    mgmtUser: string;
    mgmtPass: string;
    availableRooms: ClusterRoomOverview[];
    onOpenRoomByAlias?: (targetAlias: string) => void;
    onSummaryChange: (tabId: string, summary: RoomTabSummary) => void;
    onRegisterHandle?: (tabId: string, handle: RoomWorkspaceHandle | null) => void;
    onResizeRightStart?: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onResetRightWidth?: () => void;
}

const RoomWorkspaceInner: FC<RoomWorkspaceProps> = ({
    tabId,
    roomLabel,
    isActive,
    initialNodeAddress,
    initialConferenceAlias,
    initialDisplayName,
    initialPin,
    initialDefaultLayout,
    autoConnect = false,
    mgmtNode,
    mgmtUser,
    mgmtPass,
    availableRooms,
    onOpenRoomByAlias,
    onSummaryChange,
    onRegisterHandle,
    onResizeRightStart,
    onResetRightWidth,
}) => {
    const { t } = useTranslation();
    const { backendOnline, recorderEnabled } = useOpsAuth();
    const [nodeAddress, setNodeAddress] = useState(initialNodeAddress);
    const [conferenceAlias, setConferenceAlias] = useState(initialConferenceAlias);
    const [displayName, setDisplayName] = useState(initialDisplayName);
    const [pin, setPin] = useState(initialPin);
    const [loading, setLoading] = useState(false);
    const [isEndingConference, setIsEndingConference] = useState(false);
    const [showInviteModal, setShowInviteModal] = useState(false);
    const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('participants');
    const [opsTabMounted, setOpsTabMounted] = useState(false);
    const [workspaceMode, setWorkspaceMode] = useState<'list' | 'balanced' | 'stage'>('balanced');

    const isEndingConferenceRef = useRef(false);
    const manualDisconnectRef = useRef(false);

    useEffect(() => {
        window.dispatchEvent(new CustomEvent('ops:layout-rails-changed'));
        return () => {
            window.dispatchEvent(new CustomEvent('ops:layout-rails-changed'));
        };
    }, [isActive]);

    const session = usePexipRestSession(nodeAddress, conferenceAlias);
    const {
        token, setToken, connectedNode, selfUuid, role, sseConnected, sseRetryCount,
        reconnectingAttempt, participants, breakoutUuid,
        requestToken, toggleSSE, resyncSSE,
        suppressAutoReconnect, releaseToken, syncState, conferenceStatus, presenter,
        disconnectNotice, clearDisconnectNotice, markMcuSyncFinished, setMcuProbeActive,
        clearLayoutParticipants, subscribeLayoutParticipants, getLatestLayoutParticipants,
        registerWebRtcSignalHandler, snapshot, currentView, layoutGeometries, activeGeometry,
        availableLayouts, pinnedSlotMap, setPinnedSlotMap, recentlyArrivedUuids,
        applyLayoutUpdate, patchParticipantLocal, refreshParticipants,
    } = session;

    const resolvedNode = connectedNode || nodeAddress;
    const liveMonitor = usePexipLiveMonitor({
        nodeAddress: resolvedNode,
        conferenceAlias,
        token,
        selfUuid,
        registerWebRtcSignalHandler,
        onMonitorStopped: clearLayoutParticipants,
        onProbeStateChange: setMcuProbeActive,
        subscribeLayoutParticipants,
        getLatestLayoutParticipants,
    });

    const pinnedSlotMapRef = useRef(pinnedSlotMap);
    const participantsRef = useRef(participants);
    const snapshotRef = useRef(snapshot);
    useEffect(() => { pinnedSlotMapRef.current = pinnedSlotMap; }, [pinnedSlotMap]);
    useEffect(() => { participantsRef.current = participants; }, [participants]);
    useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);

    const qos = useRoomQosPolling({
        token, isActive, backendOnline, mgmtNode, mgmtUser, mgmtPass, participantsRef,
    });

    const activeLayoutName = snapshot?.layout ?? '';
    const { raisedHands, spotlightQueue } = useMemo(() => {
        let hands: PexipParticipant[] | null = null;
        let spotlit: PexipParticipant[] | null = null;
        for (let i = 0; i < participants.length; i++) {
            const p = participants[i];
            if ((p.buzz_time ?? 0) > 0) {
                if (!hands) hands = [p];
                else hands.push(p);
            }
            if ((p.spotlight ?? 0) > 0) {
                if (!spotlit) spotlit = [p];
                else spotlit.push(p);
            }
        }
        if (hands && hands.length > 1) {
            hands.sort((a, b) => (a.buzz_time ?? 0) - (b.buzz_time ?? 0));
        }
        let queue = EMPTY_SPOTLIGHT_QUEUE;
        if (spotlit) {
            if (spotlit.length > 1) {
                spotlit.sort((a, b) => (a.spotlight ?? 0) - (b.spotlight ?? 0));
            }
            queue = spotlit.map((p) => p.uuid);
        }
        return {
            raisedHands: hands ?? EMPTY_RAISED_HANDS,
            spotlightQueue: queue,
        };
    }, [participants]);
    const raisedHandsCount = raisedHands.length;
    const isConnected = Boolean(token);
    const isStandby = !isConnected && Boolean(safeTrim(conferenceAlias));
    const backendConf = useConferenceByAlias(conferenceAlias, backendOnline && isActive);
    const backendConfId = backendConf?.id;
    const isRecordingActive = Boolean(backendConf?.recording);
    const opsParticipants = useParticipantsForConference(conferenceAlias, backendOnline && isActive);

    useEffect(() => {
        if (!conferenceAlias) return;
        setSpeakerBackendTarget(conferenceAlias, isRecordingActive && backendConfId ? backendConfId : null);
        return () => setSpeakerBackendTarget(conferenceAlias, null);
    }, [conferenceAlias, isRecordingActive, backendConfId]);

    const matchedClusterRoom = useMemo(() => {
        const normAlias = safeTrim(conferenceAlias).toLowerCase();
        if (!normAlias) return null;
        return availableRooms.find(
            (r) =>
                safeTrim(r.primaryAlias).toLowerCase() === normAlias ||
                coerceAliasList(r.aliases).some((a) => a.toLowerCase() === normAlias)
        ) ?? null;
    }, [availableRooms, conferenceAlias]);

    const isRoomActiveOnCluster = backendOnline
        ? Boolean(backendConf)
        : Boolean(matchedClusterRoom?.isActive);

    const pinning = usePinningController({
        token, role, selfUuid, displayName, conferenceAlias, resolvedNode, currentView,
        layoutGeometries, pinnedSlotMapRef, participantsRef, snapshotRef,
        setPinnedSlotMap, patchParticipantLocal,
        syncCalledEndpoint: NOOP_SYNC_ENDPOINT,
        setLastResponse: NOOP_SET_LAST_RESPONSE,
    });

    const commands = useRoomCommands({
        token, sseConnected, conferenceAlias, resolvedNode, currentView,
        selectedUuid: '', breakoutUuid, mgmtNode, mgmtUser, mgmtPass,
        selfUuid, backendOnline, availableRooms, onOpenRoomByAlias,
        snapshotRef, pinnedSlotMapRef, participantsRef, lastKnownLayoutRef: pinning.lastKnownLayoutRef,
        setToken, setPinnedSlotMap, setLoading, setLastResponse: NOOP_SET_LAST_RESPONSE,
        setDragNotice: pinning.setDragNotice, syncCalledEndpoint: NOOP_SYNC_ENDPOINT,
        applyLayoutUpdate, patchParticipantLocal, refreshParticipants,
        syncReflowPinningForLayout: pinning.syncReflowPinningForLayout,
    });

    const canControlSlots = Boolean(token) && role === 'HOST' && !isEndingConference;
    const dialing = useRoomDialingState({
        backendOnline, backendConfId, conferenceAlias, isConnected, canControlSlots,
        isReordering: pinning.isReordering, participants, participantsRef, opsParticipants,
        handleDialOut: commands.handleDialOut, handleBatchAction: commands.handleBatchAction,
        handleReorderSlot: pinning.handleReorderSlot, patchParticipantLocal,
        setDragNotice: pinning.setDragNotice,
    });

    const standby = useStandbyStagePreview({
        isConnected, isStandby, role, backendOnline, conferenceAlias,
        backendLayout: backendConf?.layout, clusterDefaultLayout: matchedClusterRoom?.defaultLayout,
        initialDefaultLayout, availableLayouts, layoutGeometries, activeGeometry,
        snapshot, currentView, onApplyQuickLayout: commands.handleQuickLayout,
    });

    // Đồng bộ trạng thái thời gian thực SSE của từng tab phòng họp vào Zustand roomTabsSlice
    useEffect(() => {
        const stageMode: StageViewMode =
            workspaceMode === 'list'
                ? 'compact'
                : workspaceMode === 'stage'
                    ? 'fullscreen'
                    : 'large';
        useOpsStore.getState().upsertRoomSession(tabId, {
            alias: conferenceAlias,
            label: roomLabel || conferenceAlias,
            nodeAddress: resolvedNode,
            displayName,
            connected: isConnected,
            connecting: loading || reconnectingAttempt > 0,
            sseConnected,
            hasError: Boolean(disconnectNotice),
            role,
            participants,
            qosByUuid: qos.qosByUuid,
            disconnectedCount: dialing.disconnectedCount,
            raisedHands,
            raisedHandsCount,
            layout: activeLayoutName,
            layoutSlots: pinnedSlotMap,
            spotlightQueue,
            stageMode,
            isRecording: isRecordingActive,
            hasSlides: Boolean(presenter),
        });
    }, [
        activeLayoutName,
        conferenceAlias,
        dialing.disconnectedCount,
        disconnectNotice,
        displayName,
        isConnected,
        isRecordingActive,
        loading,
        participants,
        pinnedSlotMap,
        presenter,
        qos.qosByUuid,
        raisedHands,
        raisedHandsCount,
        reconnectingAttempt,
        resolvedNode,
        role,
        roomLabel,
        spotlightQueue,
        sseConnected,
        tabId,
        workspaceMode,
    ]);

    useEffect(
        () => () => {
            useOpsStore.getState().removeRoomSession(tabId);
        },
        [tabId]
    );

    const connFlow = useRoomConnectionFlow({
        tabId, roomLabel, isActive, autoConnect, backendOnline, isRoomActiveOnCluster,
        isEndingConference, isEndingConferenceRef, manualDisconnectRef,
        nodeAddress, setNodeAddress, conferenceAlias, setConferenceAlias,
        displayName, setDisplayName, pin, setPin, resolvedNode, isConnected, isStandby,
        sseConnected, loading, setLoading, reconnectingAttempt, role, activeLayoutName,
        participantCount: participants.length, raisedHandsCount, disconnectNotice,
        requestToken, releaseToken, suppressAutoReconnect, stopAllMedia: liveMonitor.stopAllMedia,
        resetQos: qos.resetQos, syncCalledEndpoint: NOOP_SYNC_ENDPOINT,
        setLastResponse: NOOP_SET_LAST_RESPONSE, onSummaryChange, onRegisterHandle,
        onAliasChanged: standby.resetStandbyLayout,
    });

    const closeAllModals = useCallback(() => {
        setShowInviteModal(false);
        connFlow.setShowConnEditor(false);
    }, [connFlow]);

    const lifecycle = useRoomLifecycleActions({
        backendOnline, backendConfId, conferenceAlias, currentView, token, sseConnected,
        isRoomActiveOnCluster, disconnectNotice, isEndingConference, setIsEndingConference,
        isEndingConferenceRef, isConnectedRef: connFlow.isConnectedRef, manualDisconnectRef,
        snapshotRef, participantsRef, setToken, setDragNotice: pinning.setDragNotice,
        clearDisconnectNotice, suppressAutoReconnect, releaseToken,
        stopAllMedia: liveMonitor.stopAllMedia, resetQos: qos.resetQos,
        syncLayoutOnce: liveMonitor.syncLayoutOnce, markMcuSyncFinished,
        runEndpoint: commands.runEndpoint, handleApplyPreset: commands.handleApplyPreset,
        onCloseModals: closeAllModals,
    });

    const handleOpenInvite = useCallback(() => setShowInviteModal(true), []);
    const handleCloseInvite = useCallback(() => setShowInviteModal(false), []);
    const handleSelectParticipantsTab = useCallback(() => setWorkbenchTab('participants'), []);
    const handleSelectOpsTab = useCallback(() => {
        setOpsTabMounted(true);
        setWorkbenchTab('ops');
    }, []);
    const handleStartLiveMonitorFromStage = useCallback(() => {
        void liveMonitor.startMonitor();
    }, [liveMonitor]);

    useRoomShortcuts({
        isActive, isConnected, role, backendOnline, opsParticipants,
        onOpenInvite: handleOpenInvite,
        onFocusParticipantsSearch: handleSelectParticipantsTab,
        onReconnectDropped: dialing.handleReconnectParticipants,
    });

    const syncedSessionUuid = useAutoMcuProbe({
        isActive, isConnected, selfUuid, sseConnected,
        sseSynced: syncState.status === 'synced', participantsCount: participants.length,
        pinnedSlotCount: Object.keys(pinnedSlotMap).length, liveMonitorStatus: liveMonitor.status,
        syncLayoutOnce: liveMonitor.syncLayoutOnce, markMcuSyncFinished,
        setDragNotice: pinning.setDragNotice,
    });

    const { stageHeight, heroStageRef, handleStartResizeStage, resetStageHeight } = useStageHeightResize();
    const roomStripBusy = lifecycle.roomActionBusy || isEndingConference;
    const participantsBusy = dialing.participantsActionBusy || isEndingConference || Boolean(commands.batchProgress);
    const isLiveMonitorActive = liveMonitor.status === 'live' || liveMonitor.status === 'connecting';
    const isLayoutSyncing =
        liveMonitor.isSyncingLayout ||
        (Boolean(token) &&
            Boolean(selfUuid) &&
            participants.length > 1 &&
            Object.keys(pinnedSlotMap).length === 0 &&
            liveMonitor.status === 'idle' &&
            syncedSessionUuid !== selfUuid);

    const stageLayoutPickerSlot = useMemo(
        () =>
            canControlSlots || isStandby ? (
                <SmartLayoutPicker
                    busy={isConnected ? roomStripBusy : loading}
                    currentLayout={standby.currentLayoutValue}
                    quickLayouts={standby.quickLayouts}
                    layoutGeometries={layoutGeometries}
                    onSelectLayout={isConnected ? commands.handleQuickLayout : standby.handleSelectStandbyLayout}
                    align="right"
                    size="sm"
                />
            ) : undefined,
        [canControlSlots, commands.handleQuickLayout, isConnected, isStandby, layoutGeometries, loading, roomStripBusy, standby.currentLayoutValue, standby.handleSelectStandbyLayout, standby.quickLayouts]
    );

    const activeSlots = standby.effectiveStageSnapshot?.active_slots;
    const { pinnedCount, pinnedSlotCount, spotlightOnlyCount } = useMemo(() => {
        const pinnedUuids = new Set(Object.values(pinnedSlotMap));
        const slotPinned = pinnedUuids.size;
        let spotOnly = 0;
        let total = 0;
        if (activeSlots) {
            for (const s of activeSlots) {
                if (s.reason === 'pinned' || s.is_spotlighted) {
                    total += 1;
                    if (s.reason !== 'pinned' && s.is_spotlighted && !pinnedUuids.has(s.uuid)) {
                        spotOnly += 1;
                    }
                }
            }
        }
        return {
            pinnedCount: Math.max(total, slotPinned + spotOnly),
            pinnedSlotCount: slotPinned,
            spotlightOnlyCount: spotOnly,
        };
    }, [activeSlots, pinnedSlotMap]);

    return (
        <div
            className="cockpit-workspace cockpit-room-grid"
            style={{ display: isActive ? 'grid' : 'none' }}
        >
            <div className="flex flex-col min-w-0 min-h-0 flex-1 overflow-hidden relative">
                <RoomCommandStrip
                    isConnected={isConnected}
                    isStandby={isStandby}
                    isRoomActiveOnCluster={isRoomActiveOnCluster}
                    isConnecting={loading}
                    isEnding={isEndingConference}
                    canControl={canControlSlots}
                    busy={roomStripBusy}
                    conferenceStatus={conferenceStatus}
                    recording={backendConf?.recording ?? null}
                    backendOnline={backendOnline}
                    recorderEnabled={recorderEnabled}
                    workspaceMode={workspaceMode}
                    stageLayoutPickerSlot={stageLayoutPickerSlot}
                    isSyncingMcu={isConnected && liveMonitor.isSyncingLayout}
                    liveMonitorActive={isConnected && isLiveMonitorActive}
                    onSyncMcuLayout={isConnected ? lifecycle.handleSyncMcuLayoutClick : undefined}
                    pinnedCount={isConnected ? pinnedCount : 0}
                    pinnedSlotCount={isConnected ? pinnedSlotCount : 0}
                    spotlightOnlyCount={isConnected ? spotlightOnlyCount : 0}
                    onClearSpotlights={isConnected ? pinning.handleClearSpotlights : undefined}
                    onOpenInvite={handleOpenInvite}
                    onToggleLock={commands.handleToggleLock}
                    onToggleMuteGuests={commands.handleToggleMuteGuests}
                    onStartRecording={lifecycle.handleStartRecordingClick}
                    onStopRecording={lifecycle.handleStopRecordingClick}
                    onEndConference={lifecycle.handleEndConferenceClick}
                    onChangeWorkspaceMode={setWorkspaceMode}
                    onEditConnection={connFlow.handleToggleConnEditor}
                    onStartRoom={connFlow.handleRequestTokenClick}
                />

                {(isConnected || isStandby) && connFlow.showConnEditor && (
                    <RoomConnectionEditorBanner
                        draftNode={connFlow.draftNode}
                        setDraftNode={connFlow.setDraftNode}
                        draftAlias={connFlow.draftAlias}
                        setDraftAlias={connFlow.setDraftAlias}
                        draftDisplayName={connFlow.draftDisplayName}
                        setDraftDisplayName={connFlow.setDraftDisplayName}
                        draftPin={connFlow.draftPin}
                        setDraftPin={connFlow.setDraftPin}
                        connectedNode={connectedNode}
                        selfUuid={selfUuid}
                        role={role}
                        sseConnected={sseConnected}
                        loading={loading}
                        mgmtNode={mgmtNode}
                        onRequestToken={connFlow.handleDraftReconnectClick}
                        onToggleSSE={toggleSSE}
                        onResyncSSE={resyncSSE}
                        onReleaseToken={connFlow.handleReleaseTokenClick}
                        onClose={connFlow.handleCloseConnEditor}
                    />
                )}

                <div className="flex-1 min-w-0 min-h-0 flex flex-col relative overflow-hidden">
                    {isEndingConference && (
                        <div
                            className="absolute inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--surface-overlay)]"
                            role="status"
                            aria-live="polite"
                            aria-busy="true"
                        >
                            <div className="flex items-center gap-2.5 px-4 py-2.5 bg-[var(--surface-panel)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] text-[var(--text-primary)] text-[12.5px] font-semibold">
                                <Loader2 size={15} className="ops-spin text-[var(--status-danger)]" aria-hidden="true" />
                                <span>{t('room.endingRoom', { room: roomLabel || conferenceAlias })}</span>
                            </div>
                        </div>
                    )}

                    {!isConnected && !isStandby ? (
                        <RoomDisconnectedConnectView
                            draftNode={connFlow.draftNode}
                            setDraftNode={connFlow.setDraftNode}
                            draftAlias={connFlow.draftAlias}
                            setDraftAlias={connFlow.setDraftAlias}
                            draftDisplayName={connFlow.draftDisplayName}
                            setDraftDisplayName={connFlow.setDraftDisplayName}
                            draftPin={connFlow.draftPin}
                            setDraftPin={connFlow.setDraftPin}
                            token={token}
                            connectedNode={connectedNode}
                            selfUuid={selfUuid}
                            role={role}
                            sseConnected={sseConnected}
                            sseRetryCount={sseRetryCount}
                            reconnectingAttempt={reconnectingAttempt}
                            syncState={syncState}
                            loading={loading}
                            mgmtNode={mgmtNode}
                            connectError={connFlow.connectError}
                            onDismissConnectError={connFlow.handleDismissConnectError}
                            disconnectNotice={disconnectNotice}
                            onDismissDisconnectNotice={clearDisconnectNotice}
                            onRequestToken={connFlow.handleDraftReconnectClick}
                            onToggleSSE={toggleSSE}
                            onResyncSSE={resyncSSE}
                            onReleaseToken={connFlow.handleReleaseTokenClick}
                        />
                    ) : (
                        <RoomWorkspaceCenterPane
                            roomTitle={roomLabel || conferenceAlias}
                            workspaceMode={workspaceMode}
                            stageHeight={stageHeight}
                            heroStageRef={heroStageRef}
                            onStartResizeStage={handleStartResizeStage}
                            onResetStageHeight={resetStageHeight}
                            effectiveDragDialOver={dialing.isDragDialOver && canControlSlots && isActive}
                            onCenterDragEnter={dialing.handleCenterDragEnter}
                            onCenterDragOver={dialing.handleCenterDragOver}
                            onCenterDragLeave={dialing.handleCenterDragLeave}
                            onCenterDrop={dialing.handleCenterDrop}
                            isConnected={isConnected}
                            canControlSlots={canControlSlots}
                            participants={participants}
                            participantsBusy={participantsBusy}
                            onGrantFloor={commands.handleGrantFloor}
                            onLowerHand={commands.handleLowerHand}
                            onLowerAllHands={commands.handleLowerAllHands}
                            effectiveStageSnapshot={standby.effectiveStageSnapshot}
                            effectiveStageGeometry={standby.effectiveStageGeometry}
                            isSyncing={isConnected && (pinning.isReordering || isLayoutSyncing)}
                            isLayoutSyncing={isConnected && isLayoutSyncing}
                            isSyncingMcu={isConnected && liveMonitor.isSyncingLayout}
                            dragNotice={isConnected ? pinning.dragNotice : null}
                            liveMonitorActive={isConnected && isLiveMonitorActive}
                            stageLayoutPickerSlot={stageLayoutPickerSlot}
                            onSyncMcuLayout={isConnected ? lifecycle.handleSyncMcuLayoutClick : undefined}
                            onStartLiveMonitor={isConnected ? handleStartLiveMonitorFromStage : undefined}
                            onSwitchLayout={isConnected ? commands.handleQuickLayout : standby.handleSelectStandbyLayout}
                            onReorderSlot={isConnected ? pinning.handleReorderSlot : undefined}
                            onDialToSlot={isConnected ? dialing.handleDialToSlot : undefined}
                            onUnpinSlot={isConnected ? pinning.handleUnpinSlot : undefined}
                            onClearSpotlights={isConnected ? pinning.handleClearSpotlights : undefined}
                            onDismissNotice={isConnected ? pinning.dismissDragNotice : undefined}
                            workbenchProps={{
                                workbenchTab,
                                opsTabMounted,
                                onSelectParticipantsTab: handleSelectParticipantsTab,
                                onSelectOpsTab: handleSelectOpsTab,
                                isActive,
                                isConnected,
                                backendOnline,
                                canControlSlots,
                                participantsBusy,
                                participantsLoading:
                                    loading ||
                                    (isConnected &&
                                        dialing.visibleParticipants.length === 0 &&
                                        (isLayoutSyncing || liveMonitor.isSyncingLayout)),
                                opsToolbarBusy: lifecycle.opsToolbarBusy,
                                visibleParticipants: dialing.visibleParticipants,
                                visibleOpsParticipants: dialing.visibleOpsParticipants,
                                optimisticDialing: dialing.optimisticDialing,
                                disconnectedCount: dialing.disconnectedCount,
                                snapshot,
                                currentView,
                                pinnedSlotMap,
                                conferenceStatus,
                                presenter,
                                conferenceAlias,
                                nodeAddress: resolvedNode,
                                token,
                                availableRooms,
                                batchProgress: commands.batchProgress,
                                transferringState: commands.transferringState,
                                recentlyArrivedUuids,
                                qosEnabled: qos.qosEnabled,
                                qosLoading: qos.qosLoading,
                                hasMgmtAuth: qos.hasMgmtAuth,
                                qosByUuid: qos.qosByUuid,
                                onToggleQos: qos.toggleQos,
                                onBatchAction: commands.handleBatchAction,
                                onBatchTransfer: commands.handleBatchTransfer,
                                onToggleSpotlight: commands.handleToggleSpotlight,
                                onQuickPinSlot: pinning.handleReorderSlot,
                                onCancelDialing: dialing.handleCancelDialing,
                                onReconnectParticipants: dialing.handleReconnectParticipants,
                                onRemoveKeptParticipants: dialing.handleRemoveKeptParticipants,
                                onSetRoleParticipants: dialing.handleSetRoleParticipants,
                                onOpenInvite: handleOpenInvite,
                                onGrantFloor: commands.handleGrantFloor,
                                onSetBanner: commands.handleSetBanner,
                                onSetClock: commands.handleSetClock,
                                onGetClock: commands.handleGetClock,
                                onDialOut: commands.handleDialOut,
                                onToggleLock: commands.handleToggleLock,
                                onToggleMuteGuests: commands.handleToggleMuteGuests,
                                onToggleGuestsCanPresent: commands.handleToggleGuestsCanPresent,
                                onStopPresentation: commands.handleStopPresentation,
                                onApplyPreset: lifecycle.handleApplyPresetSafe,
                            }}
                        />
                    )}
                </div>
            </div>

            <div
                className="cockpit-resizer"
                role="separator"
                aria-orientation="vertical"
                aria-label={t('app.resizeRightAria')}
                title={t('app.resizeWidthTitle')}
                onPointerDown={onResizeRightStart}
                onDoubleClick={onResetRightWidth}
            />
            <RightStudioRail
                tabId={tabId}
                backendOnline={backendOnline}
                recorderEnabled={recorderEnabled}
                isConnected={isConnected}
                canControl={canControlSlots}
                liveMonitorStatus={liveMonitor.status}
                liveMonitorError={liveMonitor.error}
                remoteStream={liveMonitor.remoteStream}
                presenter={presenter}
                presentationStream={liveMonitor.presentationStream}
                onStartMonitor={liveMonitor.startMonitor}
                onStopMonitor={liveMonitor.stopMonitor}
                conferenceAlias={conferenceAlias}
                isRoomActiveOnCluster={isRoomActiveOnCluster}
                connectedAliases={dialing.connectedAliases}
                dialingAliases={dialing.dialingAliases}
                disconnectedAliases={dialing.disconnectedAliases}
                busy={lifecycle.drawerBusy}
                onDialTarget={dialing.handleDialFromDrawer}
                onCancelDialing={canControlSlots ? dialing.handleCancelDialing : undefined}
                onStartTemplate={lifecycle.handleStartTemplateFromDrawer}
            />

            {showInviteModal && (
                <Suspense fallback={null}>
                    <LazyInviteDialog
                        conferenceAlias={conferenceAlias}
                        connectedAliases={dialing.connectedAliases}
                        dialingAliases={dialing.dialingAliases}
                        backendOnline={backendOnline}
                        busy={lifecycle.drawerBusy}
                        onClose={handleCloseInvite}
                        onSubmit={dialing.handleInviteSubmit}
                    />
                </Suspense>
            )}
        </div>
    );
};

export const RoomWorkspace = memo(RoomWorkspaceInner);
