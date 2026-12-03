import { memo, useMemo, type CSSProperties, type FC } from 'react';
import {
    Activity,
    ArrowRight,
    Calendar,
    CircleDot,
    Film,
    Keyboard,
    Lock,
    Play,
    Plus,
    Radio,
    Server,
    Users,
    Video,
} from 'lucide-react';
import {
    useNodeParticipantCounts,
    useOpsAuth,
    useOpsInfra,
} from '@/context/OpsBackendContext';
import type { AdminModuleKey, ClusterRoomOverview } from '@/types/pexip';

interface ClusterOverviewHomeProps {
    rooms: readonly ClusterRoomOverview[];
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onAddManualTab: () => void;
    onOpenModule: (moduleKey: AdminModuleKey) => void;
}

const SHORTCUTS: ReadonlyArray<{ key: string; desc: string }> = [
    { key: 'Ctrl + I', desc: 'Mời điểm cầu' },
    { key: 'Ctrl + F', desc: 'Tìm điểm cầu' },
    { key: 'F5', desc: 'Gọi lại điểm cầu ngắt' },
    { key: 'Esc', desc: 'Đóng hộp thoại / Thoát toàn màn hình' },
];

const ClusterOverviewHomeComponent: FC<ClusterOverviewHomeProps> = ({
    rooms,
    onOpenRoom,
    onAddManualTab,
    onOpenModule,
}) => {
    const { backendOnline, hasPerm } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const nodeCounts = useNodeParticipantCounts(backendOnline);

    const nodes = useMemo(() => platforms.flatMap((p) => p.nodes), [platforms]);

    const { activeRooms, standbyRooms, recordingCount, totalRoomParticipants } = useMemo(() => {
        const active: ClusterRoomOverview[] = [];
        const standby: ClusterRoomOverview[] = [];
        let rec = 0;
        let participantsSum = 0;

        for (const r of rooms) {
            if (r.isRecording) rec += 1;
            participantsSum += r.participantCount;
            if (r.isActive || r.participantCount > 0) {
                active.push(r);
            } else {
                standby.push(r);
            }
        }
        return {
            activeRooms: active,
            standbyRooms: standby,
            recordingCount: rec,
            totalRoomParticipants: participantsSum,
        };
    }, [rooms]);

    const liveParticipants = backendOnline
        ? Math.max(nodeCounts.total, totalRoomParticipants)
        : totalRoomParticipants;

    const maxNodeLoad = useMemo(
        () => nodes.reduce((max, n) => Math.max(max, n.mediaLoad), 0),
        [nodes]
    );

    const licenseMax = license.portsTotal > 0 ? license.portsTotal : 0;
    const licenseUsed = license.portsUsed > 0 ? license.portsUsed : liveParticipants;
    const licensePct =
        licenseMax > 0 ? Math.min(100, Math.round((licenseUsed / licenseMax) * 100)) : 0;

    const featuredRooms = activeRooms.length > 0 ? activeRooms : standbyRooms.slice(0, 6);
    const showingActive = activeRooms.length > 0;

    return (
        <div style={styles.page}>
            <div style={styles.container}>
                {/* Header tổng quan + thao tác nhanh */}
                <header style={styles.heroHeader}>
                    <div style={{ minWidth: 0 }}>
                        <h1 style={styles.heroTitle}>Trung tâm Điều hành Cụm Pexip</h1>
                        <p style={styles.heroSub}>
                            Chọn phòng họp ở cột bên trái hoặc bấm trực tiếp vào thẻ phòng bên dưới để vào điều hành.
                        </p>
                    </div>
                    <div style={styles.quickActions}>
                        <button
                            type="button"
                            onClick={onAddManualTab}
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            title="Mở tab nhập tay Node IP, Alias và Host PIN"
                        >
                            <Plus size={13} /> Kết nối thủ công
                        </button>
                        {backendOnline && hasPerm('admin') && (
                            <button
                                type="button"
                                onClick={() => onOpenModule('schedule')}
                                className="ops-btn ops-btn--sm"
                            >
                                <Calendar size={13} /> Lịch họp
                            </button>
                        )}
                        {backendOnline && hasPerm('admin') && (
                            <button
                                type="button"
                                onClick={() => onOpenModule('vmr')}
                                className="ops-btn ops-btn--sm"
                            >
                                <Video size={13} /> Phòng VMR
                            </button>
                        )}
                        {backendOnline && hasPerm('recordings.view') && (
                            <button
                                type="button"
                                onClick={() => onOpenModule('recordings')}
                                className="ops-btn ops-btn--sm"
                            >
                                <Film size={13} /> Bản ghi
                            </button>
                        )}
                    </div>
                </header>

                {/* 4 thẻ KPI tổng quan cụm */}
                <section style={styles.kpiGrid} aria-label="Chỉ số tổng quan cụm">
                    <div className="ops-panel" style={styles.kpiCard}>
                        <div style={styles.kpiTop}>
                            <span style={styles.kpiLabel}>Phòng đang họp</span>
                            <Radio size={14} color="var(--text-success)" />
                        </div>
                        <div style={styles.kpiValueRow} className="ops-tabular">
                            <span style={styles.kpiValue}>{activeRooms.length}</span>
                            <span style={styles.kpiUnit}>/ {rooms.length} VMR</span>
                        </div>
                        <div style={styles.kpiHint}>
                            {activeRooms.length > 0
                                ? 'Bấm vào phòng để vào điều hành ngay'
                                : 'Chưa có cuộc họp đang diễn ra'}
                        </div>
                    </div>

                    <div className="ops-panel" style={styles.kpiCard}>
                        <div style={styles.kpiTop}>
                            <span style={styles.kpiLabel}>Điểm cầu / License</span>
                            <Users size={14} color="var(--text-accent)" />
                        </div>
                        <div style={styles.kpiValueRow} className="ops-tabular">
                            <span style={styles.kpiValue}>{liveParticipants}</span>
                            {licenseMax > 0 && (
                                <span style={styles.kpiUnit}>/ {licenseMax} cổng</span>
                            )}
                        </div>
                        {licenseMax > 0 ? (
                            <div style={styles.progressTrack} title={`Đang dùng ${licensePct}% license`}>
                                <div
                                    style={{
                                        ...styles.progressFill,
                                        width: `${licensePct}%`,
                                        backgroundColor:
                                            licensePct > 85
                                                ? 'var(--status-danger)'
                                                : licensePct > 65
                                                    ? 'var(--status-warning)'
                                                    : 'var(--accent-primary)',
                                    }}
                                />
                            </div>
                        ) : (
                            <div style={styles.kpiHint}>Đang kết nối trên toàn cụm</div>
                        )}
                    </div>

                    <div className="ops-panel" style={styles.kpiCard}>
                        <div style={styles.kpiTop}>
                            <span style={styles.kpiLabel}>Hạ tầng Node</span>
                            <Server size={14} color="var(--text-secondary)" />
                        </div>
                        <div style={styles.kpiValueRow} className="ops-tabular">
                            <span style={styles.kpiValue}>{nodes.length}</span>
                            <span style={styles.kpiUnit}>Node</span>
                        </div>
                        <div style={styles.kpiHint}>
                            Tải media cao nhất:{' '}
                            <strong
                                className="ops-tabular"
                                style={{
                                    color:
                                        maxNodeLoad > 80
                                            ? 'var(--badge-red-text)'
                                            : maxNodeLoad > 55
                                                ? 'var(--badge-amber-text)'
                                                : 'var(--badge-emerald-text)',
                                }}
                            >
                                {maxNodeLoad}%
                            </strong>
                        </div>
                    </div>

                    <div className="ops-panel" style={styles.kpiCard}>
                        <div style={styles.kpiTop}>
                            <span style={styles.kpiLabel}>Ghi hình Dual-Stream</span>
                            <CircleDot
                                size={14}
                                color={recordingCount > 0 ? 'var(--status-danger)' : 'var(--text-dim)'}
                            />
                        </div>
                        <div style={styles.kpiValueRow} className="ops-tabular">
                            <span style={styles.kpiValue}>{recordingCount}</span>
                            <span style={styles.kpiUnit}>phòng REC</span>
                        </div>
                        <div style={styles.kpiHint}>
                            {recordingCount > 0
                                ? 'Đang ghi hình song song'
                                : 'Sẵn sàng ghi tách Hình + Slide'}
                        </div>
                    </div>
                </section>

                {/* Khu vực chính: Phòng họp nhanh + Trạng thái Node */}
                <div style={styles.contentGrid}>
                    {/* Cột trái: Danh sách phòng họp nhanh */}
                    <section className="ops-panel" style={styles.sectionCard}>
                        <div style={styles.sectionHeader}>
                            <div style={styles.sectionTitleRow}>
                                <Radio
                                    size={13}
                                    color={showingActive ? 'var(--text-success)' : 'var(--text-accent)'}
                                />
                                <strong style={styles.sectionTitle}>
                                    {showingActive
                                        ? `Phòng đang họp (${activeRooms.length})`
                                        : `Phòng họp VMR sẵn sàng (${standbyRooms.length})`}
                                </strong>
                            </div>
                            <span style={styles.sectionMeta}>
                                Bấm vào thẻ để mở tab phòng &amp; bấm Bật phòng
                            </span>
                        </div>

                        {featuredRooms.length === 0 ? (
                            <div style={styles.emptyBox}>
                                <span>Chưa tải được danh sách VMR từ cụm Pexip.</span>
                                <button
                                    type="button"
                                    onClick={onAddManualTab}
                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                >
                                    <Plus size={11} /> Kết nối thủ công
                                </button>
                            </div>
                        ) : (
                            <div style={styles.roomCardGrid}>
                                {featuredRooms.map((room) => {
                                    const isLive = room.isActive || room.participantCount > 0;
                                    return (
                                        <button
                                            key={room.key}
                                            type="button"
                                            onClick={() => onOpenRoom(room)}
                                            style={styles.roomCard}
                                            title={
                                                isLive
                                                    ? `Vào điều hành phòng ${room.name}`
                                                    : `Mở giao diện chờ phòng ${room.name}`
                                            }
                                        >
                                            <div style={styles.roomCardTop}>
                                                <div style={styles.roomCardNameWrap}>
                                                    <span
                                                        className={
                                                            isLive
                                                                ? 'ops-dot ops-dot--connected'
                                                                : 'ops-dot ops-dot--disconnected'
                                                        }
                                                    />
                                                    <span style={styles.roomCardName}>{room.name}</span>
                                                </div>
                                                <div style={styles.roomCardBadges}>
                                                    {room.isLocked && (
                                                        <Lock
                                                            size={11}
                                                            color="var(--status-warning)"
                                                        />
                                                    )}
                                                    {room.isRecording && (
                                                        <span className="ops-badge ops-badge--red">
                                                            REC
                                                        </span>
                                                    )}
                                                    <span
                                                        className={`ops-badge ops-tabular ${isLive ? 'ops-badge--emerald' : ''}`}
                                                    >
                                                        <Users size={10} /> {room.participantCount}
                                                    </span>
                                                </div>
                                            </div>

                                            <div style={styles.roomCardBottom}>
                                                <span className="ops-mono" style={styles.roomCardAlias}>
                                                    {room.primaryAlias}
                                                </span>
                                                <span
                                                    style={{
                                                        ...styles.roomCardCta,
                                                        color: isLive
                                                            ? 'var(--text-success)'
                                                            : 'var(--text-accent)',
                                                    }}
                                                >
                                                    {isLive ? (
                                                        <>
                                                            Vào ngay <ArrowRight size={11} />
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Play size={10} /> Mở phòng
                                                        </>
                                                    )}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Cột phải: Tình trạng Node MCU & Proxy */}
                    <section className="ops-panel" style={styles.sectionCard}>
                        <div style={styles.sectionHeader}>
                            <div style={styles.sectionTitleRow}>
                                <Activity size={13} color="var(--text-accent)" />
                                <strong style={styles.sectionTitle}>
                                    Tình trạng Node ({nodes.length})
                                </strong>
                            </div>
                        </div>

                        {nodes.length === 0 ? (
                            <div style={styles.emptyBox}>
                                <span>Chưa có thông tin Conferencing Node từ Backend.</span>
                            </div>
                        ) : (
                            <div style={styles.nodeList}>
                                {nodes.map((n) => {
                                    const count =
                                        nodeCounts.byNode[n.name.trim().toLowerCase()] ??
                                        (n.ip ? nodeCounts.byNode[n.ip.trim().toLowerCase()] : undefined) ??
                                        0;
                                    const loadColor =
                                        n.mediaLoad > 80
                                            ? 'var(--status-danger)'
                                            : n.mediaLoad > 55
                                                ? 'var(--status-warning)'
                                                : 'var(--status-success)';
                                    return (
                                        <div key={n.id} style={styles.nodeRow}>
                                            <div style={styles.nodeRowTop}>
                                                <div style={styles.roomCardNameWrap}>
                                                    <span
                                                        className={
                                                            n.maintenance
                                                                ? 'ops-dot ops-dot--warning'
                                                                : n.mediaLoad > 80
                                                                    ? 'ops-dot ops-dot--error'
                                                                    : 'ops-dot ops-dot--connected'
                                                        }
                                                    />
                                                    <strong style={styles.nodeTitle}>{n.name}</strong>
                                                    <span className="ops-mono" style={styles.nodeIpText}>
                                                        {n.ip || '—'}
                                                    </span>
                                                </div>
                                                <div style={styles.nodeStats} className="ops-tabular">
                                                    <span style={{ fontWeight: 700, color: loadColor }}>
                                                        {n.mediaLoad}%
                                                    </span>
                                                    <span style={styles.nodeCountText}>
                                                        {count} điểm
                                                    </span>
                                                </div>
                                            </div>
                                            <div style={styles.progressTrack}>
                                                <div
                                                    style={{
                                                        ...styles.progressFill,
                                                        width: `${Math.min(100, Math.max(0, n.mediaLoad))}%`,
                                                        backgroundColor: loadColor,
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </section>
                </div>

                {/* Dải phím tắt nhanh */}
                <footer style={styles.shortcutBar}>
                    <span style={styles.shortcutLead}>
                        <Keyboard size={12} /> Phím tắt nhanh:
                    </span>
                    {SHORTCUTS.map((item) => (
                        <span key={item.key} style={styles.shortcutItem}>
                            <kbd style={styles.kbd}>{item.key}</kbd>
                            <span>{item.desc}</span>
                        </span>
                    ))}
                </footer>
            </div>
        </div>
    );
};

export const ClusterOverviewHome = memo(ClusterOverviewHomeComponent);

const styles: Record<string, CSSProperties> = {
    page: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: '20px 24px',
        backgroundColor: 'var(--surface-canvas)',
    },
    container: {
        maxWidth: 1120,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
    },
    heroHeader: {
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
    },
    heroTitle: {
        margin: 0,
        fontSize: 18,
        fontWeight: 700,
        color: 'var(--text-primary)',
        letterSpacing: '-0.01em',
    },
    heroSub: {
        margin: '4px 0 0',
        fontSize: 12.5,
        color: 'var(--text-muted)',
    },
    quickActions: {
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 6,
    },
    kpiGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: 12,
    },
    kpiCard: {
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    kpiTop: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },
    kpiLabel: {
        fontSize: 11.5,
        fontWeight: 600,
        color: 'var(--text-muted)',
    },
    kpiValueRow: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
    },
    kpiValue: {
        fontSize: 22,
        fontWeight: 700,
        color: 'var(--text-primary)',
        lineHeight: 1.1,
    },
    kpiUnit: {
        fontSize: 12,
        color: 'var(--text-dim)',
        fontWeight: 500,
    },
    kpiHint: {
        fontSize: 11,
        color: 'var(--text-dim)',
    },
    progressTrack: {
        width: '100%',
        height: 5,
        borderRadius: 999,
        backgroundColor: 'var(--surface-sub)',
        overflow: 'hidden',
        border: '1px solid var(--border-subtle)',
    },
    progressFill: {
        height: '100%',
        borderRadius: 999,
        transition: 'width 0.25s ease',
    },
    contentGrid: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.55fr) minmax(260px, 1fr)',
        gap: 12,
        alignItems: 'start',
    },
    sectionCard: {
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    sectionHeader: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
    },
    sectionTitleRow: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
    },
    sectionTitle: {
        fontSize: 12.5,
        fontWeight: 700,
        color: 'var(--text-primary)',
    },
    sectionMeta: {
        fontSize: 11,
        color: 'var(--text-dim)',
    },
    emptyBox: {
        padding: '22px 14px',
        borderRadius: 'var(--radius-sm)',
        border: '1px dashed var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        fontSize: 12,
        color: 'var(--text-muted)',
        textAlign: 'center',
    },
    roomCardGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))',
        gap: 8,
    },
    roomCard: {
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '10px 12px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        color: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
        transition: 'border-color 0.14s ease, background-color 0.14s ease',
    },
    roomCardTop: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
    },
    roomCardNameWrap: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
    },
    roomCardName: {
        fontSize: 12.5,
        fontWeight: 700,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomCardBadges: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        flexShrink: 0,
    },
    roomCardBottom: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
    },
    roomCardAlias: {
        fontSize: 11,
        color: 'var(--text-dim)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    roomCardCta: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 11,
        fontWeight: 600,
        flexShrink: 0,
    },
    nodeList: {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
    },
    nodeRow: {
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        padding: '8px 10px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
    },
    nodeRowTop: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },
    nodeTitle: {
        fontSize: 12,
        fontWeight: 700,
        color: 'var(--text-primary)',
    },
    nodeIpText: {
        fontSize: 10.5,
        color: 'var(--text-dim)',
    },
    nodeStats: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 11,
        flexShrink: 0,
    },
    nodeCountText: {
        color: 'var(--text-muted)',
        fontWeight: 600,
    },
    shortcutBar: {
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        padding: '8px 12px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-panel)',
        border: '1px solid var(--border-subtle)',
        fontSize: 11,
        color: 'var(--text-muted)',
    },
    shortcutLead: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontWeight: 600,
        color: 'var(--text-secondary)',
    },
    shortcutItem: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
    },
    kbd: {
        padding: '1px 5px',
        borderRadius: 4,
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-sub)',
        fontSize: 10.5,
        fontFamily: 'var(--font-mono)',
        color: 'var(--text-primary)',
    },
};
