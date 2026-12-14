import { memo, useCallback, useMemo, useState, type FC } from 'react';
import { Lock, Plus } from 'lucide-react';
import { useNodeParticipantCounts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import { PaneRowResizer } from '@/components/PaneRowResizer';
import { useResizablePaneHeight } from '@/hooks/useResizablePaneHeight';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { ClusterMcuPane } from './ClusterMcuPane';
import { PaneSearchInput } from '@/components/PaneSearchInput';
import { useClusterRooms } from './useClusterRooms';

const EMPTY_CELL = '—';
const MCU_PANE_HEIGHT_KEY = 'pexip_ops_left_mcu_pane_h_v1';

function formatStartTime(iso?: string): string {
    if (!iso) return EMPTY_CELL;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return EMPTY_CELL;
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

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
    const {
        paneRef: mcuPaneRef,
        height: mcuHeight,
        startResize: startResizeMcu,
        resetHeight: resetMcuHeight,
    } = useResizablePaneHeight<HTMLElement>({ storageKey: MCU_PANE_HEIGHT_KEY });

    const {
        busy,
        rooms,
        visibleRooms,
        activeCount,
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

    const handleManualRefresh = useCallback(() => {
        void loadRooms(false);
    }, [loadRooms]);

    const handleToggleCreds = useCallback(() => {
        setShowCreds((v) => !v);
    }, []);

    if (collapsed) {
        return null;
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
                paneRef={mcuPaneRef}
                paneHeight={mcuHeight}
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

            <PaneRowResizer
                label="Kéo để đổi chiều cao MCUS"
                onPointerDown={startResizeMcu}
                onReset={resetMcuHeight}
            />

            {/* TẦNG 2 (FLEX: 1): Danh sách Conferences */}
            <section className="flex-1 min-h-0 flex flex-col overflow-hidden" aria-label="Conferences">
                <div className="rmx-pane-header rmx-pane-header--wrap">
                    <span className="whitespace-nowrap">Conferences ({activeCount})</span>
                    <PaneSearchInput
                        value={searchText}
                        onChange={setSearchText}
                        placeholder="Tìm phòng, alias..."
                        clearLabel="Xóa tìm kiếm phòng họp"
                    />
                    {onAddTab && (
                        <button
                            type="button"
                            onClick={onAddTab}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0 ml-auto"
                            title="Mở tab phòng họp thủ công mới"
                            aria-label="Mở tab phòng họp thủ công mới"
                        >
                            <Plus size={12} />
                        </button>
                    )}
                </div>
                {/* Lọc Đang họp / Tất cả */}
                <div className="rmx-pane-toolbar flex-col items-stretch gap-0.5 p-0.5">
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
                <div className="rmx-grid-wrap flex-1 min-h-0">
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
                        <table className="rmx-grid">
                            <thead>
                                <tr>
                                    <th>Display Name</th>
                                    <th>Alias</th>
                                    <th>Users</th>
                                    <th>Start</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleRooms.map((room) => {
                                    const isSelected =
                                        Boolean(activeAlias) &&
                                        (room.primaryAlias.trim().toLowerCase() === activeAlias ||
                                            room.aliases.some((a) => a.trim().toLowerCase() === activeAlias));
                                    const startLabel = formatStartTime(room.startTime);
                                    return (
                                        <tr
                                            key={room.key}
                                            tabIndex={0}
                                            onClick={() => onOpenRoom(room)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    onOpenRoom(room);
                                                }
                                            }}
                                            className={isSelected ? 'rmx-row--selected' : undefined}
                                            title={`Mở phòng ${room.name} (${room.primaryAlias})`}
                                        >
                                            <td>
                                                <div className="rmx-cell-inner">
                                                    <span
                                                        className={`shrink-0 ${
                                                            room.recordingStatus === 'error'
                                                                ? 'ops-dot ops-dot--error'
                                                                : room.recordingStatus === 'starting' ||
                                                                    room.recordingStatus === 'reconnecting'
                                                                    ? 'ops-dot ops-dot--connecting'
                                                                    : room.isActive
                                                                        ? 'ops-dot ops-dot--connected'
                                                                        : 'ops-dot ops-dot--disconnected'
                                                        }`}
                                                    />
                                                    <span className="rmx-cell-text">{room.name}</span>
                                                    {room.isLocked && (
                                                        <Lock size={10} className="text-[var(--status-warning)] shrink-0" />
                                                    )}
                                                    {room.isRecording && (
                                                        <span
                                                            className="w-1.5 h-1.5 rounded-full bg-[var(--status-danger)] shrink-0"
                                                            title="Đang ghi hình Dual-Stream"
                                                        />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="ops-mono">{room.primaryAlias}</td>
                                            <td className="rmx-cell--num">{room.participantCount}</td>
                                            <td className="ops-tabular">{startLabel}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </section>
        </aside>
    );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);
