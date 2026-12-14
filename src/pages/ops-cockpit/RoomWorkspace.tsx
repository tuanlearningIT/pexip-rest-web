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
import type {
    ClusterRoomOverview,
    NodeHealthResult,
    RoomTabItem,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '@/types/pexip';
import { RightStudioRail } from './RightStudioRail';
import { RoomWorkspaceCenterPane } from './RoomWorkspaceCenterPane';
import {
    RoomConnectionEditorBanner,
    RoomDisconnectedConnectView,
} from './RoomWorkspaceConnectionEditor';
import type { WorkbenchTab } from './RoomWorkbenchSection';
import { useDevStudioState } from './useDevStudioState';
import { useRoomConnectionFlow } from './useRoomConnectionFlow';
import { useRoomDialingState } from './useRoomDialingState';
import { useRoomLifecycleActions } from './useRoomLifecycleActions';
import { useStageHeightResize } from './useStageHeightResize';
import { useStandbyStagePreview } from './useStandbyStagePreview';
import { WorkspaceTabBar } from './WorkspaceTabBar';

const LazyDevStudioModal = lazy(() =>
    import('./DevStudioModal').then((m) => ({ default: m.DevStudioModal }))
);
const LazyInviteDialog = lazy(() =>
    import('@/features/operations/InviteDialog').then((m) => ({ default: m.InviteDialog }))
);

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
    nodeHealthResults: NodeHealthResult[];
    checkingHealth: boolean;
    availableRooms: ClusterRoomOverview[];
    onCheckHealth: () => void;
    onSummaryChange: (tabId: string, summary: RoomTabSummary) => void;
    onRegisterHandle?: (tabId: string, handle: RoomWorkspaceHandle | null) => void;
    onResizeRightStart?: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onResetRightWidth?: () => void;
    allTabs: RoomTabItem[];
    activeTabId: string;
    tabSummaries: Record<string, RoomTabSummary>;
    closingTabIds: ReadonlySet<string>;
    liveSseCount: number;
    onSelectRoomTab: (tabId: string) => void;
    onAddRoomTab: () => void;
    onCloseRoomTab: (tabId: string) => void;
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
    nodeHealthResults,
    checkingHealth,
    availableRooms,
    onCheckHealth,
    onSummaryChange,
    onRegisterHandle,
    onResizeRightStart,
    onResetRightWidth,
    allTabs,
    activeTabId,
    tabSummaries,
    closingTabIds,
    liveSseCount,
    onSelectRoomTab,
    onAddRoomTab,
    onCloseRoomTab,
}) => {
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
    const [rightOpen, setRightOpen] = useState<boolean>(Boolean(initialConferenceAlias.trim()));

    const isEndingConferenceRef = useRef(false);
    const manualDisconnectRef = useRef(false);

    useEffect(() => {
        window.dispatchEvent(new CustomEvent('ops:layout-rails-changed'));
        return () => {
            window.dispatchEvent(new CustomEvent('ops:layout-rails-changed'));
        };
    }, [isActive, rightOpen]);

    const session = usePexipRestSession(nodeAddress, conferenceAlias);
    const {
        token, setToken, connectedNode, selfUuid, role, sseConnected, sseRetryCount,
        reconnectingAttempt, participants, breakoutUuid, setBreakoutUuid, subscribeSseEvents,
        getSseEventsSnapshot, clearSseEvents, requestToken, toggleSSE, resyncSSE,
        suppressAutoReconnect, releaseToken, syncState, conferenceStatus, presenter,
        disconnectNotice, clearDisconnectNotice, markMcuSyncFinished, setMcuProbeActive,
        clearLayoutParticipants, subscribeLayoutParticipants, getLatestLayoutParticipants,
        registerWebRtcSignalHandler, snapshot, currentView, layoutGeometries, activeGeometry,
        availableLayouts, pinnedSlotMap, setPinnedSlotMap, overflowParticipants,
        applyLayoutUpdate, patchParticipantLocal, refreshParticipants,
    } = session;

    const devStudio = useDevStudioState(disconnectNotice);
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
    const raisedHandsCount = useMemo(
        () => participants.reduce((acc, p) => acc + ((p.buzz_time ?? 0) > 0 ? 1 : 0), 0),
        [participants]
    );
    const isConnected = Boolean(token);
    const isStandby = !isConnected && Boolean(conferenceAlias.trim());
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
        const normAlias = conferenceAlias.trim().toLowerCase();
        if (!normAlias) return null;
        return availableRooms.find(
            (r) =>
                r.primaryAlias.trim().toLowerCase() === normAlias ||
                r.aliases.some((a) => a.trim().toLowerCase() === normAlias)
        ) ?? null;
    }, [availableRooms, conferenceAlias]);

    const isRoomActiveOnCluster = backendOnline
        ? Boolean(backendConf)
        : Boolean(matchedClusterRoom?.isActive);

    const pinning = usePinningController({
        token, role, selfUuid, displayName, conferenceAlias, resolvedNode, currentView,
        layoutGeometries, pinnedSlotMapRef, participantsRef, snapshotRef,
        setPinnedSlotMap, patchParticipantLocal,
        syncCalledEndpoint: devStudio.syncCalledEndpoint,
        setLastResponse: devStudio.setLastResponse,
    });

    const commands = useRoomCommands({
        token, sseConnected, conferenceAlias, resolvedNode, currentView,
        selectedUuid: devStudio.selectedUuid, breakoutUuid, mgmtNode, mgmtUser, mgmtPass,
        snapshotRef, pinnedSlotMapRef, participantsRef, lastKnownLayoutRef: pinning.lastKnownLayoutRef,
        setToken, setPinnedSlotMap, setLoading, setLastResponse: devStudio.setLastResponse,
        setDragNotice: pinning.setDragNotice, syncCalledEndpoint: devStudio.syncCalledEndpoint,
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

    const connFlow = useRoomConnectionFlow({
        tabId, roomLabel, isActive, autoConnect, backendOnline, isRoomActiveOnCluster,
        isEndingConference, isEndingConferenceRef, manualDisconnectRef,
        nodeAddress, setNodeAddress, conferenceAlias, setConferenceAlias,
        displayName, setDisplayName, pin, setPin, resolvedNode, isConnected, isStandby,
        sseConnected, loading, setLoading, reconnectingAttempt, role, activeLayoutName,
        participantCount: participants.length, raisedHandsCount, disconnectNotice,
        requestToken, releaseToken, suppressAutoReconnect, stopAllMedia: liveMonitor.stopAllMedia,
        resetQos: qos.resetQos, syncCalledEndpoint: devStudio.syncCalledEndpoint,
        setLastResponse: devStudio.setLastResponse, onSummaryChange, onRegisterHandle,
        onOpenDevStudio: devStudio.handleOpenDevStudio, onAliasChanged: standby.resetStandbyLayout,
    });

    const closeAllModals = useCallback(() => {
        setShowInviteModal(false);
        devStudio.setShowDevStudio(false);
        connFlow.setShowConnEditor(false);
    }, [connFlow, devStudio]);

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
    const handleToggleRightPanel = useCallback(() => setRightOpen((v) => !v), []);
    const handleStartLiveMonitorFromStage = useCallback(() => {
        setRightOpen(true);
        void liveMonitor.startMonitor();
    }, [liveMonitor]);
    const handleExecuteEndpoint = useCallback(() => {
        void commands.runEndpoint(devStudio.customMethod, devStudio.customPath, devStudio.requestBody, {
            trackLoading: true,
        });
    }, [commands, devStudio.customMethod, devStudio.customPath, devStudio.requestBody]);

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

    const leftTabsSlot = useMemo(
        () => (
            <WorkspaceTabBar
                embedded
                tabs={allTabs}
                activeTabId={activeTabId}
                summaries={tabSummaries}
                closingTabIds={closingTabIds}
                liveSseCount={liveSseCount}
                onSelectRoomTab={onSelectRoomTab}
                onAddRoomTab={onAddRoomTab}
                onCloseRoomTab={onCloseRoomTab}
            />
        ),
        [activeTabId, allTabs, closingTabIds, liveSseCount, onAddRoomTab, onCloseRoomTab, onSelectRoomTab, tabSummaries]
    );

    const stageLayoutPickerSlot = useMemo(
        () =>
            canControlSlots || isStandby ? (
                <SmartLayoutPicker
                    busy={isConnected ? roomStripBusy : loading}
                    currentLayout={standby.currentLayoutValue}
                    quickLayouts={standby.quickLayouts}
                    layoutGeometries={layoutGeometries}
                    onSelectLayout={isConnected ? commands.handleQuickLayout : standby.handleSelectStandbyLayout}
                    align="left"
                    size="xs"
                />
            ) : undefined,
        [canControlSlots, commands.handleQuickLayout, isConnected, isStandby, layoutGeometries, loading, roomStripBusy, standby.currentLayoutValue, standby.handleSelectStandbyLayout, standby.quickLayouts]
    );

    return (
        <div className="cockpit-workspace" style={{ display: isActive ? 'flex' : 'none' }}>
            <RoomCommandStrip
                isConnected={isConnected}
                isStandby={isStandby}
                isRoomActiveOnCluster={isRoomActiveOnCluster}
                isConnecting={loading}
                isEnding={isEndingConference}
                leftTabsSlot={leftTabsSlot}
                canControl={canControlSlots}
                busy={roomStripBusy}
                conferenceStatus={conferenceStatus}
                recording={backendConf?.recording ?? null}
                backendOnline={backendOnline}
                recorderEnabled={recorderEnabled}
                rightPanelOpen={rightOpen}
                workspaceMode={workspaceMode}
                liveMonitorStatus={liveMonitor.status}
                onOpenInvite={handleOpenInvite}
                onToggleLock={commands.handleToggleLock}
                onToggleMuteGuests={commands.handleToggleMuteGuests}
                onStartRecording={lifecycle.handleStartRecordingClick}
                onStopRecording={lifecycle.handleStopRecordingClick}
                onEndConference={lifecycle.handleEndConferenceClick}
                onToggleRightPanel={handleToggleRightPanel}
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
                    nodeHealthResults={nodeHealthResults}
                    checkingHealth={checkingHealth}
                    onCheckHealth={onCheckHealth}
                    onRequestToken={connFlow.handleDraftReconnectClick}
                    onToggleSSE={toggleSSE}
                    onResyncSSE={resyncSSE}
                    onReleaseToken={connFlow.handleReleaseTokenClick}
                    onClose={connFlow.handleCloseConnEditor}
                />
            )}

            <div className={`cockpit-room-grid relative${!rightOpen ? ' cockpit-room-grid--solo' : ''}`}>
                {isEndingConference && (
                    <div
                        className="absolute inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--surface-overlay)]"
                        role="status"
                        aria-live="polite"
                        aria-busy="true"
                    >
                        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-[var(--surface-panel)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] text-[var(--text-primary)] text-[12.5px] font-semibold">
                            <Loader2 size={15} className="ops-spin text-[var(--status-danger)]" aria-hidden="true" />
                            <span>Đang kết thúc phòng họp {roomLabel || conferenceAlias}...</span>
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
                        nodeHealthResults={nodeHealthResults}
                        checkingHealth={checkingHealth}
                        connectError={connFlow.connectError}
                        onDismissConnectError={connFlow.handleDismissConnectError}
                        disconnectNotice={disconnectNotice}
                        onDismissDisconnectNotice={clearDisconnectNotice}
                        onCheckHealth={onCheckHealth}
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
                        overflowParticipants={overflowParticipants}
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
                            availableRooms,
                            batchProgress: commands.batchProgress,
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

                {rightOpen && (
                    <>
                        <div
                            className="cockpit-resizer"
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="Kéo để thay đổi độ rộng cột bên phải"
                            title="Kéo để đổi độ rộng cột phải (Nháy đúp để khôi phục mặc định)"
                            onPointerDown={onResizeRightStart}
                            onDoubleClick={onResetRightWidth}
                        />
                        <RightStudioRail
                            onCloseRail={handleToggleRightPanel}
                            backendOnline={backendOnline}
                            recorderEnabled={recorderEnabled}
                            isConnected={isConnected}
                            canControl={canControlSlots}
                            participants={participants}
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
                    </>
                )}
            </div>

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

            {devStudio.showDevStudio && (
                <Suspense fallback={null}>
                    <LazyDevStudioModal
                        roomTitle={roomLabel || conferenceAlias || 'Phiên hiện tại'}
                        participants={participants}
                        selectedUuid={devStudio.selectedUuid}
                        setSelectedUuid={devStudio.setSelectedUuid}
                        breakoutUuid={breakoutUuid}
                        setBreakoutUuid={setBreakoutUuid}
                        selectedApi={devStudio.selectedApi}
                        onSelectEndpoint={devStudio.handleSelectEndpoint}
                        customMethod={devStudio.customMethod}
                        setCustomMethod={devStudio.setCustomMethod}
                        customPath={devStudio.customPath}
                        setCustomPath={devStudio.setCustomPath}
                        requestBody={devStudio.requestBody}
                        setRequestBody={devStudio.setRequestBody}
                        lastResponse={devStudio.lastResponse}
                        loading={loading}
                        mgmtNode={mgmtNode}
                        subscribeSseEvents={subscribeSseEvents}
                        getSseEventsSnapshot={getSseEventsSnapshot}
                        onExecuteEndpoint={handleExecuteEndpoint}
                        onClearSseEvents={clearSseEvents}
                        onClose={devStudio.handleCloseDevStudio}
                    />
                </Suspense>
            )}
        </div>
    );
};

export const RoomWorkspace = memo(RoomWorkspaceInner);
