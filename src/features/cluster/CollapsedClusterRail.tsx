import { memo, type CSSProperties, type FC } from 'react';
import { RefreshCw, Server } from 'lucide-react';
import type { ConferencingNode } from '@contracts/cluster';

interface CollapsedClusterRailProps {
    activeCount: number;
    totalParticipants: number;
    busy: boolean;
    nodes: readonly ConferencingNode[];
    onExpand: () => void;
    onRefresh: () => void;
}

const CollapsedClusterRailComponent: FC<CollapsedClusterRailProps> = ({
    activeCount,
    totalParticipants,
    busy,
    nodes,
    onExpand,
    onRefresh,
}) => (
    <aside className="cockpit-left cockpit-left--collapsed" aria-label="Danh sách phòng thu gọn">
        <div style={styles.collapsedCol}>
            <button
                type="button"
                onClick={onExpand}
                className="ops-icon-btn"
                title={`Mở danh sách phòng (${activeCount} đang họp)`}
            >
                <Server size={15} color="var(--text-accent)" />
            </button>
            <span
                className="ops-badge ops-badge--emerald ops-tabular"
                style={{ padding: '2px 5px', fontSize: 10 }}
                title={`${activeCount} phòng đang họp · ${totalParticipants} điểm cầu`}
            >
                {activeCount}
            </span>
            <button
                type="button"
                disabled={busy}
                onClick={onRefresh}
                className="ops-icon-btn"
                title="Làm mới danh sách phòng họp"
            >
                <RefreshCw size={13} className={busy ? 'ops-spin' : undefined} />
            </button>

            <div style={{ flex: 1 }} />

            {nodes.map((n) => (
                <div
                    key={n.id}
                    title={`${n.name} (${n.location}) — Tải media: ${n.mediaLoad}%`}
                    style={styles.collapsedNodeDotWrap}
                >
                    <span
                        style={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: n.maintenance
                                ? 'var(--status-warning)'
                                : n.mediaLoad > 80
                                    ? 'var(--status-danger)'
                                    : 'var(--status-success)',
                        }}
                    />
                </div>
            ))}
        </div>
    </aside>
);

export const CollapsedClusterRail = memo(CollapsedClusterRailComponent);

const styles: Record<string, CSSProperties> = {
    collapsedCol: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '10px 6px',
        gap: 8,
        height: '100%',
    },
    collapsedNodeDotWrap: {
        width: 24,
        height: 24,
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
};
