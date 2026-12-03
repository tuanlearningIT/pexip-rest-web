import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchClusterRoomsOverviewApi, opsApi } from '@/services';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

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
            x.startTime !== y.startTime ||
            x.aliases.length !== y.aliases.length ||
            x.aliases.some((alias, idx) => alias !== y.aliases[idx])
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

    const auth = useMemo(
        () => ({ mgmtNode: mgmtNode.trim(), username: username.trim(), password }),
        [mgmtNode, password, username]
    );

    const loadRooms = useCallback(
        async (silent = false) => {
            if (inFlightRef.current) return;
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
                        name: r.name,
                        primaryAlias: r.primaryAlias,
                        aliases: r.aliases,
                        serviceType: r.serviceType,
                        isActive: r.isActive,
                        participantCount: r.participantCount,
                        isLocked: r.isLocked,
                        isRecording: r.isRecording,
                        recordingStatus: r.recordingStatus,
                        hostPin: '',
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
        [auth, backendOnline, onLogResponse, onRoomsLoaded]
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
    }, [autoRefresh, backendOnline, expanded, loadRooms]);

    const connectedTabByAlias = useMemo(() => {
        const map = new Map<string, RoomTabSummary>();
        if (!tabSummaries) return map;
        for (const summary of Object.values(tabSummaries)) {
            if (!summary.connected) continue;
            const alias = summary.alias.trim().toLowerCase();
            if (alias) map.set(alias, summary);
        }
        return map;
    }, [tabSummaries]);

    const connectedAliasesSig = useMemo(
        () => Array.from(connectedTabByAlias.keys()).sort().join('|'),
        [connectedTabByAlias]
    );
    const prevConnectedAliasesSigRef = useRef(connectedAliasesSig);

    // Khi vừa bật phòng / ngắt phòng trên trình duyệt, tự đồng bộ lại danh sách từ server ngay (300ms)
    useEffect(() => {
        if (prevConnectedAliasesSigRef.current === connectedAliasesSig) return;
        prevConnectedAliasesSigRef.current = connectedAliasesSig;
        const timer = window.setTimeout(() => {
            void loadRooms(true);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [connectedAliasesSig, loadRooms]);

    const mergedRooms = useMemo(() => {
        if (connectedTabByAlias.size === 0) return rooms;
        let changed = false;
        const next = rooms.map((r) => {
            const matched =
                connectedTabByAlias.get(r.primaryAlias.trim().toLowerCase()) ??
                r.aliases
                    .map((a) => connectedTabByAlias.get(a.trim().toLowerCase()))
                    .find((s): s is RoomTabSummary => Boolean(s));
            if (!matched) return r;
            const nextCount = Math.max(r.participantCount, matched.participantCount);
            if (r.isActive && r.participantCount === nextCount) return r;
            changed = true;
            return {
                ...r,
                isActive: true,
                participantCount: nextCount,
            };
        });
        return changed ? next : rooms;
    }, [connectedTabByAlias, rooms]);

    const liveActiveCount = useMemo(
        () =>
            connectedTabByAlias.size === 0
                ? activeCount
                : mergedRooms.reduce((acc, r) => acc + (r.isActive ? 1 : 0), 0),
        [activeCount, connectedTabByAlias.size, mergedRooms]
    );

    const visibleRooms = useMemo(() => {
        const keyword = searchText.trim().toLowerCase();
        return mergedRooms.filter((r) => {
            if (filterMode === 'active' && !r.isActive) return false;
            if (!keyword) return true;
            return (
                r.name.toLowerCase().includes(keyword) ||
                r.primaryAlias.toLowerCase().includes(keyword) ||
                r.aliases.some((a) => a.toLowerCase().includes(keyword))
            );
        });
    }, [filterMode, mergedRooms, searchText]);

    return {
        busy,
        rooms: mergedRooms,
        visibleRooms,
        activeCount: liveActiveCount,
        totalParticipants,
        hasLoaded,
        filterMode,
        setFilterMode,
        searchText,
        setSearchText,
        statusMsg,
        loadRooms,
    };
}
