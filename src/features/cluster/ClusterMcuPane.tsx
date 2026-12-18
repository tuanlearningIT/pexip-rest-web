import { memo, useMemo, useState, type FC, type RefObject } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConferencingNode } from '@contracts/cluster';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import { PaneSearchInput } from '@/components/PaneSearchInput';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { safeTrim } from '@/utils/formatters';

function getLoadStyle(loadPct: number, backendOnline: boolean, maintenance: boolean) {
    const isCritical = loadPct > LOAD_THRESHOLDS.criticalPct;
    const isWarning = !isCritical && loadPct > LOAD_THRESHOLDS.warningPct;
    const dotState: DotState = !backendOnline
        ? 'disconnected'
        : isCritical
            ? 'error'
            : maintenance || isWarning
                ? 'warning'
                : 'online';
    return {
        textColor: isCritical
            ? 'var(--badge-red-text)'
            : isWarning
                ? 'var(--badge-amber-text)'
                : 'var(--text-secondary)',
        dotState,
        dotPulse: false,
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
    const { t } = useTranslation();
    const [searchText, setSearchText] = useState('');

    const filteredNodes = useMemo(() => {
        const q = safeTrim(searchText).toLowerCase();
        if (!q) return nodes;
        return nodes.filter(
            (n) =>
                safeTrim(n.name).toLowerCase().includes(q) ||
                safeTrim(n.ip).toLowerCase().includes(q) ||
                safeTrim(n.location).toLowerCase().includes(q)
        );
    }, [nodes, searchText]);

    const {
        containerRef: mcuScrollRef,
        handleScroll: handleMcuScroll,
        visibleItems: renderedNodes,
        topSpacerHeight: mcuTopPad,
        bottomSpacerHeight: mcuBottomPad,
    } = useListVirtualizer(filteredNodes, {
        rowHeight: 26,
        threshold: 20,
        overscan: 5,
        resetKey: searchText,
    });

    const nodeCount = nodes.length || (displayMgmt ? 1 : 0);

    return (
        <section
            ref={paneRef}
            data-rmx-pane="mcu"
            className="flex flex-col shrink-0 min-h-0 overflow-hidden bg-[var(--surface-panel)]"
            style={paneHeight !== null ? { height: paneHeight } : undefined}
            aria-label={t('cluster.mcuServersTitle', { count: nodeCount })}
        >
            <div className="rmx-pane-header">
                <span className="inline-flex items-center text-[11px] font-bold whitespace-nowrap">
                    {t('cluster.mcuServersTitle', { count: nodeCount })}
                </span>
            </div>
            <div className="rmx-pane-toolbar flex-nowrap gap-1 py-1 px-1.5">
                {nodes.length > 0 && (
                    <PaneSearchInput
                        value={searchText}
                        onChange={setSearchText}
                        placeholder={t('cluster.searchMcuPlaceholder')}
                        clearLabel={t('cluster.clearMcuSearchAria')}
                    />
                )}
                <div className="inline-flex items-center gap-0.5 ml-auto shrink-0">
                    {!backendOnline && (
                        <button
                            type="button"
                            onClick={onToggleCreds}
                            className={`ops-icon-btn w-[22px] h-[22px] ${showCreds ? 'ops-icon-btn--active' : ''}`}
                            title="Management Node Credentials"
                            aria-label="Management Node Credentials"
                        >
                            <SlidersHorizontal size={11} />
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onRefresh}
                        className="ops-icon-btn w-[22px] h-[22px]"
                        title={t('cluster.refreshMcuTitle')}
                        aria-label={t('cluster.refreshMcuTitle')}
                    >
                        <RefreshCw size={11} className={busy ? 'ops-spin' : undefined} />
                    </button>
                </div>
            </div>

            <div
                ref={mcuScrollRef}
                onScroll={handleMcuScroll}
                className={`rmx-grid-wrap ${paneHeight === null ? 'max-h-[168px]' : 'flex-1 min-h-0'}`}
            >
                {nodes.length > 0 ? (
                    filteredNodes.length > 0 ? (
                        <table className="rmx-table rmx-grid rmx-table--vrow-26 min-w-full w-max">
                            <thead>
                                <tr>
                                    <th>{t('cluster.colServerName')}</th>
                                    <th>{t('cluster.colAddress')}</th>
                                    <th className="text-right">{t('cluster.colLoad')}</th>
                                    <th className="text-right">{t('cluster.colCalls')}</th>
                                    <th>Vai trò</th>
                                    <th>Vị trí</th>
                                </tr>
                            </thead>
                            <tbody>
                                <VirtualSpacerRow height={mcuTopPad} colSpan={6} rowHeight={26} />
                                {renderedNodes.map((n) => {
                                    const onNodeCount =
                                        nodeParticipantCounts[safeTrim(n.name).toLowerCase()] ??
                                        (safeTrim(n.ip) ? nodeParticipantCounts[safeTrim(n.ip).toLowerCase()] : undefined) ??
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
                                            title={`${n.name} (${n.ip || '—'}) · ${n.role} · ${n.location} · ${t('overview.pointsShort', { count: onNodeCount })}${n.maintenance ? ` · ${t('cluster.statusMaintenance')}` : ''}`}
                                        >
                                            <td className="font-semibold whitespace-nowrap">
                                                <div className="rmx-cell-inner">
                                                    <StatusDot
                                                        state={loadStyle.dotState}
                                                        size={6}
                                                    />
                                                    <span className="whitespace-nowrap">{n.name}</span>
                                                </div>
                                            </td>
                                            <td className="ops-mono text-[var(--text-muted)] whitespace-nowrap">{n.ip || '—'}</td>
                                            <td
                                                className="rmx-cell--num ops-mono"
                                                style={{ color: loadStyle.textColor }}
                                            >
                                                {loadPct}%
                                            </td>
                                            <td className="rmx-cell--num ops-mono">{onNodeCount}</td>
                                            <td className="text-[var(--text-secondary)] whitespace-nowrap">
                                                {n.role || '—'}
                                            </td>
                                            <td className="text-[var(--text-muted)] whitespace-nowrap">
                                                {n.location || '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                                <VirtualSpacerRow height={mcuBottomPad} colSpan={6} rowHeight={26} />
                            </tbody>
                        </table>
                    ) : (
                        <div className="px-2 py-2.5 text-center text-[11px] text-[var(--text-muted)]">
                            {t('cluster.emptyMcuSearch')}
                        </div>
                    )
                ) : busy ? (
                    <table className="rmx-table rmx-grid rmx-table--vrow-26 min-w-full w-max">
                        <thead>
                            <tr>
                                <th>{t('cluster.colServerName')}</th>
                                <th>{t('cluster.colAddress')}</th>
                                <th className="text-right">{t('cluster.colLoad')}</th>
                                <th className="text-right">{t('cluster.colCalls')}</th>
                                <th>Vai trò</th>
                                <th>Vị trí</th>
                            </tr>
                        </thead>
                        <tbody>
                            <TableSkeletonRows columns={6} rowHeight={26} count={4} />
                        </tbody>
                    </table>
                ) : (
                    <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 text-[11px]">
                        <span className="text-[var(--text-muted)]">Mgmt Node:</span>
                        <span className="ops-mono text-[var(--text-primary)] font-semibold">
                            {displayMgmt || '—'}
                        </span>
                    </div>
                )}
            </div>
        </section>
    );
};

export const ClusterMcuPane = memo(ClusterMcuPaneComponent);
