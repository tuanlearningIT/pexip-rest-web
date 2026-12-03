import { memo, useCallback, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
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
                <div style={styles.credsBox}>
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
            <section style={styles.conferencesPane} aria-label="Conferences">
                <div className="rmx-pane-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                        <Radio size={11} />
                        <span style={styles.paneTitle}>Conferences ({activeCount})</span>
                    </div>
                    {onAddTab && (
                        <button
                            type="button"
                            onClick={onAddTab}
                            className="ops-icon-btn"
                            style={{ width: 20, height: 20, border: 'none' }}
                            title="Mở tab phòng họp thủ công mới"
                        >
                            <Plus size={12} />
                        </button>
                    )}
                </div>

                {/* Tìm kiếm & Lọc Đang họp / Tất cả */}
                <div className="rmx-pane-toolbar" style={styles.confToolbar}>
                    <div className="ops-search-box" style={styles.findBox}>
                        <Search size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                        <input
                            ref={searchInputRef}
                            className="ops-bare-input"
                            style={styles.searchInput}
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
                    <div className="ops-segmented" style={{ width: '100%' }}>
                        <button
                            type="button"
                            onClick={() => setFilterMode('active')}
                            className={`ops-segmented__btn${filterMode === 'active' ? ' ops-segmented__btn--active' : ''}`}
                            style={styles.segBtn}
                            title={`Đang họp (${activeCount})`}
                        >
                            Đang họp ({activeCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterMode('all')}
                            className={`ops-segmented__btn${filterMode === 'all' ? ' ops-segmented__btn--active' : ''}`}
                            style={styles.segBtn}
                            title={`Tất cả (${rooms.length})`}
                        >
                            Tất cả ({rooms.length})
                        </button>
                    </div>
                </div>

                {/* Danh sách phòng họp */}
                <div style={styles.roomList}>
                    {!hasLoaded && busy ? (
                        <div style={styles.emptyState}>Đang tải danh sách VMR...</div>
                    ) : visibleRooms.length === 0 ? (
                        <div style={styles.emptyState}>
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
                                    className={`ops-rail-room${isSelected ? ' ops-rail-room--open' : ''}`}
                                    style={styles.roomBtn}
                                    title={`Mở phòng ${room.name} (${room.primaryAlias})`}
                                >
                                    <div style={{ minWidth: 0, flex: 1 }}>
                                        <div style={styles.roomNameRow}>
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
                                            <span style={styles.roomName}>{room.name}</span>
                                            {room.isLocked && (
                                                <Lock
                                                    size={10}
                                                    color="var(--status-warning)"
                                                    style={{ flexShrink: 0 }}
                                                />
                                            )}
                                            {room.isRecording && (
                                                <span
                                                    style={styles.recDot}
                                                    title="Đang ghi hình Dual-Stream"
                                                />
                                            )}
                                        </div>
                                        <div className="ops-mono" style={styles.roomAlias}>
                                            {room.primaryAlias}
                                        </div>
                                    </div>
                                    <div style={styles.roomCountPill} className="ops-tabular">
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

const styles: Record<string, CSSProperties> = {
    credsBox: {
        padding: '8px 10px',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    conferencesPane: {
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    },
    paneTitle: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    confToolbar: {
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 5,
        padding: '6px 7px',
    },
    findBox: {
        height: 25,
        padding: '0 7px',
        borderRadius: 'var(--radius-sm)',
    },
    segBtn: {
        flex: 1,
        minWidth: 0,
        fontSize: 10.5,
        padding: '2px 4px',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    searchInput: {
        border: 'none',
        outline: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        width: '100%',
    },
    roomList: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: '4px 6px',
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
    },
    roomBtn: {
        padding: '5px 7px',
        borderRadius: 'var(--radius-sm)',
    },
    emptyState: {
        padding: '14px 10px',
        textAlign: 'center',
        fontSize: 11.5,
        color: 'var(--text-muted)',
    },
    roomNameRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
    },
    roomName: {
        fontSize: 11.5,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomAlias: {
        fontSize: 10,
        color: 'var(--text-dim)',
        marginTop: 1,
        paddingLeft: 12,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomCountPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        padding: '1px 5px',
        borderRadius: 'var(--radius-sm)',
        fontSize: 10,
        fontWeight: 700,
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        color: 'var(--text-secondary)',
        flexShrink: 0,
    },
    recDot: {
        width: 6,
        height: 6,
        borderRadius: '50%',
        backgroundColor: 'var(--status-danger)',
        boxShadow: '0 0 0 2px var(--status-danger-ring)',
        flexShrink: 0,
    },
};
