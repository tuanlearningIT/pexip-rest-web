import { memo, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    ChevronDown,
    ChevronRight,
    RefreshCw,
    Search,
    Server,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import type { ConferencingNode } from '@contracts/cluster';
import { LOAD_THRESHOLDS } from '@/constants/layout';

function getLoadStyle(loadPct: number, backendOnline: boolean, maintenance: boolean) {
    const isCritical = loadPct > LOAD_THRESHOLDS.criticalPct;
    const isWarning = !isCritical && loadPct > LOAD_THRESHOLDS.warningPct;
    return {
        barColor: isCritical
            ? 'var(--status-danger)'
            : isWarning
                ? 'var(--status-warning)'
                : 'var(--status-success)',
        textColor: isCritical
            ? 'var(--badge-red-text)'
            : isWarning
                ? 'var(--badge-amber-text)'
                : 'var(--text-secondary)',
        dotClass: !backendOnline
            ? 'ops-dot ops-dot--sm ops-dot--disconnected'
            : isCritical
                ? 'ops-dot ops-dot--sm ops-dot--error'
                : maintenance || isWarning
                    ? 'ops-dot ops-dot--sm ops-dot--warning'
                    : 'ops-dot ops-dot--sm ops-dot--connected',
    };
}

interface ClusterMcuPaneProps {
    backendOnline: boolean;
    displayMgmt: string;
    nodes: readonly ConferencingNode[];
    nodeParticipantCounts: Readonly<Record<string, number>>;
    busy: boolean;
    showCreds: boolean;
    onToggleCreds: () => void;
    onRefresh: () => void;
}

const ClusterMcuPaneComponent: FC<ClusterMcuPaneProps> = ({
    backendOnline,
    displayMgmt,
    nodes,
    nodeParticipantCounts,
    busy,
    showCreds,
    onToggleCreds,
    onRefresh,
}) => {
    const [collapsed, setCollapsed] = useState(false);
    const [searchText, setSearchText] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    const filteredNodes = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        if (!q) return nodes;
        return nodes.filter(
            (n) =>
                n.name.toLowerCase().includes(q) ||
                (n.ip ?? '').toLowerCase().includes(q) ||
                (n.location ?? '').toLowerCase().includes(q)
        );
    }, [nodes, searchText]);

    return (
        <section style={styles.pane} aria-label="MCUS">
            <div className="rmx-pane-header">
                <button
                    type="button"
                    onClick={() => setCollapsed((v) => !v)}
                    style={styles.headerToggle}
                    title={collapsed ? 'Mở rộng danh sách MCUS' : 'Thu gọn danh sách MCUS'}
                >
                    {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <Server size={11} />
                    <span>MCUS ({nodes.length || (displayMgmt ? 1 : 0)})</span>
                </button>
                <div style={styles.headerActions}>
                    {!backendOnline && (
                        <button
                            type="button"
                            onClick={onToggleCreds}
                            className={`ops-icon-btn ${showCreds ? 'ops-icon-btn--active' : ''}`}
                            style={styles.tinyIconBtn}
                            title="Cấu hình đăng nhập Management Node (Standalone)"
                        >
                            <SlidersHorizontal size={11} />
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onRefresh}
                        className="ops-icon-btn"
                        style={styles.tinyIconBtn}
                        title="Làm mới trạng thái Node & Phòng họp"
                    >
                        <RefreshCw size={11} className={busy ? 'ops-spin' : undefined} />
                    </button>
                </div>
            </div>

            {!collapsed && (
                <>
                    {nodes.length > 0 && (
                        <div style={styles.searchBar}>
                            <div className="ops-search-box" style={styles.findBox}>
                                <Search size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                                <input
                                    ref={searchInputRef}
                                    className="ops-bare-input"
                                    style={styles.searchInput}
                                    value={searchText}
                                    onChange={(e) => setSearchText(e.target.value)}
                                    placeholder="Tìm node, IP..."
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
                                        aria-label="Xóa tìm kiếm máy chủ node"
                                    >
                                        <X size={11} />
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                    <div style={styles.body}>
                        {nodes.length > 0 ? (
                            filteredNodes.length > 0 ? (
                                <div style={styles.nodeList}>
                                    <div style={styles.listHead}>
                                        <span style={{ flex: 1, minWidth: 0 }}>Node</span>
                                        <span style={{ textAlign: 'right' }}>Tải</span>
                                        <span style={{ width: 24, textAlign: 'right' }}>Điểm</span>
                                    </div>
                                    {filteredNodes.map((n) => {
                                        const onNodeCount =
                                            nodeParticipantCounts[n.name.trim().toLowerCase()] ??
                                            (n.ip ? nodeParticipantCounts[n.ip.trim().toLowerCase()] : undefined) ??
                                            0;
                                        const loadPct = Math.max(0, Math.min(100, Math.round(n.mediaLoad)));
                                        const loadStyle = getLoadStyle(loadPct, backendOnline, Boolean(n.maintenance));
                                        return (
                                            <div
                                                key={n.id}
                                                style={styles.nodeRow}
                                                title={`${n.name} (${n.ip || '—'}) · ${n.role} · ${n.location} · ${onNodeCount} điểm cầu${n.maintenance ? ' · Đang bảo trì' : ''}`}
                                            >
                                                <div style={styles.nodeCell}>
                                                    <span className={loadStyle.dotClass} style={{ marginTop: 4 }} />
                                                    <div style={styles.nodeTextStack}>
                                                        <span style={styles.nodeName}>{n.name}</span>
                                                        {n.ip && (
                                                            <span className="ops-mono ops-tabular" style={styles.nodeIp}>
                                                                {n.ip}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div style={styles.loadCol}>
                                                    <div className="ops-mcu-bar-track" style={styles.loadTrack}>
                                                        <div
                                                            style={{
                                                                ...styles.loadFill,
                                                                width: `${loadPct}%`,
                                                                backgroundColor: loadStyle.barColor,
                                                            }}
                                                        />
                                                    </div>
                                                    <span
                                                        className="ops-tabular"
                                                        style={{
                                                            ...styles.loadPctText,
                                                            color: loadStyle.textColor,
                                                        }}
                                                    >
                                                        {loadPct}%
                                                    </span>
                                                </div>
                                                <strong
                                                    className="ops-tabular"
                                                    style={{
                                                        ...styles.countCol,
                                                        color:
                                                            onNodeCount > 0
                                                                ? 'var(--text-primary)'
                                                                : 'var(--text-dim)',
                                                    }}
                                                    title={`${onNodeCount} điểm cầu đang kết nối trên ${n.name}`}
                                                >
                                                    {onNodeCount}
                                                </strong>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div style={styles.emptySearch}>Không tìm thấy Node khớp.</div>
                            )
                        ) : (
                            <div style={styles.mgmtFallback}>
                                <span style={{ color: 'var(--text-muted)' }}>Mgmt Node:</span>
                                <span className="ops-mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                                    {displayMgmt || 'Chưa cấu hình'}
                                </span>
                            </div>
                        )}
                    </div>
                </>
            )}
        </section>
    );
};

export const ClusterMcuPane = memo(ClusterMcuPaneComponent);

const styles: Record<string, CSSProperties> = {
    pane: {
        borderBottom: '1px solid var(--border-default)',
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        backgroundColor: 'var(--surface-panel)',
    },
    headerToggle: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        fontSize: 11,
        fontWeight: 700,
        padding: 0,
        cursor: 'pointer',
    },
    headerActions: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
    },
    tinyIconBtn: {
        width: 20,
        height: 20,
        border: 'none',
    },
    searchBar: {
        padding: '4px 6px',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    findBox: {
        height: 23,
        padding: '0 6px',
        borderRadius: 'var(--radius-sm)',
    },
    searchInput: {
        border: 'none',
        outline: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11,
        width: '100%',
    },
    emptySearch: {
        padding: '10px 8px',
        textAlign: 'center',
        fontSize: 11,
        color: 'var(--text-muted)',
    },
    body: {
        maxHeight: 168,
        overflowY: 'auto',
        overflowX: 'hidden',
    },
    nodeList: {
        display: 'flex',
        flexDirection: 'column',
    },
    listHead: {
        position: 'sticky',
        top: 0,
        zIndex: 1,
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '3px 6px',
        fontSize: 'var(--text-2xs)',
        fontWeight: 600,
        color: 'var(--text-muted)',
        backgroundColor: 'var(--rmx-table-head-bg)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    nodeRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 4,
        padding: '4px 6px',
        borderBottom: '1px solid var(--border-subtle)',
    },
    nodeCell: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: 5,
        minWidth: 0,
        flex: 1,
    },
    nodeTextStack: {
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        lineHeight: 1.25,
    },
    nodeName: {
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    nodeIp: {
        fontSize: 'var(--text-2xs)',
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    loadCol: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 4,
        flexShrink: 0,
    },
    loadTrack: {
        width: 24,
        height: 4,
        backgroundColor: 'var(--surface-elevated)',
        overflow: 'hidden',
        flexShrink: 0,
    },
    loadFill: {
        height: '100%',
        transition: 'width 0.2s ease',
    },
    loadPctText: {
        minWidth: 26,
        textAlign: 'right',
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
    },
    countCol: {
        width: 24,
        textAlign: 'right',
        fontSize: 'var(--text-xs)',
        fontWeight: 700,
        flexShrink: 0,
    },
    mgmtFallback: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        padding: '6px 8px',
        fontSize: 11,
    },
};
