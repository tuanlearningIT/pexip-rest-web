import { memo, useMemo, useState, type FC, type RefObject } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { ConferencingNode } from '@contracts/cluster';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import { PaneSearchInput } from '@/components/PaneSearchInput';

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
    paneRef: RefObject<HTMLElement | null>;
    /** User-dragged height in px, or null for natural height. */
    paneHeight: number | null;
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
    paneRef,
    paneHeight,
}) => {
    const [searchText, setSearchText] = useState('');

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
            ref={paneRef}
            className="flex flex-col shrink-0 min-h-0 overflow-hidden bg-[var(--surface-panel)]"
            style={paneHeight !== null ? { height: paneHeight } : undefined}
            aria-label="MCUS"
        >
            <div className="rmx-pane-header rmx-pane-header--wrap">
                <span className="inline-flex items-center text-[11px] font-bold whitespace-nowrap">
                    MCUS ({nodes.length || (displayMgmt ? 1 : 0)})
                </span>
                {nodes.length > 0 && (
                    <PaneSearchInput
                        value={searchText}
                        onChange={setSearchText}
                        placeholder="Tìm node, IP..."
                        clearLabel="Xóa tìm kiếm máy chủ node"
                    />
                )}
                <div className="inline-flex items-center gap-0.5 ml-auto">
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

            <div className={`rmx-grid-wrap ${paneHeight === null ? 'max-h-[168px]' : 'flex-1 min-h-0'}`}>
                        {nodes.length > 0 ? (
                            filteredNodes.length > 0 ? (
                                <table className="rmx-grid">
                                    <thead>
                                        <tr>
                                            <th>Display Name</th>
                                            <th>IP Address</th>
                                            <th>Load</th>
                                            <th>Calls</th>
                                        </tr>
                                    </thead>
                                    <tbody>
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
                                                <tr
                                                    key={n.id}
                                                    title={`${n.name} (${n.ip || '—'}) · ${n.role} · ${n.location} · ${onNodeCount} điểm cầu${n.maintenance ? ' · Đang bảo trì' : ''}`}
                                                >
                                                    <td>
                                                        <div className="rmx-cell-inner">
                                                            <span className={`${loadStyle.dotClass} shrink-0`} />
                                                            <span className="rmx-cell-text">{n.name}</span>
                                                        </div>
                                                    </td>
                                                    <td className="ops-mono">{n.ip || '—'}</td>
                                                    <td
                                                        className="rmx-cell--num"
                                                        style={{ color: loadStyle.textColor }}
                                                    >
                                                        {loadPct}%
                                                    </td>
                                                    <td className="rmx-cell--num">{onNodeCount}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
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
        </section>
    );
};

export const ClusterMcuPane = memo(ClusterMcuPaneComponent);
