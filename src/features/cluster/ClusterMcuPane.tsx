import { memo, useMemo, useRef, useState, type FC } from 'react';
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
        <section
            className="border-b border-[var(--border-default)] flex flex-col shrink-0 bg-[var(--surface-panel)]"
            aria-label="MCUS"
        >
            <div className="rmx-pane-header">
                <button
                    type="button"
                    onClick={() => setCollapsed((v) => !v)}
                    className="inline-flex items-center gap-1.5 border-0 bg-transparent text-inherit text-[11px] font-bold p-0 cursor-pointer"
                    title={collapsed ? 'Mở rộng danh sách MCUS' : 'Thu gọn danh sách MCUS'}
                >
                    {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <Server size={11} />
                    <span>MCUS ({nodes.length || (displayMgmt ? 1 : 0)})</span>
                </button>
                <div className="inline-flex items-center gap-0.5">
                    {!backendOnline && (
                        <button
                            type="button"
                            onClick={onToggleCreds}
                            className={`ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0 ${showCreds ? 'ops-icon-btn--active' : ''}`}
                            title="Cấu hình đăng nhập Management Node (Standalone)"
                            aria-label="Cấu hình đăng nhập Management Node"
                        >
                            <SlidersHorizontal size={12} />
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onRefresh}
                        className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                        title="Làm mới trạng thái Node & Phòng họp"
                        aria-label="Làm mới trạng thái Node và Phòng họp"
                    >
                        <RefreshCw size={12} className={busy ? 'ops-spin' : undefined} />
                    </button>
                </div>
            </div>

            {!collapsed && (
                <>
                    {nodes.length > 0 && (
                        <div className="px-1.5 py-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)]">
                            <div className="ops-search-box h-[23px] px-1.5">
                                <Search size={11} color="var(--text-dim)" className="shrink-0" />
                                <input
                                    ref={searchInputRef}
                                    className="ops-bare-input w-full bg-transparent text-[var(--text-primary)] text-[11px]"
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
                    <div className="max-h-[168px] overflow-y-auto overflow-x-hidden">
                        {nodes.length > 0 ? (
                            filteredNodes.length > 0 ? (
                                <div className="flex flex-col min-w-0">
                                    {filteredNodes.map((n) => {
                                        const onNodeCount =
                                            nodeParticipantCounts[n.name.trim().toLowerCase()] ??
                                            (n.ip ? nodeParticipantCounts[n.ip.trim().toLowerCase()] : undefined) ??
                                            0;
                                        const loadPct = Math.max(0, Math.min(100, Math.round(n.mediaLoad)));
                                        const loadStyle = getLoadStyle(
                                            loadPct,
                                            backendOnline,
                                            Boolean(n.maintenance)
                                        );
                                        return (
                                            <div
                                                key={n.id}
                                                className="flex items-center justify-between gap-1.5 min-w-0 px-2 py-1 border-b border-[var(--border-subtle)] hover:bg-[var(--surface-sub)]"
                                                title={`${n.name} (${n.ip || '—'}) · ${n.role} · ${n.location} · ${onNodeCount} điểm cầu${n.maintenance ? ' · Đang bảo trì' : ''}`}
                                            >
                                                <div className="flex items-start gap-1.5 min-w-0 flex-1">
                                                    <span className={`${loadStyle.dotClass} mt-1`} />
                                                    <div className="flex flex-col min-w-0 leading-tight">
                                                        <span className="text-[length:var(--text-xs)] font-semibold text-[var(--text-primary)] truncate">
                                                            {n.name}
                                                        </span>
                                                        {n.ip && (
                                                            <span className="ops-mono ops-tabular text-[length:var(--text-2xs)] text-[var(--text-dim)] truncate">
                                                                {n.ip}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="flex flex-col items-end gap-0.5 shrink-0">
                                                    <div className="flex items-center gap-1">
                                                    <div className="ops-mcu-bar-track w-8 h-1 bg-[var(--surface-elevated)] overflow-hidden shrink-0">
                                                        <div
                                                            className="h-full transition-[width] duration-200"
                                                            style={{
                                                                width: `${loadPct}%`,
                                                                backgroundColor: loadStyle.barColor,
                                                            }}
                                                        />
                                                    </div>
                                                    <span
                                                        className="ops-tabular min-w-[28px] text-right text-[length:var(--text-xs)] font-semibold"
                                                        style={{ color: loadStyle.textColor }}
                                                    >
                                                        {loadPct}%
                                                    </span>
                                                    </div>
                                                    <span
                                                        className={`ops-tabular text-[length:var(--text-2xs)] whitespace-nowrap ${
                                                            onNodeCount > 0
                                                                ? 'text-[var(--text-secondary)] font-semibold'
                                                                : 'text-[var(--text-dim)]'
                                                        }`}
                                                        title={`${onNodeCount} điểm cầu đang kết nối trên ${n.name}`}
                                                    >
                                                        {onNodeCount} điểm
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="px-2 py-2.5 text-center text-[11px] text-[var(--text-muted)]">
                                    Không tìm thấy Node khớp.
                                </div>
                            )
                        ) : (
                            <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 text-[11px]">
                                <span className="text-[var(--text-muted)]">Mgmt Node:</span>
                                <span className="ops-mono text-[var(--text-primary)] font-semibold">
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
