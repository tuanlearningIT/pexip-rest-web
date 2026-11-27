import { memo, type CSSProperties, type FC } from 'react';
import { Cpu, KeyRound, Radio } from 'lucide-react';
import type { ConferencingNode, LicenseStatus } from '@contracts/cluster';

interface ClusterInfraFooterProps {
    nodes: readonly ConferencingNode[];
    license: LicenseStatus;
    liveParticipantsCount: number;
    nodeParticipantCounts: Readonly<Record<string, number>>;
}

const ClusterInfraFooterComponent: FC<ClusterInfraFooterProps> = ({
    nodes,
    license,
    liveParticipantsCount,
    nodeParticipantCounts,
}) => {
    if (nodes.length === 0 && license.portsTotal <= 0) return null;

    const licPct =
        license.portsTotal > 0
            ? Math.min(100, Math.round((license.portsUsed / license.portsTotal) * 100))
            : 0;

    return (
        <div style={styles.clusterBox}>
            <div style={styles.clusterBoxTitle}>
                <Radio size={11} color="var(--text-accent)" style={{ flexShrink: 0 }} />
                <span>Hạ tầng Cụm</span>
                <span
                    style={{ marginLeft: 'auto', color: 'var(--text-primary)' }}
                    className="ops-tabular"
                    title={
                        license.portsTotal > 0
                            ? `${liveParticipantsCount} điểm cầu đang họp / tối đa ${license.portsTotal} cổng License`
                            : `${liveParticipantsCount} điểm cầu đang họp`
                    }
                >
                    {license.portsTotal > 0
                        ? `${liveParticipantsCount}/${license.portsTotal}`
                        : liveParticipantsCount}{' '}
                    điểm
                </span>
            </div>

            {nodes.map((n) => {
                const onNodeCount =
                    nodeParticipantCounts[n.name.trim().toLowerCase()] ??
                    (n.ip ? nodeParticipantCounts[n.ip.trim().toLowerCase()] : undefined) ??
                    0;
                return (
                    <div
                        key={n.id}
                        style={styles.nodeRow}
                        title={`${n.name} (${n.role} · ${n.location}) — ${onNodeCount} điểm cầu đang họp · Tải media: ${n.mediaLoad}%`}
                    >
                        <div style={styles.nodeLabel}>
                            <Cpu size={10} color={n.maintenance ? 'var(--status-warning)' : 'var(--text-success)'} />
                            <span style={styles.nodeName}>{n.name}</span>
                        </div>
                        <div style={styles.miniTrack}>
                            <div
                                style={{
                                    ...styles.miniFill,
                                    width: `${Math.min(100, Math.max(0, n.mediaLoad))}%`,
                                    backgroundColor:
                                        n.mediaLoad > 80
                                            ? 'var(--status-danger)'
                                            : n.mediaLoad > 55
                                                ? 'var(--status-warning)'
                                                : 'var(--status-success)',
                                }}
                            />
                        </div>
                        <span className="ops-tabular" style={styles.nodeMetric}>
                            <strong
                                style={{
                                    color: onNodeCount > 0 ? 'var(--text-primary)' : 'var(--text-dim)',
                                    fontWeight: onNodeCount > 0 ? 700 : 500,
                                }}
                            >
                                {onNodeCount}
                            </strong>
                            <span style={{ color: 'var(--text-dim)', margin: '0 2px' }}>·</span>
                            <span>{n.mediaLoad}%</span>
                        </span>
                    </div>
                );
            })}

            {license.portsTotal > 0 && (
                <div
                    style={styles.licRow}
                    title={`License cổng đang dùng: ${license.portsUsed}/${license.portsTotal} (${licPct}%)`}
                >
                    <div style={styles.nodeLabel}>
                        <KeyRound size={10} color="var(--text-accent)" />
                        <span style={styles.summaryLabel}>License</span>
                    </div>
                    <div style={styles.miniTrack}>
                        <div
                            style={{
                                ...styles.miniFill,
                                width: `${licPct}%`,
                                backgroundColor:
                                    licPct > 85
                                        ? 'var(--status-danger)'
                                        : licPct > 65
                                            ? 'var(--status-warning)'
                                            : 'var(--accent-primary)',
                            }}
                        />
                    </div>
                    <b className="ops-tabular" style={styles.licVal}>
                        {license.portsUsed}/{license.portsTotal}
                    </b>
                </div>
            )}
        </div>
    );
};

export const ClusterInfraFooter = memo(ClusterInfraFooterComponent);

const styles: Record<string, CSSProperties> = {
    clusterBox: {
        padding: '8px 10px 10px',
        borderTop: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        flexShrink: 0,
    },
    clusterBoxTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 10.5,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--text-muted)',
        marginBottom: 2,
    },
    nodeRow: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 48px 56px',
        alignItems: 'center',
        gap: 6,
    },
    licRow: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 48px 56px',
        alignItems: 'center',
        gap: 6,
        marginTop: 3,
        paddingTop: 6,
        borderTop: '1px solid var(--border-subtle)',
    },
    summaryLabel: {
        fontSize: 'var(--text-xs)',
        color: 'var(--text-muted)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    licVal: {
        fontSize: 'var(--text-xs)',
        color: 'var(--text-primary)',
        textAlign: 'right',
    },
    nodeLabel: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
    },
    nodeName: {
        fontSize: 11,
        color: 'var(--text-secondary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    miniTrack: {
        height: 4,
        borderRadius: 99,
        backgroundColor: 'var(--border-default)',
        overflow: 'hidden',
    },
    miniFill: {
        height: '100%',
        borderRadius: 99,
    },
    nodeMetric: {
        fontSize: 10.5,
        color: 'var(--text-muted)',
        textAlign: 'right',
        whiteSpace: 'nowrap',
    },
};
