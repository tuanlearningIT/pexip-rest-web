import {
    lazy,
    memo,
    Suspense,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type DragEvent,
    type FC,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { Code2, PhoneOutgoing, SlidersHorizontal, Users, X } from 'lucide-react';
import type { DialTarget, Role } from '@contracts/cluster';
import { isSameEndpointAlias, normalizeEndpointAlias } from '@contracts/constants';
import { DEFAULT_SELECTED_ENDPOINT } from '@/constants/endpoints';
import {
    useConferenceByAlias,
    useOpsAuth,
    useParticipantsForConference,
} from '@/context/OpsBackendContext';
import { usePexipLiveMonitor } from '@/hooks/usePexipLiveMonitor';
import { usePexipRestSession } from '@/hooks/session/usePexipRestSession';
import { opsApi } from '@/services';
import type {
    ApiEndpointDef,
    ClusterRoomOverview,
    HttpMethod,
    NodeHealthResult,
    RoomTabItem,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '@/types/pexip';
import { formatTimeVi, getErrorMessage } from '@/utils/formatters';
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
import { RightStudioRail } from './RightStudioRail';
import { WorkspaceTabBar } from './WorkspaceTabBar';

const LazyDevStudioPanel = lazy(() =>
    import('@/features/dev-studio/DevStudioPanel').then((m) => ({ default: m.DevStudioPanel }))
);
const LazyInviteDialog = lazy(() =>
    import('@/features/operations/InviteDialog').then((m) => ({ default: m.InviteDialog }))
);
const LazyMeetingOpsToolbar = lazy(() =>
    import('@/features/ops-toolbar/MeetingOpsToolbar').then((m) => ({ default: m.MeetingOpsToolbar }))
);

const FALLBACK_QUICK_LAYOUTS = ['1:0', '1:7', '2:21', '2x2', '3x3', '4x4', 'ac'];
const DIAL_DRAG_MIME = 'application/x-pexip-dial-target';

type WorkbenchTab = 'participants' | 'ops';

interface RoomWorkspaceProps {
    tabId: string;
    roomLabel?: string;
    isActive: boolean;
    initialNodeAddress: string;
    initialConferenceAlias: string;
    initialDisplayName: string;
    initialPin: string;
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
        const [roomActionBusy, setRoomActionBusy] = useState(false);
        const [drawerBusy, setDrawerBusy] = useState(false);
        const [participantsActionBusy, setParticipantsActionBusy] = useState(false);
        const [opsToolbarBusy, setOpsToolbarBusy] = useState(false);
        const [showInviteModal, setShowInviteModal] = useState(false);
        const [showDevStudio, setShowDevStudio] = useState(false);
        const [showConnEditor, setShowConnEditor] = useState(false);
        const [optimisticDialing, setOptimisticDialing] = useState<string[]>(() => []);
        const dialTimersRef = useRef<Set<number>>(new Set());

        useEffect(
            () => () => {
                for (const id of dialTimersRef.current) window.clearTimeout(id);
                dialTimersRef.current.clear();
            },
            []
        );

        const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('participants');
        const [opsTabMounted, setOpsTabMounted] = useState(false);
        const [stageVisible, setStageVisible] = useState(true);
        const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(true);
        const [isDragDialOver, setIsDragDialOver] = useState(false);
        const dragDialDepthRef = useRef(0);
        const [draftNode, setDraftNode] = useState(initialNodeAddress);
        const [draftAlias, setDraftAlias] = useState(initialConferenceAlias);
        const [draftDisplayName, setDraftDisplayName] = useState(initialDisplayName);
        const [draftPin, setDraftPin] = useState(initialPin);
        const pendingDraftReconnectRef = useRef(false);

        const resolvedNode = connectedNode || nodeAddress;
        const liveMonitor = usePexipLiveMonitor({
            isActive,
            nodeAddress: resolvedNode,
            conferenceAlias,
            token,
            selfUuid,
            presenter,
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
        const participantCount = participants.length;
        const raisedHandsCount = useMemo(
            () => participants.reduce((acc, p) => acc + ((p.buzz_time ?? 0) > 0 ? 1 : 0), 0),
            [participants]
        );
        const isConnected = Boolean(token);

        const backendConf = useConferenceByAlias(conferenceAlias, backendOnline);
        const backendConfId = backendConf?.id;
        const opsParticipants = useParticipantsForConference(conferenceAlias, backendOnline);

        const connectedAliasesKey = useMemo(() => {
            const list: string[] = [];
            for (const p of participants) {
                if (p.uri) list.push(p.uri);
                else if (p.display_name) list.push(p.display_name);
            }
            for (const op of opsParticipants) {
                if (op.state === 'connected' && op.alias) list.push(op.alias);
            }
            return list.join('\u0001');
        }, [opsParticipants, participants]);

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
            for (const op of opsParticipants) {
                if (op.state === 'connecting' && op.alias && !isConnectedAlias(op.alias)) {
                    const n = normalizeEndpointAlias(op.alias);
                    if (n && !seenNorm.has(n)) {
                        seenNorm.add(n);
                        list.push(op.alias);
                    }
                }
            }
            for (const alias of optimisticDialing) {
                if (!isConnectedAlias(alias)) {
                    const n = normalizeEndpointAlias(alias);
                    if (n && !seenNorm.has(n)) {
                        seenNorm.add(n);
                        list.push(alias);
                    }
                }
            }
            return list.join('\u0001');
        }, [connectedAliasIndex, opsParticipants, optimisticDialing]);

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
            return opsParticipants
                .filter(
                    (op) =>
                        (op.state === 'disconnected' || op.state === 'failed') &&
                        !matchesSet(op.alias, connectedAliasIndex.fullSet, connectedAliasIndex.shortSet) &&
                        !matchesSet(op.alias, dialingFull, dialingShort)
                )
                .map((op) => op.alias)
                .join('\u0001');
        }, [connectedAliasIndex, dialingAliases, opsParticipants]);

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
                role,
                layout: activeLayoutName,
                participantCount,
                raisedHandsCount,
            });
        }, [
            activeLayoutName,
            conferenceAlias,
            displayName,
            isConnected,
            onSummaryChange,
            participantCount,
            raisedHandsCount,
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

        useEffect(() => {
            if (!onRegisterHandle) return;
            onRegisterHandle(tabId, {
                disconnectAndRelease: async () => {
                    await stopAllMedia();
                    await releaseToken();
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

        const { setDragNotice } = pinning;
        const { runEndpoint, handleDialOut, handleApplyPreset } = commands;

        const handleRequestToken = useCallback(async () => {
            setLoading(true);
            try {
                await stopAllMedia();
                const json = await requestToken(displayName, pin);
                setLastResponse(JSON.stringify(json, null, 2));
                setShowConnEditor(false);
            } catch (err: unknown) {
                setLastResponse(`Error: ${getErrorMessage(err)}`);
            } finally {
                setLoading(false);
            }
        }, [displayName, pin, requestToken, stopAllMedia]);

        useEffect(() => {
            if (!autoConnect || didAutoConnectRef.current) return;
            didAutoConnectRef.current = true;
            if (!nodeAddress.trim() || !conferenceAlias.trim() || !displayName.trim()) {
                const msg = `// Đã điền sẵn Alias "${conferenceAlias}". Hãy nhập đủ Node IP và Display Name rồi bấm "Kết nối".`;
                queueMicrotask(() => setLastResponse(msg));
                return;
            }
            queueMicrotask(() => {
                void handleRequestToken();
            });
        }, [autoConnect, conferenceAlias, displayName, handleRequestToken, nodeAddress]);

        const handleReleaseToken = useCallback(async () => {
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
                setDragNotice({ tone: 'info', text: `Đã kết thúc phòng họp ${conferenceAlias}.` });
            } catch (err) {
                setDragNotice({ tone: 'error', text: `Lỗi kết thúc phòng: ${getErrorMessage(err)}` });
            } finally {
                setRoomActionBusy(false);
            }
        }, [backendConfId, backendOnline, conferenceAlias, runEndpoint, setDragNotice]);

        const handleInviteSubmit = useCallback(
            async (targets: DialTarget[], saveToGuests: boolean) => {
                const eligibleTargets = targets.filter(
                    (t) =>
                        !connectedAliasesRef.current.some((a) => isSameEndpointAlias(a, t.alias)) &&
                        !dialingAliasesRef.current.some((a) => isSameEndpointAlias(a, t.alias))
                );
                if (eligibleTargets.length === 0) {
                    setDragNotice({
                        tone: 'info',
                        text: 'Các đầu cuối đã chọn hiện đã có mặt hoặc đang được gọi trong phòng.',
                    });
                    return;
                }

                const dialedNow = eligibleTargets.map((t) => t.alias);
                setOptimisticDialing((prev) => [...prev, ...dialedNow]);
                const clearOptimistic = () => {
                    setOptimisticDialing((prev) =>
                        prev.filter((a) => !dialedNow.some((d) => isSameEndpointAlias(a, d)))
                    );
                };

                try {
                    if (backendOnline) {
                        const targetId = backendConfId ?? conferenceAlias.trim();
                        await opsApi.inviteParticipants(targetId, eligibleTargets, saveToGuests);
                        setDragNotice({
                            tone: 'info',
                            text: `Đã gửi lệnh mời ${eligibleTargets.length} đầu cuối vào phòng ${conferenceAlias}.`,
                        });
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
                    const timerId = window.setTimeout(() => {
                        dialTimersRef.current.delete(timerId);
                        clearOptimistic();
                    }, 10_000);
                    dialTimersRef.current.add(timerId);
                } catch (err) {
                    clearOptimistic();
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

        const handleDialFromDrawer = useCallback(
            (target: DialTarget) => {
                void handleInviteSubmit([target], false).catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi gọi ra: ${getErrorMessage(err)}` });
                });
            },
            [handleInviteSubmit, setDragNotice]
        );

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
                setParticipantsActionBusy(true);
                void opsApi
                    .reconnectParticipants(uuids)
                    .then(() => {
                        setDragNotice({ tone: 'info', text: `Đã gửi lệnh gọi lại ${uuids.length} điểm cầu.` });
                    })
                    .catch((err) => {
                        setDragNotice({ tone: 'error', text: `Lỗi gọi lại: ${getErrorMessage(err)}` });
                    })
                    .finally(() => setParticipantsActionBusy(false));
            },
            [backendOnline, setDragNotice]
        );

        const handleRemoveKeptParticipants = useCallback(
            (uuids: string[]) => {
                if (!backendOnline || uuids.length === 0) return;
                void opsApi.removeKeptParticipants(uuids).catch(() => undefined);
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
            isConnected,
            selfUuid,
            sseConnected,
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
            setDragNotice({
                tone: result.ok ? 'info' : 'error',
                text: result.message,
            });
        }, [markMcuSyncFinished, setDragNotice, syncLayoutOnce]);

        const handleSyncMcuLayoutClick = useCallback(() => {
            void handleSyncMcuLayout();
        }, [handleSyncMcuLayout]);

        const handleStartLiveMonitorFromStage = useCallback(() => {
            setRightPanelOpen(true);
            void startMonitor();
        }, [startMonitor]);

        const handleStartRecordingClick = useCallback(() => {
            void handleStartRecording();
        }, [handleStartRecording]);
        const handleStopRecordingClick = useCallback(() => {
            void handleStopRecording();
        }, [handleStopRecording]);
        const handleEndConferenceClick = useCallback(() => {
            void handleEndConference();
        }, [handleEndConference]);
        const handleToggleRightPanel = useCallback(() => setRightPanelOpen((v) => !v), []);
        const handleToggleStage = useCallback(() => setStageVisible((v) => !v), []);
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
                dragDialDepthRef.current = 0;
                setIsDragDialOver(false);
            };
            window.addEventListener('dragend', clearDragState);
            return () => window.removeEventListener('dragend', clearDragState);
        }, []);

        const handleCenterDragEnter = useCallback(
            (e: DragEvent<HTMLDivElement>) => {
                if (!canControlSlots || !Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME)) {
                    return;
                }
                e.preventDefault();
                dragDialDepthRef.current += 1;
                setIsDragDialOver(true);
            },
            [canControlSlots]
        );

        const handleCenterDragOver = useCallback(
            (e: DragEvent<HTMLDivElement>) => {
                if (!canControlSlots || !Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME)) {
                    return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
            },
            [canControlSlots]
        );

        const handleCenterDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
            if (!Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME)) return;
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                dragDialDepthRef.current = 0;
                setIsDragDialOver(false);
                return;
            }
            dragDialDepthRef.current = Math.max(0, dragDialDepthRef.current - 1);
            if (dragDialDepthRef.current === 0) setIsDragDialOver(false);
        }, []);

        const handleCenterDrop = useCallback(
            (e: DragEvent<HTMLDivElement>) => {
                dragDialDepthRef.current = 0;
                setIsDragDialOver(false);
                if (!canControlSlots || !Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME)) {
                    return;
                }
                e.preventDefault();
                const raw = e.dataTransfer.getData(DIAL_DRAG_MIME);
                if (!raw) return;
                try {
                    const parsed: unknown = JSON.parse(raw);
                    if (
                        parsed &&
                        typeof parsed === 'object' &&
                        typeof (parsed as { alias?: unknown }).alias === 'string' &&
                        (parsed as { alias: string }).alias.trim()
                    ) {
                        handleDialFromDrawer(parsed as DialTarget);
                    }
                } catch {
                    // ignore malformed drop payload
                }
            },
            [canControlSlots, handleDialFromDrawer]
        );
        const quickLayouts = availableLayouts.length > 0 ? availableLayouts : FALLBACK_QUICK_LAYOUTS;
        const roomStripBusy = roomActionBusy || pinning.isReordering;
        const participantsBusy = participantsActionBusy || Boolean(commands.batchProgress);
        const isLiveMonitorActive =
            liveMonitor.status === 'live' || liveMonitor.status === 'connecting';
        const isWaitingInitialLayoutSync =
            Boolean(token) &&
            Boolean(selfUuid) &&
            participants.length > 0 &&
            Object.keys(pinnedSlotMap).length === 0 &&
            liveMonitorStatus === 'idle' &&
            syncedSessionUuid !== selfUuid;
        const isLayoutSyncing = liveMonitor.isSyncingLayout || isWaitingInitialLayoutSync;

        const [inspectorOpen, setInspectorOpen] = useState(false);
        const toggleInspector = useCallback(() => setInspectorOpen((v) => !v), []);
        const closeInspector = useCallback(() => setInspectorOpen(false), []);
        const handleSelectTabAndCloseInspector = useCallback(
            (nextTabId: string) => {
                setInspectorOpen(false);
                onSelectRoomTab(nextTabId);
            },
            [onSelectRoomTab]
        );
        const effectiveInspectorOpen = inspectorOpen && isConnected && isActive;
        const effectiveDragDialOver = isDragDialOver && canControlSlots && isActive;

        const lastLayoutTriggeredAt = snapshot?.last_layout_triggered_at;
        const formattedLastLayoutAt = useMemo(
            () => (lastLayoutTriggeredAt ? formatTimeVi(lastLayoutTriggeredAt) : undefined),
            [lastLayoutTriggeredAt]
        );

        const leftTabsSlot = useMemo(
            () => (
                <WorkspaceTabBar
                    embedded
                    tabs={allTabs}
                    activeTabId={activeTabId}
                    summaries={tabSummaries}
                    closingTabIds={closingTabIds}
                    liveSseCount={liveSseCount}
                    activeTabConnected={isConnected}
                    activeInspectorOpen={effectiveInspectorOpen}
                    onToggleActiveInspector={toggleInspector}
                    onSelectRoomTab={handleSelectTabAndCloseInspector}
                    onAddRoomTab={onAddRoomTab}
                    onCloseRoomTab={onCloseRoomTab}
                />
            ),
            [
                activeTabId,
                allTabs,
                closingTabIds,
                effectiveInspectorOpen,
                handleSelectTabAndCloseInspector,
                isConnected,
                liveSseCount,
                onAddRoomTab,
                onCloseRoomTab,
                tabSummaries,
                toggleInspector,
            ]
        );

        return (
            <div className="cockpit-workspace" style={{ display: isActive ? 'flex' : 'none' }}>
                <RoomCommandStrip
                    isConnected={isConnected}
                    leftTabsSlot={leftTabsSlot}
                    inspectorOpen={effectiveInspectorOpen}
                    onCloseInspector={closeInspector}
                    canControl={canControlSlots}
                    busy={roomStripBusy}
                    conferenceAlias={conferenceAlias}
                    nodeLabel={resolvedNode}
                    selfUuid={selfUuid}
                    token={token}
                    sseConnected={sseConnected}
                    sseRetryCount={sseRetryCount}
                    syncState={syncState}
                    connectTiming={connectTiming}
                    lastLayoutSource={snapshot?.last_layout_triggered_by ?? undefined}
                    lastLayoutAt={formattedLastLayoutAt}
                    currentLayout={snapshot?.layout || currentView}
                    quickLayouts={quickLayouts}
                    layoutGeometries={layoutGeometries}
                    conferenceStatus={conferenceStatus}
                    recording={backendConf?.recording ?? null}
                    backendOnline={backendOnline}
                    recorderEnabled={recorderEnabled}
                    rightPanelOpen={rightPanelOpen}
                    stageVisible={stageVisible}
                    liveMonitorActive={isLiveMonitorActive}
                    onSelectLayout={commands.handleQuickLayout}
                    onOpenInvite={handleOpenInvite}
                    onToggleLock={commands.handleToggleLock}
                    onToggleMuteGuests={commands.handleToggleMuteGuests}
                    onStartRecording={handleStartRecordingClick}
                    onStopRecording={handleStopRecordingClick}
                    onEndConference={handleEndConferenceClick}
                    onToggleRightPanel={handleToggleRightPanel}
                    onToggleStage={handleToggleStage}
                    onResyncSSE={resyncSSE}
                    onEditConnection={handleToggleConnEditor}
                    onReleaseToken={handleReleaseTokenClick}
                />

                {isConnected && showConnEditor && (
                    <div style={styles.inlineConnEditor}>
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
                        <button
                            type="button"
                            onClick={() => setShowConnEditor(false)}
                            className="ops-icon-btn"
                            style={styles.closeEditorBtn}
                            title="Đóng form sửa kết nối"
                        >
                            <X size={13} />
                        </button>
                    </div>
                )}

                <div className={`cockpit-room-grid${rightPanelOpen ? '' : ' cockpit-room-grid--solo'}`}>
                    {!isConnected ? (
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
                                <ConnectionBar
                                    nodeAddress={nodeAddress}
                                    setNodeAddress={setNodeAddress}
                                    conferenceAlias={conferenceAlias}
                                    setConferenceAlias={setConferenceAlias}
                                    displayName={displayName}
                                    setDisplayName={setDisplayName}
                                    pin={pin}
                                    setPin={setPin}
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
                                    onRequestToken={handleRequestTokenClick}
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
                            style={
                                effectiveDragDialOver
                                    ? {
                                          outline: '2px dashed var(--accent-primary)',
                                          outlineOffset: -6,
                                          backgroundColor: 'var(--surface-hover-drop)',
                                      }
                                    : undefined
                            }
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

                            <RaisedHandsQueue
                                participants={participants}
                                canControl={canControlSlots}
                                busy={participantsBusy}
                                onGrantFloor={commands.handleGrantFloor}
                                onLowerHand={commands.handleLowerHand}
                                onLowerAllHands={commands.handleLowerAllHands}
                            />

                            {stageVisible && (
                                <section className="ops-panel" style={styles.heroStagePanel}>
                                    <SlotStageView
                                        snapshot={snapshot}
                                        geometry={activeGeometry}
                                        canControl={canControlSlots}
                                        isSyncing={pinning.isReordering || isLayoutSyncing}
                                        isLayoutSyncing={isLayoutSyncing}
                                        isSyncingMcu={liveMonitor.isSyncingLayout}
                                        dragNotice={pinning.dragNotice}
                                        overflowParticipants={overflowParticipants}
                                        liveMonitorActive={isLiveMonitorActive}
                                        onSyncMcuLayout={handleSyncMcuLayoutClick}
                                        onStartLiveMonitor={handleStartLiveMonitorFromStage}
                                        onSwitchLayout={commands.handleQuickLayout}
                                        onReorderSlot={pinning.handleReorderSlot}
                                        onClearSpotlights={pinning.handleClearSpotlights}
                                        onDismissNotice={pinning.dismissDragNotice}
                                    />
                                </section>
                            )}

                            <section className="ops-panel" style={styles.workbenchPanel}>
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
                                        <span className="ops-badge ops-tabular">{participants.length}</span>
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
                                            participants={participants}
                                            opsParticipants={opsParticipants}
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
                                            onReconnectParticipants={
                                                backendOnline ? handleReconnectParticipants : undefined
                                            }
                                            onRemoveKeptParticipants={
                                                backendOnline ? handleRemoveKeptParticipants : undefined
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
                        </div>
                    )}

                    {rightPanelOpen && (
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
                                isConnected={isConnected}
                                canControl={canControlSlots}
                                liveMonitorStatus={liveMonitor.status}
                                liveMonitorError={liveMonitor.error}
                                remoteStream={liveMonitor.remoteStream}
                                presenter={presenter}
                                presentationStream={liveMonitor.presentationStream}
                                presentationStatus={liveMonitor.presentationStatus}
                                presentationError={liveMonitor.presentationError}
                                onStartMonitor={liveMonitor.startMonitor}
                                onStopMonitor={liveMonitor.stopMonitor}
                                onStartPresentationStream={liveMonitor.startPresentationStream}
                                onStopPresentationStream={liveMonitor.stopPresentationStream}
                                conferenceAlias={conferenceAlias}
                                connectedAliases={connectedAliases}
                                dialingAliases={dialingAliases}
                                disconnectedAliases={disconnectedAliases}
                                busy={drawerBusy}
                                onDialTarget={handleDialFromDrawer}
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
                    <div className="ops-modal-overlay" onClick={() => setShowDevStudio(false)}>
                        <div
                            className="ops-panel"
                            style={styles.devStudioModal}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div style={styles.devStudioHeader}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <Code2 size={14} color="var(--text-accent)" />
                                    <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                                        Dev Studio (API &amp; SSE) — {roomLabel || conferenceAlias || 'Phiên hiện tại'}
                                    </strong>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setShowDevStudio(false)}
                                    className="ops-btn ops-btn--xs"
                                >
                                    <X size={13} /> Esc
                                </button>
                            </div>
                            <div style={styles.devStudioBody}>
                                <Suspense fallback={null}>
                                    <LazyDevStudioPanel
                                        embedded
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
                                    />
                                </Suspense>
                            </div>
                        </div>
                    </div>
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
        position: 'relative',
        padding: '8px 12px 0',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    closeEditorBtn: {
        position: 'absolute',
        top: 14,
        right: 18,
    },
    heroStagePanel: {
        padding: '6px 8px',
        minWidth: 0,
        flexShrink: 0,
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
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: '9px 14px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px dashed var(--badge-sky-border)',
        color: 'var(--badge-sky-text)',
        fontSize: 12.5,
        fontWeight: 600,
        flexShrink: 0,
    },
    devStudioModal: {
        width: '100%',
        maxWidth: 1280,
        height: 'calc(86vh / var(--ui-zoom, 1))',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-popover)',
    },
    devStudioHeader: {
        height: 44,
        padding: '0 14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        flexShrink: 0,
    },
    devStudioBody: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: 14,
    },
};
