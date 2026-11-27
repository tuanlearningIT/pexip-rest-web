import { memo, useCallback, useMemo, useState, type CSSProperties, type FC } from 'react';
import { Lock, RefreshCw, Search, Server, SlidersHorizontal, Users } from 'lucide-react';
import { useNodeParticipantCounts, useOpsAuth, useOpsInfra } from '@/context/OpsBackendContext';
import type { ClusterRoomOverview } from '@/types/pexip';
import { ClusterInfraFooter } from './ClusterInfraFooter';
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
    openAliases: ReadonlySet<string>;
    onOpenRoom: (room: ClusterRoomOverview) => void;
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
    openAliases,
    onOpenRoom,
    onRoomsLoaded,
    onLogResponse,
}) => {
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const [showCreds, setShowCreds] = useState(false);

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
        expanded: true,
        trackLastUpdated: false,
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

    if (collapsed) {
        return (
            <CollapsedClusterRail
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
        <aside className="cockpit-left" aria-label="Danh sách phòng & hạ tầng cụm">
            {/* Đầu Rail: Tiêu đề + Refresh */}
            <div style={styles.railHeader}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <Server size={13} color="var(--text-accent)" style={{ flexShrink: 0 }} />
                    <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>Phòng họp Cụm</strong>
                    {displayMgmt && (
                        <span className="ops-mono" style={styles.mgmtChip} title="Pexip Management Node">
                            {displayMgmt}
                        </span>
                    )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                    {!backendOnline && (
                        <button
                            type="button"
                            onClick={() => setShowCreds((v) => !v)}
                            className={`ops-icon-btn ${showCreds ? 'ops-icon-btn--active' : ''}`}
                            style={{ width: 24, height: 24 }}
                            title="Cấu hình đăng nhập Management Node (Standalone)"
                        >
                            <SlidersHorizontal size={12} />
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleManualRefresh}
                        className="ops-icon-btn"
                        style={{ width: 24, height: 24 }}
                        title="Quét lại danh sách phòng từ Pexip"
                    >
                        <RefreshCw size={12} className={busy ? 'ops-spin' : undefined} />
                    </button>
                </div>
            </div>

            {/* Standalone creds form (chỉ khi không có backend) */}
            {!backendOnline && showCreds && (
                <div style={styles.credsBox}>
                    <input
                        className="ops-input ops-input--sm"
                        value={mgmtNode}
                        onChange={(e) => setMgmtNode(e.target.value)}
                        placeholder="Management IP"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Admin User"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Admin Password"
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

            {/* Tìm kiếm + Lọc */}
            <div style={styles.searchSection}>
                <div className="ops-search-box" style={{ height: 'var(--ctrl-sm)' }}>
                    <Search size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                    <input
                        className="ops-bare-input"
                        style={styles.searchInput}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Tìm phòng, alias..."
                    />
                </div>
                <div className="ops-segmented" style={{ width: '100%' }}>
                    <button
                        type="button"
                        onClick={() => setFilterMode('active')}
                        className={`ops-segmented__btn${filterMode === 'active' ? ' ops-segmented__btn--active' : ''}`}
                        style={{ flex: 1 }}
                    >
                        Đang họp ({activeCount})
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilterMode('all')}
                        className={`ops-segmented__btn${filterMode === 'all' ? ' ops-segmented__btn--active' : ''}`}
                        style={{ flex: 1 }}
                    >
                        Tất cả ({rooms.length})
                    </button>
                </div>
            </div>

            {/* Danh sách phòng cuộn độc lập */}
            <div style={styles.roomList}>
                {!hasLoaded && busy ? (
                    <div style={styles.emptyState}>Đang tải danh sách VMR...</div>
                ) : visibleRooms.length === 0 ? (
                    <div style={styles.emptyState}>
                        {statusMsg?.text || (filterMode === 'active' ? 'Chưa có phòng đang họp.' : 'Không tìm thấy VMR.')}
                    </div>
                ) : (
                    visibleRooms.map((room) => {
                        const isOpen = openAliases.has(room.primaryAlias.trim().toLowerCase());
                        return (
                            <button
                                key={room.key}
                                type="button"
                                onClick={() => onOpenRoom(room)}
                                className={`ops-rail-room${isOpen ? ' ops-rail-room--open' : ''}`}
                                title={`Mở phòng ${room.name} (${room.primaryAlias})`}
                            >
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={styles.roomNameRow}>
                                        <span
                                            className={room.isActive ? 'ops-live-dot' : undefined}
                                            style={{
                                                width: 7,
                                                height: 7,
                                                borderRadius: '50%',
                                                flexShrink: 0,
                                                backgroundColor: room.isActive ? 'var(--status-success)' : 'var(--text-dim)',
                                            }}
                                        />
                                        <span style={styles.roomName}>{room.name}</span>
                                        {room.isLocked && <Lock size={10} color="var(--status-warning)" style={{ flexShrink: 0 }} />}
                                        {room.isRecording && (
                                            <span style={styles.recDot} title="Đang ghi hình Dual-Stream" />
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

            {/* Chân Rail: Sức khỏe Cụm MCU & Điểm cầu đang họp */}
            {backendOnline && (
                <ClusterInfraFooter
                    nodes={nodes}
                    license={license}
                    liveParticipantsCount={liveParticipantsCount}
                    nodeParticipantCounts={nodeCounts.byNode}
                />
            )}
        </aside>
    );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);

const styles: Record<string, CSSProperties> = {
    railHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: '9px 10px 7px',
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
    },
    mgmtChip: {
        fontSize: 10,
        color: 'var(--text-muted)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        padding: '1px 5px',
        borderRadius: 4,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    credsBox: {
        padding: '8px 10px',
        borderBottom: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    searchSection: {
        padding: '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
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
        padding: '6px 7px',
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
    },
    emptyState: {
        padding: '18px 10px',
        textAlign: 'center',
        fontSize: 11.5,
        color: 'var(--text-muted)',
    },
    roomNameRow: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
    },
    roomName: {
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomAlias: {
        fontSize: 10.5,
        color: 'var(--text-dim)',
        marginTop: 2,
        paddingLeft: 13,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomCountPill: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        padding: '2px 6px',
        borderRadius: 99,
        fontSize: 10.5,
        fontWeight: 700,
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        color: 'var(--text-secondary)',
        flexShrink: 0,
    },
    recDot: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        backgroundColor: 'var(--status-danger)',
        boxShadow: '0 0 0 2px var(--status-danger-ring)',
        flexShrink: 0,
    },
};
