import { memo, useMemo, type FC } from 'react';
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
import { LOAD_THRESHOLDS } from '@/constants/layout';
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
    onOpenCalendar?: () => void;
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
    onOpenCalendar,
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
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 bg-[var(--bg-canvas)]">
            <div className="max-w-[1120px] mx-auto flex flex-col gap-4">
                {/* Header tổng quan + thao tác nhanh */}
                <header className="flex items-start justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                        <h1 className="m-0 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                            Trung tâm Điều hành Cụm Pexip
                        </h1>
                        <p className="mt-1 mb-0 text-[12.5px] text-[var(--text-muted)]">
                            Chọn phòng họp ở cột bên trái hoặc bấm trực tiếp vào thẻ phòng bên dưới để vào điều hành.
                        </p>
                    </div>
                    <div className="flex items-center flex-wrap gap-1.5">
                        <button
                            type="button"
                            onClick={onAddManualTab}
                            className="ops-btn ops-btn--sm ops-btn--primary"
                            title="Mở tab nhập tay Node IP, Alias và Host PIN"
                        >
                            <Plus size={13} /> Kết nối thủ công
                        </button>
                        {(onOpenCalendar || (backendOnline && hasPerm('admin'))) && (
                            <button
                                type="button"
                                onClick={() => (onOpenCalendar ? onOpenCalendar() : onOpenModule('schedule'))}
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
                <section
                    className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3"
                    aria-label="Chỉ số tổng quan cụm"
                >
                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                Phòng đang họp
                            </span>
                            <Radio size={14} color="var(--text-success)" />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {activeRooms.length}
                            </span>
                            <span className="text-xs font-medium text-[var(--text-dim)]">
                                / {rooms.length} VMR
                            </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                            {activeRooms.length > 0
                                ? 'Bấm vào phòng để tự động kết nối'
                                : 'Chưa có cuộc họp đang diễn ra'}
                        </div>
                    </div>

                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                Điểm cầu / License
                            </span>
                            <Users size={14} color="var(--text-accent)" />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {liveParticipants}
                            </span>
                            {licenseMax > 0 && (
                                <span className="text-xs font-medium text-[var(--text-dim)]">
                                    / {licenseMax} cổng
                                </span>
                            )}
                        </div>
                        {licenseMax > 0 ? (
                            <div
                                className="w-full h-[5px] bg-[var(--surface-sub)] overflow-hidden border border-[var(--border-subtle)]"
                                title={`Đang dùng ${licensePct}% license`}
                            >
                                <div
                                    className="h-full transition-[width] duration-200"
                                    style={{
                                        width: `${licensePct}%`,
                                        backgroundColor:
                                            licensePct > LOAD_THRESHOLDS.licenseDangerPct
                                                ? 'var(--status-danger)'
                                                : licensePct > LOAD_THRESHOLDS.warningPct
                                                    ? 'var(--status-warning)'
                                                    : 'var(--accent-primary)',
                                    }}
                                />
                            </div>
                        ) : (
                            <div className="text-[11px] text-[var(--text-dim)]">
                                Đang kết nối trên toàn cụm
                            </div>
                        )}
                    </div>

                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                Hạ tầng Node
                            </span>
                            <Server size={14} color="var(--text-secondary)" />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {nodes.length}
                            </span>
                            <span className="text-xs font-medium text-[var(--text-dim)]">Node</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                            Tải media cao nhất:{' '}
                            <strong
                                className="ops-tabular"
                                style={{
                                    color:
                                        maxNodeLoad > LOAD_THRESHOLDS.criticalPct
                                            ? 'var(--badge-red-text)'
                                            : maxNodeLoad > LOAD_THRESHOLDS.warningPct
                                                ? 'var(--badge-amber-text)'
                                                : 'var(--badge-emerald-text)',
                                }}
                            >
                                {maxNodeLoad}%
                            </strong>
                        </div>
                    </div>

                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                Ghi hình Dual-Stream
                            </span>
                            <CircleDot
                                size={14}
                                color={recordingCount > 0 ? 'var(--status-danger)' : 'var(--text-dim)'}
                            />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {recordingCount}
                            </span>
                            <span className="text-xs font-medium text-[var(--text-dim)]">
                                phòng REC
                            </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                            {recordingCount > 0
                                ? 'Đang ghi hình song song'
                                : 'Sẵn sàng ghi tách Hình + Slide'}
                        </div>
                    </div>
                </section>

                {/* Khu vực chính: Phòng họp nhanh + Trạng thái Node */}
                <div className="ops-overview-grid">
                    {/* Cột trái: Danh sách phòng họp nhanh */}
                    <section className="ops-panel px-3.5 py-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="inline-flex items-center gap-1.5">
                                <Radio
                                    size={13}
                                    color={showingActive ? 'var(--text-success)' : 'var(--text-accent)'}
                                />
                                <strong className="text-[12.5px] text-[var(--text-primary)]">
                                    {showingActive
                                        ? `Phòng đang họp (${activeRooms.length})`
                                        : `Phòng họp VMR sẵn sàng (${standbyRooms.length})`}
                                </strong>
                            </div>
                            <span className="text-[11px] text-[var(--text-dim)]">
                                {showingActive
                                    ? 'Bấm vào thẻ để mở & tự động kết nối'
                                    : 'Bấm vào thẻ để mở phòng'}
                            </span>
                        </div>

                        {featuredRooms.length === 0 ? (
                            <div className="p-4 flex flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sub)]">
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
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
                                {featuredRooms.map((room) => {
                                    const isLive = room.isActive || room.participantCount > 0;
                                    return (
                                        <button
                                            key={room.key}
                                            type="button"
                                            onClick={() => onOpenRoom(room)}
                                            className="ops-row-card flex flex-col gap-2 p-2.5 text-left border border-[var(--border-subtle)] bg-[var(--surface-sub)] cursor-pointer w-full"
                                            title={
                                                isLive
                                                    ? `Mở & tự kết nối phòng ${room.name}`
                                                    : `Mở giao diện chờ phòng ${room.name}`
                                            }
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span
                                                        className={
                                                            isLive
                                                                ? 'ops-dot ops-dot--connected'
                                                                : 'ops-dot ops-dot--disconnected'
                                                        }
                                                    />
                                                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                                                        {room.name}
                                                    </span>
                                                </div>
                                                <div className="inline-flex items-center gap-1 shrink-0">
                                                    {room.isLocked && (
                                                        <Lock size={11} color="var(--status-warning)" />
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

                                            <div className="flex items-center justify-between gap-2">
                                                <span className="ops-mono ops-tabular text-[11px] text-[var(--text-dim)] truncate">
                                                    {room.primaryAlias}
                                                </span>
                                                <span
                                                    className={`inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 ${
                                                        isLive
                                                            ? 'text-[var(--text-success)]'
                                                            : 'text-[var(--text-accent)]'
                                                    }`}
                                                >
                                                    {isLive ? (
                                                        <>
                                                            Mở ngay <ArrowRight size={11} />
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
                    <section className="ops-panel px-3.5 py-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5">
                                <Activity size={13} color="var(--text-accent)" />
                                <strong className="text-[12.5px] text-[var(--text-primary)]">
                                    Tình trạng Node ({nodes.length})
                                </strong>
                            </div>
                        </div>

                        {nodes.length === 0 ? (
                            <div className="p-4 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                                Chưa có thông tin Conferencing Node từ Backend.
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2.5">
                                {nodes.map((n) => {
                                    const count =
                                        nodeCounts.byNode[n.name.trim().toLowerCase()] ??
                                        (n.ip ? nodeCounts.byNode[n.ip.trim().toLowerCase()] : undefined) ??
                                        0;
                                    const loadColor =
                                        n.mediaLoad > LOAD_THRESHOLDS.criticalPct
                                            ? 'var(--status-danger)'
                                            : n.mediaLoad > LOAD_THRESHOLDS.warningPct
                                                ? 'var(--status-warning)'
                                                : 'var(--status-success)';
                                    return (
                                        <div key={n.id} className="flex flex-col gap-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5 min-w-0">
                                                    <span
                                                        className={
                                                            n.maintenance
                                                                ? 'ops-dot ops-dot--warning'
                                                                : n.mediaLoad > LOAD_THRESHOLDS.criticalPct
                                                                    ? 'ops-dot ops-dot--error'
                                                                    : 'ops-dot ops-dot--connected'
                                                        }
                                                    />
                                                    <strong className="text-xs text-[var(--text-primary)] truncate">
                                                        {n.name}
                                                    </strong>
                                                    <span className="ops-mono ops-tabular text-[11px] text-[var(--text-dim)] truncate">
                                                        {n.ip || '—'}
                                                    </span>
                                                </div>
                                                <div className="ops-tabular inline-flex items-center gap-2 text-[11.5px] shrink-0">
                                                    <span className="font-bold" style={{ color: loadColor }}>
                                                        {n.mediaLoad}%
                                                    </span>
                                                    <span className="text-[var(--text-muted)]">
                                                        {count} điểm
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="w-full h-[5px] bg-[var(--surface-sub)] overflow-hidden border border-[var(--border-subtle)]">
                                                <div
                                                    className="h-full transition-[width] duration-200"
                                                    style={{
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
                <footer className="flex items-center flex-wrap gap-x-4 gap-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                        <Keyboard size={12} /> Phím tắt trong phòng họp:
                    </span>
                    {SHORTCUTS.map((item) => (
                        <span key={item.key} className="inline-flex items-center gap-1.5">
                            <kbd className="px-1.5 py-0.5 text-[10.5px] font-mono bg-[var(--surface-panel)] border border-[var(--border-default)] text-[var(--text-primary)]">
                                {item.key}
                            </kbd>
                            <span>{item.desc}</span>
                        </span>
                    ))}
                </footer>
            </div>
        </div>
    );
};

export const ClusterOverviewHome = memo(ClusterOverviewHomeComponent);
