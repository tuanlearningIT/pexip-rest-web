import { memo, useCallback, useMemo, useRef, useState, type FC } from 'react';
import { Lock, Plus, Radio, Search, Users, X } from 'lucide-react';
import { useNodeParticipantCounts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { ClusterMcuPane } from './ClusterMcuPane';
import { CollapsedClusterRail } from './CollapsedClusterRail';
import { useClusterRooms } from './useClusterRooms';

interface ClusterSidebarProps {
    collapsed: boolean;
    onToggleCollapse: () => void;
    mgmtNode: string;
    setMgmtNode: (val: string) => void;
    username: string;
    setUsername: (val: string) => void;
    password: string;
    setPassword: (val: string) => void;
    activeAlias: string;
    tabSummaries?: Readonly<Record<string, RoomTabSummary>>;
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onAddTab?: () => void;
    onRoomsLoaded?: (rooms: ClusterRoomOverview[]) => void;
    onLogResponse?: (text: string) => void;
}

const ClusterSidebarComponent: FC<ClusterSidebarProps> = ({
    collapsed,
    onToggleCollapse,
    mgmtNode,
    setMgmtNode,
    username,
    setUsername,
    password,
    setPassword,
    activeAlias,
    tabSummaries,
    onOpenRoom,
    onAddTab,
    onRoomsLoaded,
    onLogResponse,
}) => {
    const { backendOnline } = useOpsAuth();
    const { platforms } = useOpsInfra();
    const [showCreds, setShowCreds] = useState(false);
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    const {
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
    } = useClusterRooms({
        backendOnline,
        mgmtNode,
        username,
        password,
        expanded: !collapsed,
        tabSummaries,
        onRoomsLoaded,
        onLogResponse,
    });

    const nodes = useMemo(() => platforms.flatMap((p) => p.nodes), [platforms]);
    const nodeCounts = useNodeParticipantCounts(backendOnline);
    const displayMgmt = backendOnline ? platforms[0]?.managementNode || mgmtNode : mgmtNode;
    const liveParticipantsCount = backendOnline
        ? Math.max(nodeCounts.total, totalParticipants)
        : totalParticipants;

    const handleManualRefresh = useCallback(() => {
        void loadRooms(false);
    }, [loadRooms]);

    const handleToggleCreds = useCallback(() => {
        setShowCreds((v) => !v);
    }, []);

    if (collapsed) {
        return (
            <CollapsedClusterRail
                backendOnline={backendOnline}
                activeCount={activeCount}
                totalParticipants={liveParticipantsCount}
                busy={busy}
                nodes={nodes}
                onExpand={onToggleCollapse}
                onRefresh={handleManualRefresh}
            />
        );
    }

    return (
        <aside className="cockpit-left" aria-label="MCUS và Danh sách Conferences">
            {/* TẦNG 1: Máy chủ Node */}
            <ClusterMcuPane
                backendOnline={backendOnline}
                displayMgmt={displayMgmt}
                nodes={nodes}
                nodeParticipantCounts={nodeCounts.byNode}
                busy={busy}
                showCreds={showCreds}
                onToggleCreds={handleToggleCreds}
                onRefresh={handleManualRefresh}
            />

            {/* Standalone credentials form */}
            {!backendOnline && showCreds && (
                <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] flex flex-col gap-1.5">
                    <input
                        className="ops-input ops-input--sm"
                        value={mgmtNode}
                        onChange={(e) => setMgmtNode(e.target.value)}
                        placeholder="IP Management"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Tài khoản quản trị"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mật khẩu quản trị"
                    />
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleManualRefresh}
                        className="ops-btn ops-btn--xs ops-btn--primary"
                    >
                        Tải danh sách
                    </button>
                </div>
            )}

            {/* TẦNG 2 (FLEX: 1): Danh sách Conferences */}
            <section className="flex-1 min-h-0 flex flex-col overflow-hidden" aria-label="Conferences">
                <div className="rmx-pane-header">
                    <div className="flex items-center gap-[5px] min-w-0">
                        <Radio size={11} />
                        <span className="truncate">Conferences ({activeCount})</span>
                    </div>
                    {onAddTab && (
                        <button
                            type="button"
                            onClick={onAddTab}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                            title="Mở tab phòng họp thủ công mới"
                            aria-label="Mở tab phòng họp thủ công mới"
                        >
                            <Plus size={12} />
                        </button>
                    )}
                </div>

                {/* Tìm kiếm & Lọc Đang họp / Tất cả */}
                <div className="rmx-pane-toolbar flex-col items-stretch gap-[5px] px-[7px] py-1.5">
                    <div className="ops-search-box h-[25px] px-[7px]">
                        <Search size={11} className="text-[var(--text-dim)] shrink-0" />
                        <input
                            ref={searchInputRef}
                            className="ops-bare-input border-0 outline-none bg-transparent text-[var(--text-primary)] text-[11.5px] w-full"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            placeholder="Tìm phòng, alias..."
                        />
                        {searchText && (
                            <button
                                type="button"
                                className="ops-search-clear"
                                onClick={() => {
                                    setSearchText('');
                                    searchInputRef.current?.focus();
                                }}
                                title="Xóa từ khóa tìm kiếm"
                                aria-label="Xóa tìm kiếm phòng họp"
                            >
                                <X size={11} />
                            </button>
                        )}
                    </div>
                    <div className="ops-segmented w-full">
                        <button
                            type="button"
                            onClick={() => setFilterMode('active')}
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1 py-0.5 truncate${filterMode === 'active' ? ' ops-segmented__btn--active' : ''}`}
                            title={`Đang họp (${activeCount})`}
                        >
                            Đang họp ({activeCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterMode('all')}
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1 py-0.5 truncate${filterMode === 'all' ? ' ops-segmented__btn--active' : ''}`}
                            title={`Tất cả (${rooms.length})`}
                        >
                            Tất cả ({rooms.length})
                        </button>
                    </div>
                </div>

                {/* Danh sách phòng họp */}
                <div className="flex-1 min-h-0 overflow-y-auto px-1.5 py-1 flex flex-col gap-0.5">
                    {!hasLoaded && busy ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            Đang tải danh sách VMR...
                        </div>
                    ) : visibleRooms.length === 0 ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            {statusMsg?.tone === 'error'
                                ? statusMsg.text
                                : searchText.trim()
                                    ? 'Không tìm thấy phòng họp khớp.'
                                    : filterMode === 'active'
                                        ? 'Chưa có phòng đang họp.'
                                        : rooms.length === 0 && statusMsg?.text
                                            ? statusMsg.text
                                            : 'Không tìm thấy VMR.'}
                        </div>
                    ) : (
                        visibleRooms.map((room) => {
                            const isSelected =
                                Boolean(activeAlias) &&
                                (room.primaryAlias.trim().toLowerCase() === activeAlias ||
                                    room.aliases.some((a) => a.trim().toLowerCase() === activeAlias));
                            return (
                                <button
                                    key={room.key}
                                    type="button"
                                    onClick={() => onOpenRoom(room)}
                                    className={`ops-rail-room px-[7px] py-[5px]${isSelected ? ' ops-rail-room--open' : ''}`}
                                    title={`Mở phòng ${room.name} (${room.primaryAlias})`}
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-[5px] min-w-0">
                                            <span
                                                className={
                                                    room.recordingStatus === 'error'
                                                        ? 'ops-dot ops-dot--error'
                                                        : room.recordingStatus === 'starting' ||
                                                            room.recordingStatus === 'reconnecting'
                                                            ? 'ops-dot ops-dot--connecting'
                                                            : room.isActive
                                                                ? 'ops-dot ops-dot--connected'
                                                                : 'ops-dot ops-dot--disconnected'
                                                }
                                            />
                                            <span className="text-[11.5px] font-semibold truncate">
                                                {room.name}
                                            </span>
                                            {room.isLocked && (
                                                <Lock
                                                    size={10}
                                                    className="text-[var(--status-warning)] shrink-0"
                                                />
                                            )}
                                            {room.isRecording && (
                                                <span
                                                    className="w-1.5 h-1.5 rounded-full bg-[var(--status-danger)] shadow-[0_0_0_2px_var(--status-danger-ring)] shrink-0"
                                                    title="Đang ghi hình Dual-Stream"
                                                />
                                            )}
                                        </div>
                                        <div className="ops-mono text-[10px] text-[var(--text-dim)] mt-[1px] pl-3 truncate">
                                            {room.primaryAlias}
                                        </div>
                                    </div>
                                    <div className="ops-tabular inline-flex items-center gap-[3px] px-[5px] py-[1px] text-[10px] font-bold bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-secondary)] shrink-0">
                                        <Users size={10} />
                                        <span>{room.participantCount}</span>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </section>
        </aside>
    );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);
