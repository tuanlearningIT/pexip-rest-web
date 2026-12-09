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
    type CSSProperties,
    type DragEvent,
    type FC,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { AlertCircle, PhoneOutgoing, SlidersHorizontal, Users, X } from 'lucide-react';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { DIAL_DRAG_MIME, isSameEndpointAlias, normalizeEndpointAlias } from '@contracts/constants';
import { getActiveDialDrag, hasActiveDialDrag, setActiveDialDrag } from '@/constants/dnd';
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
import { ConnectionBar } from '@/features/workspace/connection/ConnectionBar';
import { useAutoMcuProbe } from '@/features/workspace/hooks/useAutoMcuProbe';
import { usePinningController } from '@/features/workspace/hooks/usePinningController';
import { findMatchingEndpoint, useRoomCommands } from '@/features/workspace/hooks/useRoomCommands';
import { useRoomQosPolling } from '@/features/workspace/hooks/useRoomQosPolling';
import { useRoomShortcuts } from '@/features/workspace/hooks/useRoomShortcuts';
import { RoomCommandStrip } from '@/features/workspace/quick-bar/RoomCommandStrip';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { DevStudioModal } from './DevStudioModal';
import { RightStudioRail } from './RightStudioRail';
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
        const [drawerBusy, setDrawerBusy] = useState(false);
        const [participantsActionBusy, setParticipantsActionBusy] = useState(false);
        const [opsToolbarBusy, setOpsToolbarBusy] = useState(false);
        const [showInviteModal, setShowInviteModal] = useState(false);
        const [showDevStudio, setShowDevStudio] = useState(false);
        const [showConnEditor, setShowConnEditor] = useState(false);
        const [optimisticDialing, setOptimisticDialing] = useState<DialTarget[]>(() => []);
        const [cancellingAliases, setCancellingAliases] = useState<string[]>(() => []);
        const [optimisticCancelled, setOptimisticCancelled] = useState<OpsParticipant[]>(() => []);
        const optimisticDialingRef = useRef(optimisticDialing);
        const optimisticCancelledRef = useRef(optimisticCancelled);
        const dialTimersRef = useRef<Map<string, number>>(new Map());
        const cancelTimersRef = useRef<Map<string, number>>(new Map());
        const cancelledDialMapRef = useRef<Map<string, number>>(new Map());
        const cancelSentIdsRef = useRef<Set<string>>(new Set());

        useEffect(() => {
            optimisticDialingRef.current = optimisticDialing;
        }, [optimisticDialing]);

        useEffect(() => {
            optimisticCancelledRef.current = optimisticCancelled;
        }, [optimisticCancelled]);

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

        const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('participants');
        const [opsTabMounted, setOpsTabMounted] = useState(false);
        const [workspaceMode, setWorkspaceMode] = useState<'list' | 'balanced' | 'stage'>('balanced');
        const [stageHeight, setStageHeight] = useState<number | null>(null);
        const stageHeightRef = useRef<number | null>(null);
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
            const onKey = (e: KeyboardEvent) => {
                if (e.key === 'Escape') setCompactRightOpen(false);
            };
            window.addEventListener('keydown', onKey);
            return () => window.removeEventListener('keydown', onKey);
        }, [compactRightOpen, isCompactViewport]);
        const [pickedStandbyLayout, setPickedStandbyLayout] = useState<string | null>(null);
        const pendingStandbyLayoutRef = useRef<string | null>(null);
        const [isDragDialOver, setIsDragDialOver] = useState(false);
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

        useEffect(() => {
            onSummaryChange(tabId, {
                alias: conferenceAlias.trim(),
                label: roomLabel || conferenceAlias.trim(),
                nodeAddress: resolvedNode,
                displayName: displayName.trim(),
                connected: isConnected,
                sseConnected,
                connecting: loading || reconnectingAttempt > 0 || (isConnected && !sseConnected),
                hasError: !isConnected && Boolean(disconnectNotice),
                role,
                layout: activeLayoutName,
                participantCount,
                raisedHandsCount,
            });
        }, [
            activeLayoutName,
            conferenceAlias,
            disconnectNotice,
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
            refreshParticipants,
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
        const opsParticipantsRef = useRef(opsParticipants);
        useEffect(() => {
            opsParticipantsRef.current = opsParticipants;
        }, [opsParticipants]);

        const ticketFetchedForAliasRef = useRef<string>('');
        const manualDisconnectRef = useRef<boolean>(false);
        const autoConnectAttemptedRef = useRef<string>('');

        const handleRequestToken = useCallback(async () => {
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
                    if (backendOnline && conferenceAlias.trim() && !isRoomActiveOnClusterRef.current) {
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

        // Tự động kết nối ngay khi phòng đã bật trên cụm (khi load trang, bấm sidebar trái, hoặc chuyển tab)
        useEffect(() => {
            const trimmedAlias = conferenceAlias.trim();
            if (!isActive || !isRoomActiveOnCluster) {
                autoConnectAttemptedRef.current = '';
                if (!isActive) manualDisconnectRef.current = false;
                return;
            }
            if (!isStandby || loading || manualDisconnectRef.current) return;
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

        const handleEndConference = useCallback(async () => {
            setRoomActionBusy(true);
            try {
                if (backendOnline) {
                    const targetId = backendConfId ?? conferenceAlias.trim();
                    await opsApi.endConference(targetId);
                } else {
                    await runEndpoint('POST', 'disconnect', '{}');
                }
                const stopMediaPromise = stopAllMedia();
                const releasePromise = releaseToken();
                resetQos();
                setToken('');
                setDragNotice({ tone: 'info', text: `Đã kết thúc phòng họp ${conferenceAlias}.` });
                await Promise.allSettled([stopMediaPromise, releasePromise]);
            } catch (err) {
                setDragNotice({ tone: 'error', text: `Lỗi kết thúc phòng: ${getErrorMessage(err)}` });
            } finally {
                setRoomActionBusy(false);
            }
        }, [backendConfId, backendOnline, conferenceAlias, releaseToken, resetQos, runEndpoint, setDragNotice, setToken, stopAllMedia]);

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
                    // Sau 10s bàn giao hoàn toàn cho trạng thái realtime từ Pexip SSE / Backend WS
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
            [
                backendConfId,
                backendOnline,
                conferenceAlias,
                handleDialOut,
                setDragNotice,
            ]
        );

        const pendingSlotPinsRef = useRef<Array<{ alias: string; slotIndex: number; expiresAt: number }>>([]);

        useEffect(() => {
            pendingSlotPinsRef.current = [];
        }, [conferenceAlias, isConnected]);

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
            [backendOnline, conferenceAlias, handleBatchAction, setDragNotice]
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
            [handleInviteSubmit, handleReorderSlot, setDragNotice]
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

        const canControlSlots = Boolean(token) && role === 'HOST';

        useEffect(() => {
            const clearDragState = () => {
                setIsDragDialOver(false);
            };
            window.addEventListener('dragend', clearDragState);
            return () => window.removeEventListener('dragend', clearDragState);
        }, []);

        const handleCenterDragEnter = useCallback(
            (e: DragEvent<HTMLDivElement>) => {
                const isDial =
                    hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
                if (!canControlSlots || !isDial) {
                    return;
                }
                e.preventDefault();
                setIsDragDialOver(true);
            },
            [canControlSlots]
        );

        const handleCenterDragOver = useCallback(
            (e: DragEvent<HTMLDivElement>) => {
                const isDial =
                    hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
                if (!canControlSlots || !isDial) {
                    return;
                }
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
                if (!canControlSlots || !isDial) {
                    return;
                }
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
        const roomStripBusy = roomActionBusy || pinning.isReordering;
        const participantsBusy = participantsActionBusy || Boolean(commands.batchProgress);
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
                const startH = stageHeightRef.current ?? STAGE_RESIZE_BOUNDS.defaultHeight;
                const zoom = getCurrentUiZoom();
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
                    <div style={styles.inlineConnEditor}>
                        <div style={styles.inlineConnEditorHead}>
                            <span style={styles.inlineConnEditorTitle}>
                                Chỉnh sửa thông số kết nối phòng
                            </span>
                            <button
                                type="button"
                                onClick={() => setShowConnEditor(false)}
                                className="ops-icon-btn"
                                style={styles.closeEditorBtn}
                                title="Đóng form sửa kết nối"
                                aria-label="Đóng form sửa kết nối"
                            >
                                <X size={13} />
                            </button>
                        </div>
                        <ConnectionBar
                            nodeAddress={draftNode}
                            setNodeAddress={setDraftNode}
                            conferenceAlias={draftAlias}
                            setConferenceAlias={setDraftAlias}
                            displayName={draftDisplayName}
                            setDisplayName={setDraftDisplayName}
                            pin={draftPin}
                            setPin={setDraftPin}
                            token=""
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
                        />
                    </div>
                )}

                <div
                    className={`cockpit-room-grid${!effectiveRightOpen || isCompactViewport ? ' cockpit-room-grid--solo' : ''}`}
                >
                    {!isConnected && !isStandby ? (
                        <div style={styles.disconnectedCanvas}>
                            <div style={styles.connectCardWrap}>
                                <div style={styles.connectHeroHead}>
                                    <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>
                                        Kết nối Phòng họp Pexip
                                    </strong>
                                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                                        Chọn nhanh phòng đang họp ở cột bên trái hoặc nhập thông tin kết nối bên dưới.
                                    </span>
                                </div>
                                {connectError && (
                                    <div style={styles.standbyNoticeBanner}>
                                        <AlertCircle size={14} style={{ flexShrink: 0 }} />
                                        <span style={{ flex: 1, minWidth: 0 }}>
                                            Không thể kết nối: {connectError}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => setConnectError(null)}
                                            className="ops-icon-btn"
                                            style={{ width: 20, height: 20, border: 'none' }}
                                            title="Đóng thông báo"
                                        >
                                            <X size={12} />
                                        </button>
                                    </div>
                                )}
                                <ConnectionBar
                                    nodeAddress={draftNode}
                                    setNodeAddress={setDraftNode}
                                    conferenceAlias={draftAlias}
                                    setConferenceAlias={setDraftAlias}
                                    displayName={draftDisplayName}
                                    setDisplayName={setDraftDisplayName}
                                    pin={draftPin}
                                    setPin={setDraftPin}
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
                                    disconnectNotice={disconnectNotice}
                                    onDismissDisconnectNotice={clearDisconnectNotice}
                                    onCheckHealth={onCheckHealth}
                                    onRequestToken={handleDraftReconnectClick}
                                    onToggleSSE={toggleSSE}
                                    onResyncSSE={resyncSSE}
                                    onReleaseToken={handleReleaseTokenClick}
                                />
                            </div>
                        </div>
                    ) : (
                        <div
                            className="cockpit-center"
                            data-testid="room-drop-zone"
                            onDragEnter={handleCenterDragEnter}
                            onDragOver={handleCenterDragOver}
                            onDragLeave={handleCenterDragLeave}
                            onDrop={handleCenterDrop}
                            style={{
                                position: 'relative',
                                ...(effectiveDragDialOver
                                    ? {
                                          outline: '2px dashed var(--accent-primary)',
                                          outlineOffset: -4,
                                          backgroundColor: 'var(--surface-hover-drop)',
                                      }
                                    : undefined),
                            }}
                        >
                            {effectiveDragDialOver && (
                                <div style={styles.dropDialBanner}>
                                    <PhoneOutgoing size={14} color="var(--text-accent)" />
                                    <span>
                                        Thả điểm cầu vào đây để gọi mời ngay vào phòng{' '}
                                        <strong>{roomLabel || conferenceAlias}</strong>
                                    </span>
                                </div>
                            )}

                            {isStandby && (disconnectNotice || connectError) && (
                                <div style={styles.standbyNoticeBanner}>
                                    <AlertCircle size={14} style={{ flexShrink: 0 }} />
                                    <span style={{ flex: 1, minWidth: 0 }}>
                                        {connectError
                                            ? `Không thể kết nối: ${connectError}`
                                            : `Phiên đã tự động ngắt (${disconnectNotice?.at}): ${disconnectNotice?.reason}`}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setConnectError(null);
                                            clearDisconnectNotice();
                                        }}
                                        className="ops-icon-btn"
                                        style={{ width: 20, height: 20, border: 'none' }}
                                        title="Đóng thông báo"
                                    >
                                        <X size={12} />
                                    </button>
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
                                className="ops-panel"
                                style={
                                    workspaceMode === 'stage'
                                        ? {
                                              ...styles.heroStagePanel,
                                              flex: 1,
                                              minHeight: 0,
                                              display: 'flex',
                                              flexDirection: 'column',
                                          }
                                        : workspaceMode === 'balanced' && stageHeight !== null
                                            ? {
                                                  ...styles.heroStagePanel,
                                                  height: stageHeight,
                                                  display: 'flex',
                                                  flexDirection: 'column',
                                              }
                                            : styles.heroStagePanel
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
                                            className="ops-row-resizer"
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
                                    <section
                                        className="ops-panel"
                                        style={{
                                            ...styles.workbenchPanel,
                                            flex: 1,
                                            minHeight: 180,
                                            overflowY: 'auto',
                                        }}
                                    >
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

                                        <div style={styles.workbenchBody}>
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
                                        <div
                                            style={{
                                                display: workbenchTab === 'ops' ? 'block' : 'none',
                                            }}
                                        >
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

const styles: Record<string, CSSProperties> = {
    disconnectedCanvas: {
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        overflowY: 'auto',
    },
    connectCardWrap: {
        width: '100%',
        maxWidth: 880,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    connectHeroHead: {
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        paddingLeft: 2,
    },
    inlineConnEditor: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '6px 12px 4px',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    inlineConnEditorHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },
    inlineConnEditorTitle: {
        fontSize: 'var(--text-xs)',
        fontWeight: 700,
        color: 'var(--text-secondary)',
    },
    closeEditorBtn: {
        width: 'var(--ctrl-xs)',
        height: 'var(--ctrl-xs)',
    },
    heroStagePanel: {
        padding: '6px 8px 8px',
        minWidth: 0,
        flexShrink: 0,
        overflow: 'hidden',
    },
    workbenchPanel: {
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
    },
    workbenchBody: {
        padding: '6px 8px',
    },
    dropDialBanner: {
        position: 'absolute',
        top: 10,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 800,
        pointerEvents: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: '8px 16px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-panel)',
        border: '1.5px dashed var(--accent-primary)',
        color: 'var(--text-accent)',
        fontSize: 12.5,
        fontWeight: 600,
        boxShadow: 'var(--shadow-popover)',
        whiteSpace: 'nowrap',
    },
    standbyNoticeBanner: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '7px 10px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--badge-amber-bg)',
        border: '1px solid var(--badge-amber-border)',
        color: 'var(--badge-amber-text)',
        fontSize: 11.5,
        fontWeight: 500,
        flexShrink: 0,
    },
};
