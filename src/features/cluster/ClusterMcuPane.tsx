import { memo, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    ChevronDown,
    ChevronRight,
    Cpu,
    RefreshCw,
    Search,
    Server,
    SlidersHorizontal,
    X,
} from 'lucide-react';
import type { ConferencingNode } from '@contracts/cluster';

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
                                <table style={styles.miniTable}>
                                    <thead>
                                        <tr>
                                            <th style={{ ...styles.th, minWidth: 74 }}>Tên Node</th>
                                            <th style={{ ...styles.th, minWidth: 80 }}>IP</th>
                                            <th style={{ ...styles.th, textAlign: 'right', width: 34 }}>Tải</th>
                                            <th style={{ ...styles.th, textAlign: 'right', width: 32 }}>Điểm</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredNodes.map((n) => {
                                            const onNodeCount =
                                                nodeParticipantCounts[n.name.trim().toLowerCase()] ??
                                                (n.ip ? nodeParticipantCounts[n.ip.trim().toLowerCase()] : undefined) ??
                                                0;
                                            const loadColor =
                                                n.mediaLoad > 80
                                                    ? 'var(--badge-red-text)'
                                                    : n.mediaLoad > 55
                                                        ? 'var(--badge-amber-text)'
                                                        : 'var(--badge-emerald-text)';
                                            return (
                                                <tr
                                                    key={n.id}
                                                    style={styles.tr}
                                                    title={`${n.name} (${n.ip || '—'}) · ${n.role} · ${n.location} · ${onNodeCount} điểm cầu`}
                                                >
                                                    <td style={styles.td}>
                                                        <div style={styles.nodeCell}>
                                                            <Cpu
                                                                size={10}
                                                                color={
                                                                    n.maintenance
                                                                        ? 'var(--status-warning)'
                                                                        : 'var(--text-success)'
                                                                }
                                                                style={{ flexShrink: 0 }}
                                                            />
                                                            <span style={styles.nodeName}>{n.name}</span>
                                                        </div>
                                                    </td>
                                                    <td style={styles.td}>
                                                        <span className="ops-mono" style={styles.nodeIp}>
                                                            {n.ip || '—'}
                                                        </span>
                                                    </td>
                                                    <td style={{ ...styles.td, textAlign: 'right' }} className="ops-tabular">
                                                        <span style={{ color: loadColor, fontWeight: 700, fontSize: 10.5 }}>
                                                            {n.mediaLoad}%
                                                        </span>
                                                    </td>
                                                    <td style={{ ...styles.td, textAlign: 'right' }} className="ops-tabular">
                                                        <strong
                                                            style={{
                                                                color:
                                                                    onNodeCount > 0
                                                                        ? 'var(--text-primary)'
                                                                        : 'var(--text-dim)',
                                                            }}
                                                        >
                                                            {onNodeCount}
                                                        </strong>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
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
        maxHeight: 150,
        overflowY: 'auto',
        overflowX: 'auto',
    },
    miniTable: {
        width: '100%',
        minWidth: 220,
        borderCollapse: 'collapse',
        fontSize: 11,
    },
    th: {
        position: 'sticky',
        top: 0,
        zIndex: 1,
        padding: '3px 5px',
        fontSize: 10,
        fontWeight: 700,
        color: 'var(--text-muted)',
        backgroundColor: 'var(--rmx-table-head-bg)',
        borderBottom: '1px solid var(--border-subtle)',
        textAlign: 'left',
        whiteSpace: 'nowrap',
    },
    tr: {
        borderBottom: '1px solid var(--border-subtle)',
    },
    td: {
        padding: '4px 7px',
        verticalAlign: 'middle',
        whiteSpace: 'nowrap',
    },
    nodeCell: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
    },
    nodeName: {
        fontSize: 11,
        fontWeight: 600,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    nodeIp: {
        fontSize: 9.5,
        color: 'var(--text-dim)',
        lineHeight: 1.2,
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
