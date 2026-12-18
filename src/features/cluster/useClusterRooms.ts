import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useOpsAlerts, useOpsRoomStore } from '@/context/OpsBackendContext';
import { fetchClusterRoomsOverviewApi, opsApi } from '@/services';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { coerceAliasList, getErrorMessage, safeTrim } from '@/utils/formatters';

import type { Conference, OpsParticipant } from '@contracts/cluster';

interface WsRoomSummarySnapshot {
    confMap: Map<string, Conference>;
    countByConfId: Map<string, number>;
}

const EMPTY_WS_ROOM_SUMMARY: WsRoomSummarySnapshot = {
    confMap: new Map(),
    countByConfId: new Map(),
};

function areCountMapsEqual(a: Map<string, number>, b: Map<string, number>): boolean {
    if (a === b) return true;
    if (a.size !== b.size) return false;
    for (const [k, v] of a) {
        if (b.get(k) !== v) return false;
    }
    return true;
}

function areConferencesEquivalentForSidebar(a: Conference[], b: Conference[]): boolean {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const x = a[i];
        const y = b[i];
        if (
            x.id !== y.id ||
            x.name !== y.name ||
            x.alias !== y.alias ||
            x.locked !== y.locked ||
            x.startTime !== y.startTime ||
            Boolean(x.recording) !== Boolean(y.recording) ||
            x.recording?.status !== y.recording?.status
        ) {
            return false;
        }
    }
    return true;
}

interface UseClusterRoomsParams {
    backendOnline: boolean;
    mgmtNode: string;
    username: string;
    password: string;
    expanded: boolean;
    tabSummaries?: Readonly<Record<string, RoomTabSummary>>;
    onRoomsLoaded?: (rooms: ClusterRoomOverview[]) => void;
    onLogResponse?: (text: string) => void;
}

function areClusterRoomsEqual(a: ClusterRoomOverview[], b: ClusterRoomOverview[]): boolean {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        const x = a[i];
        const y = b[i];
        if (
            x.key !== y.key ||
            x.name !== y.name ||
            x.primaryAlias !== y.primaryAlias ||
            x.isActive !== y.isActive ||
            x.participantCount !== y.participantCount ||
            x.isLocked !== y.isLocked ||
            x.isRecording !== y.isRecording ||
            x.recordingStatus !== y.recordingStatus ||
            x.defaultLayout !== y.defaultLayout ||
            x.mediaNodeIp !== y.mediaNodeIp ||
            x.hostPin !== y.hostPin ||
            x.allowGuests !== y.allowGuests ||
            x.startTime !== y.startTime ||
            coerceAliasList(x.aliases).length !== coerceAliasList(y.aliases).length ||
            coerceAliasList(x.aliases).some((alias, idx) => alias !== coerceAliasList(y.aliases)[idx])
        ) {
            return false;
        }
    }
    return true;
}

