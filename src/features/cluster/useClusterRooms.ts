import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchClusterRoomsOverviewApi, opsApi } from '@/services';
import type { ClusterRoomOverview } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

interface UseClusterRoomsParams {
    backendOnline: boolean;
    mgmtNode: string;
    username: string;
    password: string;
    expanded: boolean;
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
            x.startTime !== y.startTime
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

    // Tự động tải danh sách phòng ngay khi mở Sidebar ở chế độ Backend (không cần bấm Làm mới thủ công)
    useEffect(() => {
        if (!backendOnline || !expanded || didInitialLoadRef.current) return;
        didInitialLoadRef.current = true;
        queueMicrotask(() => {
            void loadRooms(true);
        });
    }, [backendOnline, expanded, loadRooms]);

    useEffect(() => {
        if ((!autoRefresh && !backendOnline) || !expanded) return;
        let lastRunAt = Date.now();
        const intervalMs = backendOnline ? 30_000 : 10_000;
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

    const visibleRooms = useMemo(() => {
        const keyword = searchText.trim().toLowerCase();
        return rooms.filter((r) => {
            if (filterMode === 'active' && !r.isActive) return false;
            if (!keyword) return true;
            return (
                r.name.toLowerCase().includes(keyword) ||
                r.primaryAlias.toLowerCase().includes(keyword) ||
                r.aliases.some((a) => a.toLowerCase().includes(keyword))
            );
        });
    }, [filterMode, rooms, searchText]);

    return {
        busy,
        rooms,
        visibleRooms,
        activeCount,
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
