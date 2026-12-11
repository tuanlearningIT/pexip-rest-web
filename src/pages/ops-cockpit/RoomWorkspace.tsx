import {
    lazy,
    memo,
    Suspense,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type FC,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { Loader2, PhoneOutgoing, SlidersHorizontal, Users } from 'lucide-react';
import { DEFAULT_SELECTED_ENDPOINT } from '@/constants/endpoints';
import { getCurrentUiZoom, STAGE_RESIZE_BOUNDS } from '@/constants/layout';
import {
    useConferenceByAlias,
    useOpsAuth,
    useParticipantsForConference,
} from '@/context/OpsBackendContext';
import { setSpeakerBackendTarget } from '@/context/speakerActivity';
import { usePexipLiveMonitor } from '@/hooks/usePexipLiveMonitor';
import { usePexipRestSession } from '@/hooks/session/usePexipRestSession';
import { useViewportTier } from '@/hooks/useViewportTier';
import { opsApi } from '@/services';
import type { RoomSlotsSnapshot } from '@/types/layout';
import type {
    ApiEndpointDef,
    ClusterRoomOverview,
    HttpMethod,
    NodeHealthResult,
    RoomTabItem,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';
import {
    ensureCustomLayoutSynced,
    getCustomLayoutsVersion,
    getMainSlotCount,
    getSelectableLayoutOptions,
    normalizePexipLayoutCode,
    resolveLayoutGeometry,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';
import { ParticipantGroupPanel } from '@/features/participants/ParticipantGroupPanel';
import { RaisedHandsQueue } from '@/features/participants/RaisedHandsQueue';
import { SlotStageView } from '@/features/stage';
import { useAutoMcuProbe } from '@/features/workspace/hooks/useAutoMcuProbe';
import { usePinningController } from '@/features/workspace/hooks/usePinningController';
import { findMatchingEndpoint, useRoomCommands } from '@/features/workspace/hooks/useRoomCommands';
import { useRoomQosPolling } from '@/features/workspace/hooks/useRoomQosPolling';
import { useRoomShortcuts } from '@/features/workspace/hooks/useRoomShortcuts';
import { RoomCommandStrip } from '@/features/workspace/quick-bar/RoomCommandStrip';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { DevStudioModal } from './DevStudioModal';
import { RightStudioRail } from './RightStudioRail';
import {
    RoomConnectionEditorBanner,
    RoomDisconnectedConnectView,
} from './RoomWorkspaceConnectionEditor';
import { useRoomDialingState } from './useRoomDialingState';
import { WorkspaceTabBar } from './WorkspaceTabBar';

const LazyInviteDialog = lazy(() =>
    import('@/features/operations/InviteDialog').then((m) => ({ default: m.InviteDialog }))
);
const LazyMeetingOpsToolbar = lazy(() =>
    import('@/features/ops-toolbar/MeetingOpsToolbar').then((m) => ({ default: m.MeetingOpsToolbar }))
);

const DEFAULT_STANDBY_LAYOUT = '1:7';

type WorkbenchTab = 'participants' | 'ops';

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

    const session = usePexipRestSession(nodeAddress, conferenceAlias);
    const {
        token,
        setToken,
        connectedNode,
        selfUuid,
        role,
        sseConnected,
        sseRetryCount,
        reconnectingAttempt,
        participants,
        breakoutUuid,
        setBreakoutUuid,
        subscribeSseEvents,
        getSseEventsSnapshot,
        clearSseEvents,
        requestToken,
        toggleSSE,
        resyncSSE,
        suppressAutoReconnect,
        releaseToken,
        syncState,
        conferenceStatus,
        presenter,
        disconnectNotice,
        clearDisconnectNotice,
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
    } = session;

    const [selectedUuid, setSelectedUuid] = useState('');
    const [selectedApi, setSelectedApi] = useState<ApiEndpointDef>(DEFAULT_SELECTED_ENDPOINT);
    const [customMethod, setCustomMethod] = useState<HttpMethod>(DEFAULT_SELECTED_ENDPOINT.method);
    const [customPath, setCustomPath] = useState<string>(DEFAULT_SELECTED_ENDPOINT.path);
    const [requestBody, setRequestBody] = useState<string>(DEFAULT_SELECTED_ENDPOINT.defaultBody || '');
    const [lastResponse, setLastResponse] = useState<string>(
        '// Kết quả JSON từ Pexip sẽ hiển thị ở đây...'
    );
    const [loading, setLoading] = useState(false);
    const [connectError, setConnectError] = useState<string | null>(null);
    const [roomActionBusy, setRoomActionBusy] = useState(false);
    const [isEndingConference, setIsEndingConference] = useState(false);
    const isEndingConferenceRef = useRef(false);
    const endDisconnectResolverRef = useRef<(() => void) | null>(null);
    const [drawerBusy, setDrawerBusy] = useState(false);
    const [opsToolbarBusy, setOpsToolbarBusy] = useState(false);
    const [showInviteModal, setShowInviteModal] = useState(false);
    const [showDevStudio, setShowDevStudio] = useState(false);
    const [showConnEditor, setShowConnEditor] = useState(false);

    const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('participants');
    const [opsTabMounted, setOpsTabMounted] = useState(false);
    const [workspaceMode, setWorkspaceMode] = useState<'list' | 'balanced' | 'stage'>('balanced');
    const [stageHeight, setStageHeight] = useState<number | null>(null);
    const stageHeightRef = useRef<number | null>(null);
    const heroStageRef = useRef<HTMLElement | null>(null);
    const stageResizeCleanupRef = useRef<(() => void) | null>(null);
    const [desktopRightOpen, setDesktopRightOpen] = useState<boolean>(
        Boolean(initialConferenceAlias.trim())
    );
    const [compactRightOpen, setCompactRightOpen] = useState<boolean>(false);
    const { isCompactViewport } = useViewportTier();
    const effectiveRightOpen = isCompactViewport ? compactRightOpen : desktopRightOpen;

    useEffect(() => {
        return () => {
            stageResizeCleanupRef.current?.();
            stageResizeCleanupRef.current = null;
        };
    }, []);

    useEffect(() => {
        if (!isCompactViewport || !compactRightOpen) return;
        window.dispatchEvent(new CustomEvent<'left' | 'right'>('ops:compact-drawer-open', { detail: 'right' }));
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setCompactRightOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [compactRightOpen, isCompactViewport]);

    useEffect(() => {
        if (!isCompactViewport) return;
        const onOtherDrawerOpen = (e: Event) => {
            if ((e as CustomEvent<'left' | 'right'>).detail === 'left') {
                setCompactRightOpen(false);
            }
        };
        window.addEventListener('ops:compact-drawer-open', onOtherDrawerOpen);
        return () => window.removeEventListener('ops:compact-drawer-open', onOtherDrawerOpen);
    }, [isCompactViewport]);
    const [pickedStandbyLayout, setPickedStandbyLayout] = useState<string | null>(null);
    const pendingStandbyLayoutRef = useRef<string | null>(null);
    const [draftNode, setDraftNode] = useState(initialNodeAddress);
    const [draftAlias, setDraftAlias] = useState(initialConferenceAlias);
    const [draftDisplayName, setDraftDisplayName] = useState(initialDisplayName);
    const [draftPin, setDraftPin] = useState(initialPin);
    const pendingDraftReconnectRef = useRef(false);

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
    const didAutoConnectRef = useRef(false);

    useEffect(() => {
        pinnedSlotMapRef.current = pinnedSlotMap;
    }, [pinnedSlotMap]);

    useEffect(() => {
        participantsRef.current = participants;
    }, [participants]);

    useEffect(() => {
        snapshotRef.current = snapshot;
    }, [snapshot]);

    const qos = useRoomQosPolling({
        token,
        isActive,
        backendOnline,
        mgmtNode,
        mgmtUser,
        mgmtPass,
        participantsRef,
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
    const participantCount = participants.length;

    useEffect(() => {
        if (!conferenceAlias) return;
        setSpeakerBackendTarget(conferenceAlias, isRecordingActive && backendConfId ? backendConfId : null);
        return () => {
            setSpeakerBackendTarget(conferenceAlias, null);
        };
    }, [conferenceAlias, isRecordingActive, backendConfId]);

    const matchedClusterRoom = useMemo(() => {
        const normAlias = conferenceAlias.trim().toLowerCase();
        if (!normAlias) return null;
        return (
            availableRooms.find(
                (r) =>
                    r.primaryAlias.trim().toLowerCase() === normAlias ||
                    r.aliases.some((a) => a.trim().toLowerCase() === normAlias)
            ) ?? null
        );
    }, [availableRooms, conferenceAlias]);

    const isRoomActiveOnCluster = backendOnline
        ? Boolean(backendConf)
        : Boolean(matchedClusterRoom?.isActive);
    const isRoomActiveOnClusterRef = useRef(isRoomActiveOnCluster);
    useEffect(() => {
        isRoomActiveOnClusterRef.current = isRoomActiveOnCluster;
    }, [isRoomActiveOnCluster]);
    const resolvedRoomDefaultLayout =
        normalizePexipLayoutCode(
            backendConf?.layout || matchedClusterRoom?.defaultLayout || initialDefaultLayout
        ) || DEFAULT_STANDBY_LAYOUT;
    const standbyLayout = pickedStandbyLayout ?? resolvedRoomDefaultLayout;

    useEffect(() => {
        onSummaryChange(tabId, {
            alias: conferenceAlias.trim(),
            label: roomLabel || conferenceAlias.trim(),
            nodeAddress: resolvedNode,
            displayName: displayName.trim(),
            connected: isConnected,
            sseConnected,
            connecting: loading || reconnectingAttempt > 0 || (isConnected && !sseConnected),
            hasError: !isConnected && Boolean(connectError),
            role,
            layout: activeLayoutName,
            participantCount,
            raisedHandsCount,
        });
    }, [
        activeLayoutName,
        conferenceAlias,
        connectError,
        displayName,
        isConnected,
        loading,
        onSummaryChange,
        participantCount,
        raisedHandsCount,
        reconnectingAttempt,
        resolvedNode,
        role,
        roomLabel,
        sseConnected,
        tabId,
    ]);

    useEffect(() => {
        if (!disconnectNotice) return;
        const msg = `// [${disconnectNotice.at}] Tự động ngắt phiên: ${disconnectNotice.reason}`;
        queueMicrotask(() => setLastResponse(msg));
    }, [disconnectNotice]);

    const {
        status: liveMonitorStatus,
        startMonitor,
        stopAllMedia,
        syncLayoutOnce,
    } = liveMonitor;
    const { resetQos } = qos;

    useEffect(() => {
        if (!showDevStudio) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowDevStudio(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showDevStudio]);

    const handleRequestTokenRef = useRef<() => Promise<void>>(async () => undefined);
    const isConnectedRef = useRef(isConnected);
    const loadingRef = useRef(loading);
    useEffect(() => {
        isConnectedRef.current = isConnected;
        loadingRef.current = loading;
    }, [isConnected, loading]);

    useEffect(() => {
        if (!onRegisterHandle) return;
        onRegisterHandle(tabId, {
            disconnectAndRelease: async () => {
                await stopAllMedia();
                await releaseToken();
            },
            stopMonitorOnly: async () => {
                await stopAllMedia();
            },
            connectNow: () => {
                if (!isConnectedRef.current && !loadingRef.current) {
                    void handleRequestTokenRef.current();
                }
            },
            setExternalLog: (text: string) => setLastResponse(text),
            openDevStudio: () => setShowDevStudio(true),
        });
        return () => onRegisterHandle(tabId, null);
    }, [onRegisterHandle, releaseToken, stopAllMedia, tabId]);

    const syncCalledEndpoint = useCallback(
        (method: HttpMethod, calledPath: string, calledBody?: string) => {
            const matched = findMatchingEndpoint(method, calledPath);
            if (matched) setSelectedApi(matched);
            setCustomMethod(method);
            setCustomPath(calledPath);
            if (calledBody !== undefined) setRequestBody(calledBody);
            else if (method === 'GET' || method === 'DELETE') setRequestBody('');

            const uuidMatch = calledPath.match(/^participants\/([^/]+)\//);
            if (uuidMatch?.[1] && uuidMatch[1] !== '{uuid}') {
                setSelectedUuid(decodeURIComponent(uuidMatch[1]));
            }
        },
        []
    );

    const pinning = usePinningController({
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
        syncCalledEndpoint,
        setLastResponse,
    });

    const commands = useRoomCommands({
        token,
        sseConnected,
        conferenceAlias,
        resolvedNode,
        currentView,
        selectedUuid,
        breakoutUuid,
        mgmtNode,
        mgmtUser,
        mgmtPass,
        snapshotRef,
        pinnedSlotMapRef,
        participantsRef,
        lastKnownLayoutRef: pinning.lastKnownLayoutRef,
        setToken,
        setPinnedSlotMap,
        setLoading,
        setLastResponse,
        setDragNotice: pinning.setDragNotice,
        syncCalledEndpoint,
        applyLayoutUpdate,
        patchParticipantLocal,
        refreshParticipants,
        syncReflowPinningForLayout: pinning.syncReflowPinningForLayout,
    });

    const { setDragNotice, handleReorderSlot, isReordering } = pinning;
    const { runEndpoint, handleDialOut, handleApplyPreset, handleBatchAction } = commands;
    const canControlSlots = Boolean(token) && role === 'HOST' && !isEndingConference;

    const {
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
    } = useRoomDialingState({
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
    });

    const ticketFetchedForAliasRef = useRef<string>('');
    const manualDisconnectRef = useRef<boolean>(false);
    const autoConnectAttemptedRef = useRef<string>('');

    const handleRequestToken = useCallback(async () => {
        if (isEndingConferenceRef.current) return;
        manualDisconnectRef.current = false;
        setLoading(true);
        setConnectError(null);
        try {
            await stopAllMedia();
            let targetPin = pin;
            let targetNode = nodeAddress;
            const trimmedAlias = conferenceAlias.trim();
            const alreadyFetchedTicket = ticketFetchedForAliasRef.current === trimmedAlias;
            const needsTicket =
                backendOnline &&
                Boolean(trimmedAlias) &&
                (!targetNode.trim() || (!targetPin.trim() && !alreadyFetchedTicket));
            if (needsTicket) {
                ticketFetchedForAliasRef.current = trimmedAlias;
                const ticket = await opsApi
                    .monitorTicket(trimmedAlias, 'host')
                    .catch(() => null);
                if (ticket) {
                    if (ticket.pin && !targetPin.trim()) {
                        targetPin = ticket.pin;
                        setPin(ticket.pin);
                    }
                    if (ticket.nodeIp && !targetNode.trim()) {
                        targetNode = ticket.nodeIp;
                        setNodeAddress(ticket.nodeIp);
                    }
                }
            }
            const json = await requestToken(displayName, targetPin, false, targetNode);
            setLastResponse(JSON.stringify(json, null, 2));
            if (json && json.status === 'success') {
                setShowConnEditor(false);
                if (backendOnline && conferenceAlias.trim()) {
                    void opsApi.startConference(conferenceAlias.trim()).catch(() => undefined);
                }
            } else {
                const reason =
                    typeof json?.result === 'string'
                        ? json.result
                        : typeof json?.message === 'string'
                            ? json.message
                            : 'Không thể kết nối vào phòng họp Pexip';
                setConnectError(reason);
            }
        } catch (err: unknown) {
            const msg = getErrorMessage(err);
            setLastResponse(`Error: ${msg}`);
            setConnectError(msg);
        } finally {
            setLoading(false);
        }
    }, [backendOnline, conferenceAlias, displayName, nodeAddress, pin, requestToken, stopAllMedia]);

    useEffect(() => {
        handleRequestTokenRef.current = handleRequestToken;
    }, [handleRequestToken]);

    useEffect(() => {
        if (!isConnected || role !== 'HOST') return;
        const queuedLayout = pendingStandbyLayoutRef.current;
        if (!queuedLayout) return;
        pendingStandbyLayoutRef.current = null;
        commands.handleQuickLayout(queuedLayout);
    }, [commands, isConnected, role]);

    const handleSelectStandbyLayout = useCallback((layout: string) => {
        setPickedStandbyLayout(layout);
        pendingStandbyLayoutRef.current = layout;
    }, []);

    useEffect(() => {
        if (!autoConnect || didAutoConnectRef.current) return;
        didAutoConnectRef.current = true;
        if ((!backendOnline && !nodeAddress.trim()) || !conferenceAlias.trim() || !displayName.trim()) {
            return;
        }
        queueMicrotask(() => {
            void handleRequestToken();
        });
    }, [autoConnect, backendOnline, conferenceAlias, displayName, handleRequestToken, nodeAddress]);

    useEffect(() => {
        if (disconnectNotice) {
            manualDisconnectRef.current = true;
        }
    }, [disconnectNotice]);

    // Tự động kết nối ngay khi phòng đã bật trên cụm (khi load trang, bấm sidebar trái, hoặc chuyển tab)
    useEffect(() => {
        const trimmedAlias = conferenceAlias.trim();
        if (!isActive || !isRoomActiveOnCluster) {
            autoConnectAttemptedRef.current = '';
            if (!isActive) manualDisconnectRef.current = false;
            return;
        }
        if (!isStandby || loading || manualDisconnectRef.current || isEndingConference) return;
        if ((!backendOnline && !nodeAddress.trim()) || !trimmedAlias || !displayName.trim()) {
            return;
        }
        if (autoConnectAttemptedRef.current === trimmedAlias) return;
        autoConnectAttemptedRef.current = trimmedAlias;
        queueMicrotask(() => {
            void handleRequestToken();
        });
    }, [
        backendOnline,
        conferenceAlias,
        displayName,
        handleRequestToken,
        isActive,
        isEndingConference,
        isRoomActiveOnCluster,
        isStandby,
        loading,
        nodeAddress,
    ]);

    const handleReleaseToken = useCallback(async () => {
        manualDisconnectRef.current = true;
        await stopAllMedia();
        resetQos();
        syncCalledEndpoint('POST', 'release_token', '');
        await releaseToken();
        setLastResponse('// Token released.');
    }, [releaseToken, resetQos, stopAllMedia, syncCalledEndpoint]);

    const handleRequestTokenClick = useCallback(() => {
        void handleRequestToken();
    }, [handleRequestToken]);

    const handleReleaseTokenClick = useCallback(() => {
        void handleReleaseToken();
    }, [handleReleaseToken]);

    const handleSelectEndpoint = useCallback((ep: ApiEndpointDef) => {
        setSelectedApi(ep);
        setCustomMethod(ep.method);
        setCustomPath(ep.path);
        setRequestBody(ep.defaultBody || '');
    }, []);

    const handleExecuteEndpoint = useCallback(() => {
        void runEndpoint(customMethod, customPath, requestBody, { trackLoading: true });
    }, [customMethod, customPath, requestBody, runEndpoint]);

    const handleStartRecording = useCallback(async () => {
        setRoomActionBusy(true);
        try {
            const targetId = backendConfId ?? conferenceAlias.trim();
            await opsApi.startRecording(targetId, snapshotRef.current?.layout || currentView);
            setDragNotice({
                tone: 'info',
                text: 'Đã gửi lệnh ghi hình Dual-Stream tới máy chủ Recording...',
            });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi bật ghi hình: ${getErrorMessage(err)}` });
        } finally {
            setRoomActionBusy(false);
        }
    }, [backendConfId, conferenceAlias, currentView, setDragNotice]);

    const handleStopRecording = useCallback(async () => {
        setRoomActionBusy(true);
        try {
            const targetId = backendConfId ?? conferenceAlias.trim();
            await opsApi.stopRecording(targetId, snapshotRef.current?.layout || currentView);
            setDragNotice({
                tone: 'info',
                text: 'Đã dừng ghi hình Dual-Stream — máy chủ Recording đang chốt file MP4.',
            });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi dừng ghi hình: ${getErrorMessage(err)}` });
        } finally {
            setRoomActionBusy(false);
        }
    }, [backendConfId, conferenceAlias, currentView, setDragNotice]);

    useEffect(() => {
        if (!isEndingConference) return;
        const pexipDisconnected = Boolean(disconnectNotice) || !token;
        const clusterInactive = !backendOnline || !isRoomActiveOnCluster;
        if (pexipDisconnected && clusterInactive) {
            endDisconnectResolverRef.current?.();
            endDisconnectResolverRef.current = null;
        }
    }, [backendOnline, disconnectNotice, isEndingConference, isRoomActiveOnCluster, token]);

    const handleEndConference = useCallback(async () => {
        if (isEndingConferenceRef.current) return;
        manualDisconnectRef.current = true;
        suppressAutoReconnect();
        isEndingConferenceRef.current = true;
        setIsEndingConference(true);
        setRoomActionBusy(true);
        setShowInviteModal(false);
        setShowDevStudio(false);
        setShowConnEditor(false);
        const waitForDisconnect =
            (sseConnected && isConnectedRef.current) || (backendOnline && isRoomActiveOnCluster)
                ? new Promise<void>((resolve) => {
                      const timer = window.setTimeout(() => {
                          endDisconnectResolverRef.current = null;
                          resolve();
                      }, 15000);
                      endDisconnectResolverRef.current = () => {
                          window.clearTimeout(timer);
                          endDisconnectResolverRef.current = null;
                          resolve();
                      };
                  })
                : Promise.resolve();
        try {
            if (backendOnline) {
                const targetId = backendConfId ?? conferenceAlias.trim();
                await opsApi.endConference(targetId);
            } else {
                await runEndpoint('POST', 'disconnect', '{}');
            }
            // Đợi Pexip phát sự kiện SSE disconnect ("Conference terminated by an administrator")
            await waitForDisconnect;
            const stopMediaPromise = stopAllMedia();
            resetQos();
            const releasePromise = isConnectedRef.current ? releaseToken() : Promise.resolve();
            if (isConnectedRef.current) setToken('');
            clearDisconnectNotice();
            await Promise.allSettled([stopMediaPromise, releasePromise]);
            setDragNotice({ tone: 'info', text: `Đã kết thúc phòng họp ${conferenceAlias}.` });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi kết thúc phòng: ${getErrorMessage(err)}` });
        } finally {
            endDisconnectResolverRef.current?.();
            endDisconnectResolverRef.current = null;
            isEndingConferenceRef.current = false;
            setIsEndingConference(false);
            setRoomActionBusy(false);
        }
    }, [
        backendConfId,
        backendOnline,
        clearDisconnectNotice,
        conferenceAlias,
        isRoomActiveOnCluster,
        releaseToken,
        resetQos,
        runEndpoint,
        setDragNotice,
        setToken,
        sseConnected,
        stopAllMedia,
        suppressAutoReconnect,
    ]);

    const handleStartTemplateFromDrawer = useCallback(
        (templateId: string) => {
            setDrawerBusy(true);
            void opsApi
                .startTemplate(templateId)
                .then(() => {
                    setDragNotice({ tone: 'info', text: 'Đã khởi chạy mẫu cuộc họp thành công.' });
                })
                .catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi chạy mẫu: ${getErrorMessage(err)}` });
                })
                .finally(() => setDrawerBusy(false));
        },
        [setDragNotice]
    );

    const handleOpenInvite = useCallback(() => setShowInviteModal(true), []);
    const handleCloseInvite = useCallback(() => setShowInviteModal(false), []);
    const handleFocusParticipantsSearch = useCallback(() => {
        setWorkbenchTab('participants');
    }, []);

    useRoomShortcuts({
        isActive,
        isConnected,
        role,
        backendOnline,
        opsParticipants,
        onOpenInvite: handleOpenInvite,
        onFocusParticipantsSearch: handleFocusParticipantsSearch,
        onReconnectDropped: handleReconnectParticipants,
    });

    const syncedSessionUuid = useAutoMcuProbe({
        isActive,
        isConnected,
        selfUuid,
        sseConnected,
        sseSynced: syncState.status === 'synced',
        participantsCount: participants.length,
        pinnedSlotCount: Object.keys(pinnedSlotMap).length,
        liveMonitorStatus,
        syncLayoutOnce,
        markMcuSyncFinished,
        setDragNotice,
    });

    const handleSyncMcuLayout = useCallback(async () => {
        setDragNotice({
            tone: 'info',
            text: 'Đang lấy thứ tự vị trí slot từ MCU (~1s)...',
        });
        const result = await syncLayoutOnce();
        markMcuSyncFinished();
        const latestParticipants = participantsRef.current;
        const allVideoMuted =
            latestParticipants.length > 0 &&
            latestParticipants.every((p) => Boolean(p.is_video_muted));
        if (!result.ok && allVideoMuted) {
            setDragNotice({
                tone: 'info',
                text: 'Các điểm cầu trong phòng đang tắt camera — đang hiển thị vị trí theo danh sách điểm cầu.',
            });
            return;
        }
        setDragNotice({
            tone: result.ok ? 'info' : 'error',
            text: result.message,
        });
    }, [markMcuSyncFinished, setDragNotice, syncLayoutOnce]);

    const handleSyncMcuLayoutClick = useCallback(() => {
        void handleSyncMcuLayout();
    }, [handleSyncMcuLayout]);

    const handleStartLiveMonitorFromStage = useCallback(() => {
        if (isCompactViewport) setCompactRightOpen(true);
        else setDesktopRightOpen(true);
        void startMonitor();
    }, [isCompactViewport, startMonitor]);

    const handleStartRecordingClick = useCallback(() => {
        void handleStartRecording();
    }, [handleStartRecording]);
    const handleStopRecordingClick = useCallback(() => {
        void handleStopRecording();
    }, [handleStopRecording]);
    const handleEndConferenceClick = useCallback(() => {
        void handleEndConference();
    }, [handleEndConference]);
    const handleToggleRightPanel = useCallback(() => {
        if (isCompactViewport) {
            setCompactRightOpen((v) => !v);
        } else {
            setDesktopRightOpen((v) => !v);
        }
    }, [isCompactViewport]);
    const handleToggleConnEditor = useCallback(() => {
        if (!showConnEditor) {
            setDraftNode(nodeAddress);
            setDraftAlias(conferenceAlias);
            setDraftDisplayName(displayName);
            setDraftPin(pin);
        }
        setShowConnEditor((prev) => !prev);
    }, [conferenceAlias, displayName, nodeAddress, pin, showConnEditor]);

    const handleApplyPresetSafe = useCallback(
        (preset: Parameters<typeof handleApplyPreset>[0], dialContacts: boolean) => {
            setOpsToolbarBusy(true);
            void handleApplyPreset(preset, dialContacts)
                .catch(() => undefined)
                .finally(() => setOpsToolbarBusy(false));
        },
        [handleApplyPreset]
    );

    const handleDraftReconnectClick = useCallback(() => {
        const unchanged =
            nodeAddress === draftNode &&
            conferenceAlias === draftAlias &&
            displayName === draftDisplayName &&
            pin === draftPin;
        if (unchanged) {
            void handleRequestToken();
            return;
        }
        if (conferenceAlias !== draftAlias) {
            setPickedStandbyLayout(null);
            pendingStandbyLayoutRef.current = null;
        }
        setNodeAddress(draftNode);
        setConferenceAlias(draftAlias);
        setDisplayName(draftDisplayName);
        setPin(draftPin);
        pendingDraftReconnectRef.current = true;
    }, [
        conferenceAlias,
        displayName,
        draftAlias,
        draftDisplayName,
        draftNode,
        draftPin,
        handleRequestToken,
        nodeAddress,
        pin,
    ]);

    useEffect(() => {
        if (!pendingDraftReconnectRef.current) return;
        if (
            nodeAddress === draftNode &&
            conferenceAlias === draftAlias &&
            displayName === draftDisplayName &&
            pin === draftPin
        ) {
            pendingDraftReconnectRef.current = false;
            queueMicrotask(() => {
                void handleRequestToken();
            });
        }
    }, [
        conferenceAlias,
        displayName,
        draftAlias,
        draftDisplayName,
        draftNode,
        draftPin,
        handleRequestToken,
        nodeAddress,
        pin,
    ]);

    const roomStripBusy = roomActionBusy || isEndingConference;
    const participantsBusy =
        participantsActionBusy || isEndingConference || Boolean(commands.batchProgress);
    const isLiveMonitorActive =
        liveMonitor.status === 'live' || liveMonitor.status === 'connecting';
    const isWaitingInitialLayoutSync =
        Boolean(token) &&
        Boolean(selfUuid) &&
        participants.length > 1 &&
        Object.keys(pinnedSlotMap).length === 0 &&
        liveMonitorStatus === 'idle' &&
        syncedSessionUuid !== selfUuid;
    const isLayoutSyncing = liveMonitor.isSyncingLayout || isWaitingInitialLayoutSync;

    const effectiveDragDialOver = isDragDialOver && canControlSlots && isActive;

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
        [
            activeTabId,
            allTabs,
            closingTabIds,
            liveSseCount,
            onAddRoomTab,
            onCloseRoomTab,
            onSelectRoomTab,
            tabSummaries,
        ]
    );

    const standbyCustomLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );

    useEffect(() => {
        if (isStandby && backendOnline) {
            void syncCustomLayoutsFromBackend();
            if (standbyLayout) ensureCustomLayoutSynced(standbyLayout);
        }
    }, [backendOnline, isStandby, standbyLayout]);

    const quickLayouts = useMemo(() => {
        void standbyCustomLayoutsVersion;
        if (availableLayouts.length > 0) return availableLayouts;
        return getSelectableLayoutOptions(standbyLayout);
    }, [availableLayouts, standbyCustomLayoutsVersion, standbyLayout]);

    const currentLayoutValue = isConnected ? snapshot?.layout || currentView : standbyLayout;
    const standbyGeometry = useMemo(() => {
        void standbyCustomLayoutsVersion;
        return resolveLayoutGeometry(standbyLayout, layoutGeometries, 0) ?? activeGeometry;
    }, [activeGeometry, layoutGeometries, standbyCustomLayoutsVersion, standbyLayout]);
    const standbySnapshot = useMemo<RoomSlotsSnapshot | null>(() => {
        if (!isStandby) return null;
        const totalSlots = Math.max(1, standbyGeometry.maxSlots || 2);
        const mainSlotCount = Math.min(totalSlots, getMainSlotCount(standbyLayout));
        const emptySlots = Array.from({ length: totalSlots }, (_, idx) => idx);
        return {
            room: conferenceAlias.trim(),
            layout: standbyLayout,
            total_slots: totalSlots,
            main_slot_count: mainSlotCount,
            active_slots: [],
            main_slots: [],
            pip_slots: [],
            empty_slots: emptySlots,
            queued_spotlight_uuids: [],
        };
    }, [conferenceAlias, isStandby, standbyGeometry.maxSlots, standbyLayout]);

    const effectiveStageSnapshot = isConnected ? snapshot : standbySnapshot;
    const effectiveStageGeometry = isConnected ? activeGeometry : standbyGeometry;

    const stageLayoutPickerSlot = useMemo(
        () =>
            canControlSlots || isStandby ? (
                <SmartLayoutPicker
                    busy={isConnected ? roomStripBusy : loading}
                    currentLayout={currentLayoutValue}
                    quickLayouts={quickLayouts}
                    layoutGeometries={layoutGeometries}
                    onSelectLayout={
                        isConnected ? commands.handleQuickLayout : handleSelectStandbyLayout
                    }
                    align="left"
                    size="xs"
                />
            ) : undefined,
        [
            canControlSlots,
            commands.handleQuickLayout,
            currentLayoutValue,
            handleSelectStandbyLayout,
            isConnected,
            isStandby,
            layoutGeometries,
            loading,
            quickLayouts,
            roomStripBusy,
        ]
    );

    const handleStartResizeStage = useCallback(
        (e: ReactPointerEvent<HTMLDivElement>) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            stageResizeCleanupRef.current?.();
            const startY = e.clientY;
            const zoom = getCurrentUiZoom();
            const measuredH = heroStageRef.current
                ? Math.round(heroStageRef.current.getBoundingClientRect().height / zoom)
                : null;
            const startH =
                measuredH && measuredH > 0
                    ? measuredH
                    : (stageHeightRef.current ?? STAGE_RESIZE_BOUNDS.defaultHeight);
            stageHeightRef.current = startH;
            document.body.style.cursor = 'row-resize';
            document.body.style.userSelect = 'none';

            const onMove = (ev: PointerEvent) => {
                const deltaY = (ev.clientY - startY) / zoom;
                const nextH = Math.max(
                    STAGE_RESIZE_BOUNDS.minHeight,
                    Math.min(STAGE_RESIZE_BOUNDS.maxHeight, Math.round(startH + deltaY))
                );
                stageHeightRef.current = nextH;
                setStageHeight(nextH);
            };
            const finish = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', finish);
                window.removeEventListener('pointercancel', finish);
                window.removeEventListener('blur', finish);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                stageResizeCleanupRef.current = null;
            };
            stageResizeCleanupRef.current = finish;
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', finish);
            window.addEventListener('pointercancel', finish);
            window.addEventListener('blur', finish);
        },
        []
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
                rightPanelOpen={effectiveRightOpen}
                workspaceMode={workspaceMode}
                liveMonitorStatus={liveMonitor.status}
                onOpenInvite={handleOpenInvite}
                onToggleLock={commands.handleToggleLock}
                onToggleMuteGuests={commands.handleToggleMuteGuests}
                onStartRecording={handleStartRecordingClick}
                onStopRecording={handleStopRecordingClick}
                onEndConference={handleEndConferenceClick}
                onToggleRightPanel={handleToggleRightPanel}
                onChangeWorkspaceMode={setWorkspaceMode}
                onEditConnection={handleToggleConnEditor}
                onStartRoom={handleRequestTokenClick}
            />

            {(isConnected || isStandby) && showConnEditor && (
                <RoomConnectionEditorBanner
                    draftNode={draftNode}
                    setDraftNode={setDraftNode}
                    draftAlias={draftAlias}
                    setDraftAlias={setDraftAlias}
                    draftDisplayName={draftDisplayName}
                    setDraftDisplayName={setDraftDisplayName}
                    draftPin={draftPin}
                    setDraftPin={setDraftPin}
                    connectedNode={connectedNode}
                    selfUuid={selfUuid}
                    role={role}
                    sseConnected={sseConnected}
                    loading={loading}
                    mgmtNode={mgmtNode}
                    nodeHealthResults={nodeHealthResults}
                    checkingHealth={checkingHealth}
                    onCheckHealth={onCheckHealth}
                    onRequestToken={handleDraftReconnectClick}
                    onToggleSSE={toggleSSE}
                    onResyncSSE={resyncSSE}
                    onReleaseToken={handleReleaseTokenClick}
                    onClose={() => setShowConnEditor(false)}
                />
            )}

            <div
                className={`cockpit-room-grid relative${!effectiveRightOpen || isCompactViewport ? ' cockpit-room-grid--solo' : ''}`}
            >
                {isEndingConference && (
                    <div
                        className="absolute inset-0 z-[950] flex items-center justify-center bg-slate-900/45"
                        role="status"
                        aria-live="polite"
                        aria-busy="true"
                    >
                        <div className="flex items-center gap-2.5 px-4 py-2.5 bg-[var(--surface-panel)] border border-[var(--border-strong)] shadow-[var(--shadow-popover)] text-[var(--text-primary)] text-[12.5px] font-semibold">
                            <Loader2 size={15} className="animate-spin text-[var(--accent-danger)]" />
                            <span>Đang kết thúc phòng họp {roomLabel || conferenceAlias}...</span>
                        </div>
                    </div>
                )}
                {!isConnected && !isStandby ? (
                    <RoomDisconnectedConnectView
                        draftNode={draftNode}
                        setDraftNode={setDraftNode}
                        draftAlias={draftAlias}
                        setDraftAlias={setDraftAlias}
                        draftDisplayName={draftDisplayName}
                        setDraftDisplayName={setDraftDisplayName}
                        draftPin={draftPin}
                        setDraftPin={setDraftPin}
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
                        connectError={connectError}
                        onDismissConnectError={() => setConnectError(null)}
                        disconnectNotice={disconnectNotice}
                        onDismissDisconnectNotice={clearDisconnectNotice}
                        onCheckHealth={onCheckHealth}
                        onRequestToken={handleDraftReconnectClick}
                        onToggleSSE={toggleSSE}
                        onResyncSSE={resyncSSE}
                        onReleaseToken={handleReleaseTokenClick}
                    />
                ) : (
                    <div
                        className={`cockpit-center relative ${effectiveDragDialOver
                            ? 'outline-2 outline-dashed outline-[var(--accent-primary)] -outline-offset-4 bg-[var(--surface-hover-drop)]'
                            : ''
                            }`}
                        data-testid="room-drop-zone"
                        onDragEnter={handleCenterDragEnter}
                        onDragOver={handleCenterDragOver}
                        onDragLeave={handleCenterDragLeave}
                        onDrop={handleCenterDrop}
                    >
                        {effectiveDragDialOver && (
                            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-[800] pointer-events-none flex items-center justify-center gap-2 px-4 py-2 bg-[var(--surface-panel)] border-[1.5px] border-dashed border-[var(--accent-primary)] text-[var(--text-accent)] text-[12.5px] font-semibold shadow-[var(--shadow-popover)] whitespace-nowrap">
                                <PhoneOutgoing size={14} className="text-[var(--text-accent)]" />
                                <span>
                                    Thả điểm cầu vào đây để gọi mời ngay vào phòng{' '}
                                    <strong>{roomLabel || conferenceAlias}</strong>
                                </span>
                            </div>
                        )}

                        {isConnected && (
                            <RaisedHandsQueue
                                participants={participants}
                                canControl={canControlSlots}
                                busy={participantsBusy}
                                onGrantFloor={commands.handleGrantFloor}
                                onLowerHand={commands.handleLowerHand}
                                onLowerAllHands={commands.handleLowerAllHands}
                            />
                        )}

                        <section
                            ref={heroStageRef}
                            className={`ops-panel pt-1.5 px-2 pb-2 min-w-0 shrink-0 overflow-hidden ${workspaceMode === 'stage'
                                ? 'flex-1 min-h-0 flex flex-col'
                                : workspaceMode === 'balanced' && stageHeight !== null
                                    ? 'flex flex-col'
                                    : ''
                                }`}
                            style={
                                workspaceMode === 'balanced' && stageHeight !== null
                                    ? { height: stageHeight }
                                    : undefined
                            }
                        >
                            <SlotStageView
                                snapshot={effectiveStageSnapshot}
                                geometry={effectiveStageGeometry}
                                compact={workspaceMode === 'list'}
                                expanded={workspaceMode === 'stage' || (workspaceMode === 'balanced' && stageHeight !== null)}
                                canControl={canControlSlots}
                                isSyncing={isConnected && (pinning.isReordering || isLayoutSyncing)}
                                isLayoutSyncing={isConnected && isLayoutSyncing}
                                isSyncingMcu={isConnected && liveMonitor.isSyncingLayout}
                                dragNotice={isConnected ? pinning.dragNotice : null}
                                overflowParticipants={overflowParticipants}
                                liveMonitorActive={isConnected && isLiveMonitorActive}
                                layoutPickerSlot={stageLayoutPickerSlot}
                                onSyncMcuLayout={isConnected ? handleSyncMcuLayoutClick : undefined}
                                onStartLiveMonitor={
                                    isConnected ? handleStartLiveMonitorFromStage : undefined
                                }
                                onSwitchLayout={
                                    isConnected
                                        ? commands.handleQuickLayout
                                        : handleSelectStandbyLayout
                                }
                                onReorderSlot={isConnected ? pinning.handleReorderSlot : undefined}
                                onDialToSlot={isConnected ? handleDialToSlot : undefined}
                                onUnpinSlot={isConnected ? pinning.handleUnpinSlot : undefined}
                                onClearSpotlights={
                                    isConnected ? pinning.handleClearSpotlights : undefined
                                }
                                onDismissNotice={
                                    isConnected ? pinning.dismissDragNotice : undefined
                                }
                            />
                        </section>

                        {workspaceMode !== 'stage' && (
                            <>
                                {workspaceMode === 'balanced' && (
                                    <div
                                        className="ops-row-resizer ops-row-resizer--grip"
                                        role="separator"
                                        aria-orientation="horizontal"
                                        aria-label="Kéo để thay đổi chiều cao sân khấu và danh sách Điểm cầu"
                                        title="Kéo để đổi chiều cao Sân khấu / Điểm cầu (Nháy đúp để khôi phục mặc định)"
                                        onPointerDown={handleStartResizeStage}
                                        onDoubleClick={() => {
                                            stageHeightRef.current = null;
                                            setStageHeight(null);
                                        }}
                                    />
                                )}
                                <section className="ops-panel min-w-0 flex flex-col shrink-0 flex-1 min-h-[180px] overflow-hidden">
                                    <div className="ops-workbench-tabs" role="tablist">
                                        <button
                                            type="button"
                                            role="tab"
                                            aria-selected={workbenchTab === 'participants'}
                                            onClick={() => setWorkbenchTab('participants')}
                                            className={`ops-workbench-tab${workbenchTab === 'participants' ? ' ops-workbench-tab--active' : ''}`}
                                        >
                                            <Users size={13} />
                                            <span>Điểm cầu</span>
                                            <span className="ops-badge ops-tabular">{visibleParticipants.length}</span>
                                            {disconnectedCount > 0 && (
                                                <span className="ops-badge ops-badge--red ops-tabular">
                                                    {disconnectedCount} ngắt
                                                </span>
                                            )}
                                        </button>

                                        {canControlSlots && (
                                            <button
                                                type="button"
                                                role="tab"
                                                aria-selected={workbenchTab === 'ops'}
                                                onClick={() => {
                                                    setOpsTabMounted(true);
                                                    setWorkbenchTab('ops');
                                                }}
                                                className={`ops-workbench-tab${workbenchTab === 'ops' ? ' ops-workbench-tab--active' : ''}`}
                                            >
                                                <SlidersHorizontal size={13} />
                                                <span>Banner · Đồng hồ · Chia sẻ</span>
                                                {qos.qosEnabled && (
                                                    <span className="ops-badge ops-badge--emerald">QoS</span>
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    <div
                                        className={`px-2 py-1.5 flex-1 min-h-0 flex flex-col ${
                                            workbenchTab === 'participants' ? 'overflow-hidden' : 'overflow-y-auto'
                                        }`}
                                    >
                                        {workbenchTab === 'participants' && (
                                            <ParticipantGroupPanel
                                                embedded
                                                participants={visibleParticipants}
                                                opsParticipants={visibleOpsParticipants}
                                                optimisticDialing={optimisticDialing}
                                                snapshot={snapshot}
                                                isTabActive={isActive}
                                                canControl={canControlSlots}
                                                busy={participantsBusy}
                                                batchProgress={commands.batchProgress}
                                                qosByUuid={qos.qosByUuid}
                                                availableRooms={availableRooms}
                                                currentAlias={conferenceAlias}
                                                onBatchAction={commands.handleBatchAction}
                                                onBatchTransfer={commands.handleBatchTransfer}
                                                onToggleSpotlight={commands.handleToggleSpotlight}
                                                onQuickPinSlot={isConnected ? pinning.handleReorderSlot : undefined}
                                                onCancelDialing={canControlSlots ? handleCancelDialing : undefined}
                                                onReconnectParticipants={
                                                    backendOnline && canControlSlots ? handleReconnectParticipants : undefined
                                                }
                                                onRemoveKeptParticipants={
                                                    backendOnline && canControlSlots ? handleRemoveKeptParticipants : undefined
                                                }
                                                onSetRoleParticipants={
                                                    backendOnline ? handleSetRoleParticipants : undefined
                                                }
                                            />
                                        )}

                                        {opsTabMounted && canControlSlots && (
                                            <div className={workbenchTab === 'ops' ? 'block' : 'hidden'}>
                                                <Suspense fallback={null}>
                                                    <LazyMeetingOpsToolbar
                                                        embedded
                                                        canControl={canControlSlots}
                                                        busy={opsToolbarBusy}
                                                        currentLayout={snapshot?.layout || currentView}
                                                        pinnedSlotMap={pinnedSlotMap}
                                                        conferenceStatus={conferenceStatus}
                                                        presenter={presenter}
                                                        qosEnabled={qos.qosEnabled}
                                                        qosLoading={qos.qosLoading}
                                                        hasMgmtAuth={qos.hasMgmtAuth}
                                                        onToggleQos={qos.toggleQos}
                                                        onSetBanner={commands.handleSetBanner}
                                                        onSetClock={commands.handleSetClock}
                                                        onGetClock={commands.handleGetClock}
                                                        onDialOut={commands.handleDialOut}
                                                        onToggleLock={commands.handleToggleLock}
                                                        onToggleMuteGuests={commands.handleToggleMuteGuests}
                                                        onToggleGuestsCanPresent={commands.handleToggleGuestsCanPresent}
                                                        onStopPresentation={commands.handleStopPresentation}
                                                        onApplyPreset={handleApplyPresetSafe}
                                                    />
                                                </Suspense>
                                            </div>
                                        )}
                                    </div>
                                </section>
                            </>
                        )}
                    </div>
                )}

                {effectiveRightOpen && (
                    <>
                        {isCompactViewport && (
                            <div
                                className="cockpit-drawer-backdrop"
                                onClick={() => setCompactRightOpen(false)}
                                aria-hidden="true"
                            />
                        )}
                        {!isCompactViewport && (
                            <div
                                className="cockpit-resizer"
                                role="separator"
                                aria-orientation="vertical"
                                aria-label="Kéo để thay đổi độ rộng cột bên phải"
                                title="Kéo để đổi độ rộng cột phải (Nháy đúp để khôi phục mặc định)"
                                onPointerDown={onResizeRightStart}
                                onDoubleClick={onResetRightWidth}
                            />
                        )}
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
                            connectedAliases={connectedAliases}
                            dialingAliases={dialingAliases}
                            disconnectedAliases={disconnectedAliases}
                            busy={drawerBusy}
                            onDialTarget={handleDialFromDrawer}
                            onCancelDialing={canControlSlots ? handleCancelDialing : undefined}
                            onStartTemplate={handleStartTemplateFromDrawer}
                        />
                    </>
                )}
            </div>

            {showInviteModal && (
                <Suspense fallback={null}>
                    <LazyInviteDialog
                        conferenceAlias={conferenceAlias}
                        connectedAliases={connectedAliases}
                        dialingAliases={dialingAliases}
                        backendOnline={backendOnline}
                        busy={drawerBusy}
                        onClose={handleCloseInvite}
                        onSubmit={handleInviteSubmit}
                    />
                </Suspense>
            )}

            {showDevStudio && (
                <DevStudioModal
                    roomTitle={roomLabel || conferenceAlias || 'Phiên hiện tại'}
                    participants={participants}
                    selectedUuid={selectedUuid}
                    setSelectedUuid={setSelectedUuid}
                    breakoutUuid={breakoutUuid}
                    setBreakoutUuid={setBreakoutUuid}
                    selectedApi={selectedApi}
                    onSelectEndpoint={handleSelectEndpoint}
                    customMethod={customMethod}
                    setCustomMethod={setCustomMethod}
                    customPath={customPath}
                    setCustomPath={setCustomPath}
                    requestBody={requestBody}
                    setRequestBody={setRequestBody}
                    lastResponse={lastResponse}
                    loading={loading}
                    mgmtNode={mgmtNode}
                    subscribeSseEvents={subscribeSseEvents}
                    getSseEventsSnapshot={getSseEventsSnapshot}
                    onExecuteEndpoint={handleExecuteEndpoint}
                    onClearSseEvents={clearSseEvents}
                    onClose={() => setShowDevStudio(false)}
                />
            )}
        </div>
    );
};

export const RoomWorkspace = memo(RoomWorkspaceInner);