export function useClusterRooms({
    backendOnline,
    mgmtNode,
    username,
    password,
    expanded,
    tabSummaries,
    onRoomsLoaded,
    onLogResponse,
}: UseClusterRoomsParams) {
    const [busy, setBusy] = useState(false);
    const [rooms, setRooms] = useState<ClusterRoomOverview[]>([]);
    const [activeCount, setActiveCount] = useState(0);
    const [totalParticipants, setTotalParticipants] = useState(0);
    const [hasLoaded, setHasLoaded] = useState(false);
    const [filterMode, setFilterMode] = useState<'active' | 'all'>('active');
    const [searchText, setSearchText] = useState('');
    const [autoRefresh, setAutoRefresh] = useState(backendOnline);
    const [statusMsg, setStatusMsg] = useState<{ tone: 'info' | 'error'; text: string } | null>(
        null
    );
    const inFlightRef = useRef(false);
    const mountedRef = useRef(true);
    const didInitialLoadRef = useRef(false);
    const roomsRef = useRef<ClusterRoomOverview[]>([]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const { wsConnected } = useOpsAlerts();
    const roomStore = useOpsRoomStore();
    const wsSummaryCacheRef = useRef<{
        sourceConfs: Conference[];
        sourceParts: OpsParticipant[];
        value: WsRoomSummarySnapshot;
    } | null>(null);
    const subscribeWsRooms = useCallback(
        (listener: () => void) => (backendOnline && wsConnected ? roomStore.subscribe(listener) : () => {}),
        [backendOnline, roomStore, wsConnected]
    );
    const getWsRoomSummarySnapshot = useCallback((): WsRoomSummarySnapshot => {
        if (!backendOnline || !wsConnected) return EMPTY_WS_ROOM_SUMMARY;
        const confs = roomStore.getConferences();
        const parts = roomStore.getParticipants();
        const cached = wsSummaryCacheRef.current;
        if (cached && cached.sourceConfs === confs && cached.sourceParts === parts) {
            return cached.value;
        }
        const countByConfId = new Map<string, number>();
        for (const p of parts) {
            if (p.isControlSession) continue;
            if (p.state === 'connected' || p.state === 'connecting' || p.state === 'waiting') {
                countByConfId.set(p.conferenceId, (countByConfId.get(p.conferenceId) ?? 0) + 1);
            }
        }
        if (
            cached &&
            areConferencesEquivalentForSidebar(cached.sourceConfs, confs) &&
            areCountMapsEqual(cached.value.countByConfId, countByConfId)
        ) {
            cached.sourceConfs = confs;
            cached.sourceParts = parts;
            return cached.value;
        }
        const confMap = new Map<string, Conference>();
        for (const c of confs) {
            const aliasKey = safeTrim(c.alias).toLowerCase();
            if (aliasKey) confMap.set(aliasKey, c);
            const nameKey = safeTrim(c.name).toLowerCase();
            if (nameKey && !confMap.has(nameKey)) confMap.set(nameKey, c);
        }
        const nextValue: WsRoomSummarySnapshot = { confMap, countByConfId };
        wsSummaryCacheRef.current = { sourceConfs: confs, sourceParts: parts, value: nextValue };
        return nextValue;
    }, [backendOnline, roomStore, wsConnected]);
    const wsRoomStateByAlias = useSyncExternalStore(
        subscribeWsRooms,
        getWsRoomSummarySnapshot,
        () => EMPTY_WS_ROOM_SUMMARY
    );

    const authRef = useRef({
        mgmtNode: safeTrim(mgmtNode),
        username: safeTrim(username),
        password,
    });
    useEffect(() => {
        authRef.current = {
            mgmtNode: safeTrim(mgmtNode),
            username: safeTrim(username),
            password,
        };
    }, [mgmtNode, password, username]);

    const loadRooms = useCallback(
        async (silent = false) => {
            if (inFlightRef.current) return;
            const auth = authRef.current;
            if (!backendOnline && (!auth.mgmtNode || !auth.username || !auth.password)) {
                if (!silent) {
                    setStatusMsg({
                        tone: 'error',
                        text: 'Vui lòng nhập đầy đủ IP Management, tài khoản và mật khẩu quản trị để tải danh sách phòng hệ thống.',
                    });
                }
                return;
            }

            inFlightRef.current = true;
            if (!silent) {
                setBusy(true);
                setStatusMsg(null);
            }
            try {
                let loadedRooms: ClusterRoomOverview[];
                let loadedActive: number;
                let loadedTotalPart: number;

                if (backendOnline) {
                    const bData = await opsApi.fetchClusterRooms();
                    loadedRooms = bData.rooms.map((r) => ({
                        key: r.key,
                        name: safeTrim(r.name),
                        primaryAlias: safeTrim(r.primaryAlias),
                        aliases: coerceAliasList(r.aliases),
                        serviceType: r.serviceType,
                        isActive: r.isActive,
                        participantCount: r.participantCount,
                        isLocked: r.isLocked,
                        isRecording: r.isRecording,
                        recordingStatus: r.recordingStatus,
                        hostPin: '',
                        allowGuests: r.allowGuests !== false,
                        mediaNodeIp: r.mediaNodeIp || undefined,
                        defaultLayout: r.defaultLayout,
                        startTime: r.startTime,
                    }));
                    loadedActive = bData.activeCount;
                    loadedTotalPart = bData.totalParticipants;
                } else {
                    const data = await fetchClusterRoomsOverviewApi(auth, {
                        bypassConfigCache: !silent,
                    });
                    if (!mountedRef.current) return;
                    if (data.statusRes.status === 401 || data.statusRes.status === 403) {
                        setAutoRefresh(false);
                        setStatusMsg({
                            tone: 'error',
                            text: `Xác thực Management Node thất bại (HTTP ${data.statusRes.status}). Kiểm tra lại Username/Password.`,
                        });
                        return;
                    }
                    if (data.statusRes.status < 200 || data.statusRes.status >= 300) {
                        setStatusMsg({
                            tone: 'error',
                            text: `Không đọc được danh sách phòng từ ${auth.mgmtNode} (HTTP ${data.statusRes.status}).`,
                        });
                        return;
                    }
                    loadedRooms = data.rooms;
                    loadedActive = data.activeCount;
                    loadedTotalPart = data.totalParticipants;
                }

                if (!mountedRef.current) return;

                if (!areClusterRoomsEqual(roomsRef.current, loadedRooms)) {
                    roomsRef.current = loadedRooms;
                    setRooms(loadedRooms);
                    onRoomsLoaded?.(loadedRooms);
                }
                setActiveCount((prev) => (prev === loadedActive ? prev : loadedActive));
                setTotalParticipants((prev) => (prev === loadedTotalPart ? prev : loadedTotalPart));
                setHasLoaded(true);

                if (!silent) {
                    setStatusMsg({
                        tone: 'info',
                        text: `Đang có ${loadedActive} phòng họp hoạt động (${loadedTotalPart} điểm cầu) trên tổng ${loadedRooms.length} VMR.`,
                    });
                    onLogResponse?.(
                        JSON.stringify(
                            {
                                source: backendOnline ? 'backend_server' : auth.mgmtNode,
                                active_conferences: loadedActive,
                                total_vmrs: loadedRooms.length,
                                total_participants: loadedTotalPart,
                            },
                            null,
                            2
                        )
                    );
                }
            } catch (err: unknown) {
                if (!mountedRef.current) return;
                setStatusMsg({
                    tone: 'error',
                    text: `Lỗi tải danh sách phòng hệ thống: ${getErrorMessage(err)}`,
                });
            } finally {
                inFlightRef.current = false;
                if (!silent && mountedRef.current) setBusy(false);
            }
        },
        [backendOnline, onLogResponse, onRoomsLoaded]
    );

    // Tự động tải danh sách phòng ngay khi có Backend (kể cả khi cột trái đang thu gọn để phục vụ Tổng quan & Batch Transfer)
    useEffect(() => {
        if (!backendOnline || didInitialLoadRef.current) return;
        didInitialLoadRef.current = true;
        queueMicrotask(() => {
            void loadRooms(true);
        });
    }, [backendOnline, loadRooms]);

    useEffect(() => {
        // Khi WebSocket backend đang hoạt động, trạng thái phòng & điểm cầu đã được đồng bộ realtime qua /ws,
        // không cần poll lặp GET /api/cluster/rooms mỗi 30s/60s hay khi đổi tab trình duyệt.
        if (backendOnline && wsConnected) return;
        if (!autoRefresh && !backendOnline) return;
        let lastRunAt = Date.now();
        const intervalMs = backendOnline ? (expanded ? 30_000 : 60_000) : 10_000;
        const pollIfVisible = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            lastRunAt = Date.now();
            void loadRooms(true);
        };
        const handleVisibility = () => {
            if (document.visibilityState === 'visible' && Date.now() - lastRunAt >= 10_000) {
                lastRunAt = Date.now();
                void loadRooms(true);
            }
        };
        const timer = window.setInterval(pollIfVisible, intervalMs);
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', handleVisibility);
        };
    }, [autoRefresh, backendOnline, expanded, loadRooms, wsConnected]);

    const connectedTabByAlias = useMemo(() => {
        const map = new Map<string, RoomTabSummary>();
        if (!tabSummaries) return map;
        for (const summary of Object.values(tabSummaries)) {
            if (!summary.connected) continue;
            const alias = safeTrim(summary.alias).toLowerCase();
            if (alias) map.set(alias, summary);
        }
        return map;
    }, [tabSummaries]);

    const connectedAliasesSig = useMemo(
        () => Array.from(connectedTabByAlias.keys()).sort().join('|'),
        [connectedTabByAlias]
    );
    const prevConnectedAliasesSigRef = useRef(connectedAliasesSig);

    // Khi vừa bật phòng / ngắt phòng trên trình duyệt, chỉ refetch /rooms nếu chưa có WebSocket realtime
    useEffect(() => {
        if (prevConnectedAliasesSigRef.current === connectedAliasesSig) return;
        prevConnectedAliasesSigRef.current = connectedAliasesSig;
        if (backendOnline && wsConnected) return;
        const timer = window.setTimeout(() => {
            void loadRooms(true);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [backendOnline, connectedAliasesSig, loadRooms, wsConnected]);

    // Trạng thái phòng WS đã được memoize trực tiếp trong wsRoomStateByAlias ở trên.

    const mergedRooms = useMemo(() => {
        const useWsLive = backendOnline && wsConnected && rooms.length > 0;
        if (!useWsLive && connectedTabByAlias.size === 0) return rooms;
        let changed = false;
        const next = rooms.map((r) => {
            const primaryKey = safeTrim(r.primaryAlias).toLowerCase();
            const safeAliases = coerceAliasList(r.aliases);
            const wsConf = useWsLive
                ? (wsRoomStateByAlias.confMap.get(primaryKey) ??
                  wsRoomStateByAlias.confMap.get(safeTrim(r.name).toLowerCase()) ??
                  safeAliases
                      .map((a) => wsRoomStateByAlias.confMap.get(a.toLowerCase()))
                      .find(Boolean))
                : undefined;

            const matchedTab =
                connectedTabByAlias.get(primaryKey) ??
                safeAliases
                    .map((a) => connectedTabByAlias.get(a.toLowerCase()))
                    .find((s): s is RoomTabSummary => Boolean(s));

            let nextActive = useWsLive ? Boolean(wsConf) : r.isActive;
            let nextCount = useWsLive
                ? wsConf
                    ? (wsRoomStateByAlias.countByConfId.get(wsConf.id) ?? 0)
                    : 0
                : r.participantCount;
            const nextLocked = useWsLive ? Boolean(wsConf?.locked) : r.isLocked;
            const nextRecording = useWsLive ? Boolean(wsConf?.recording) : r.isRecording;
            const nextRecordingStatus = useWsLive ? wsConf?.recording?.status : r.recordingStatus;
            const nextStartTime = useWsLive
                ? wsConf?.startTime
                    ? new Date(wsConf.startTime).toISOString()
                    : undefined
                : r.startTime;

            if (matchedTab) {
                nextActive = true;
                nextCount = Math.max(nextCount, matchedTab.participantCount);
            }

            if (
                r.isActive === nextActive &&
                r.participantCount === nextCount &&
                r.isLocked === nextLocked &&
                r.isRecording === nextRecording &&
                r.recordingStatus === nextRecordingStatus &&
                r.startTime === nextStartTime
            ) {
                return r;
            }
            changed = true;
            return {
                ...r,
                isActive: nextActive,
                participantCount: nextCount,
                isLocked: nextLocked,
                isRecording: nextRecording,
                recordingStatus: nextRecordingStatus,
                startTime: nextStartTime,
            };
        });
        return changed ? next : rooms;
    }, [backendOnline, connectedTabByAlias, rooms, wsConnected, wsRoomStateByAlias]);

    const lastNotifiedRoomsRef = useRef<ClusterRoomOverview[]>([]);
    useEffect(() => {
        if (!onRoomsLoaded || mergedRooms.length === 0) return;
        if (areClusterRoomsEqual(lastNotifiedRoomsRef.current, mergedRooms)) return;
        lastNotifiedRoomsRef.current = mergedRooms;
        onRoomsLoaded(mergedRooms);
    }, [mergedRooms, onRoomsLoaded]);

    const liveActiveCount = useMemo(
        () =>
            !(backendOnline && wsConnected) && connectedTabByAlias.size === 0
                ? activeCount
                : mergedRooms.reduce((acc, r) => acc + (r.isActive ? 1 : 0), 0),
        [activeCount, backendOnline, connectedTabByAlias.size, mergedRooms, wsConnected]
    );

    const liveTotalParticipants = useMemo(
        () =>
            !(backendOnline && wsConnected) && connectedTabByAlias.size === 0
                ? totalParticipants
                : mergedRooms.reduce((acc, r) => acc + (r.isActive ? r.participantCount : 0), 0),
        [backendOnline, connectedTabByAlias.size, mergedRooms, totalParticipants, wsConnected]
    );

    const visibleRooms = useMemo(() => {
        const keyword = safeTrim(searchText).toLowerCase();
        return mergedRooms.filter((r) => {
            if (filterMode === 'active' && !r.isActive) return false;
            if (!keyword) return true;
            return (
                safeTrim(r.name).toLowerCase().includes(keyword) ||
                safeTrim(r.primaryAlias).toLowerCase().includes(keyword) ||
                coerceAliasList(r.aliases).some((a) => a.toLowerCase().includes(keyword))
            );
        });
    }, [filterMode, mergedRooms, searchText]);

    return {
        busy,
        rooms: mergedRooms,
        visibleRooms,
        activeCount: liveActiveCount,
        totalParticipants: liveTotalParticipants,
        hasLoaded,
        filterMode,
        setFilterMode,
        searchText,
        setSearchText,
        statusMsg,
        loadRooms,
    };
}
