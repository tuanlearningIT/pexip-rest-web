import { memo, type FC } from 'react';
import { RefreshCw, Server } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConferencingNode } from '@contracts/cluster';
import { LOAD_THRESHOLDS } from '@/constants/layout';

interface CollapsedClusterRailProps {
    backendOnline: boolean;
    activeCount: number;
    totalParticipants: number;
    busy: boolean;
    nodes: readonly ConferencingNode[];
    onExpand: () => void;
    onRefresh: () => void;
}

const CollapsedClusterRailComponent: FC<CollapsedClusterRailProps> = ({
    backendOnline,
    activeCount,
    totalParticipants,
    busy,
    nodes,
    onExpand,
    onRefresh,
}) => {
    const { t } = useTranslation();

    return (
        <aside className="cockpit-left cockpit-left--collapsed" aria-label={t('cluster.collapsedRailAria')}>
            <div className="flex flex-col items-center px-1.5 py-2.5 gap-2 h-full">
                <button
                    type="button"
                    onClick={onExpand}
                    className="ops-icon-btn"
                    title={t('cluster.expandListTitle', { count: activeCount })}
                >
                    <Server size={15} color="var(--text-accent)" />
                </button>
                <span
                    className="ops-badge ops-badge--emerald ops-tabular px-[5px] py-0.5 text-[10px]"
                    title={t('cluster.activeRoomsPointsTitle', {
                        rooms: activeCount,
                        points: totalParticipants,
                    })}
                >
                    {activeCount}
                </span>
                <button
                    type="button"
                    disabled={busy}
                    onClick={onRefresh}
                    className="ops-icon-btn"
                    title={t('cluster.refreshRoomsTitle')}
                    aria-label={t('cluster.refreshRoomsTitle')}
                >
                    <RefreshCw size={13} className={busy ? 'ops-spin' : undefined} />
                </button>

                <div className="flex-1" />

                {nodes.map((n) => {
                    const dotClass = !backendOnline
                        ? 'ops-dot ops-dot--lg ops-dot--disconnected'
                        : n.mediaLoad > LOAD_THRESHOLDS.criticalPct
                          ? 'ops-dot ops-dot--lg ops-dot--error'
                          : n.maintenance || n.mediaLoad > LOAD_THRESHOLDS.warningPct
                            ? 'ops-dot ops-dot--lg ops-dot--warning'
                            : 'ops-dot ops-dot--lg ops-dot--connected';
                    return (
                        <div
                            key={n.id}
                            title={t('cluster.nodeLoadTooltip', {
                                name: n.name,
                                location: n.location,
                                load: n.mediaLoad,
                                maint: n.maintenance ? t('cluster.nodeMaintenanceSuffix') : '',
                            })}
                            className="w-6 h-6 bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-center"
                        >
                            <span className={dotClass} />
                        </div>
                    );
                })}
            </div>
        </aside>
    );
};

export const CollapsedClusterRail = memo(CollapsedClusterRailComponent);
