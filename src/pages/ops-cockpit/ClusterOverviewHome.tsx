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
    Radio,
    Server,
    Users,
    Video,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import {
    useNodeParticipantCounts,
    useOpsAuth,
    useOpsInfra,
} from '@/context/OpsBackendContext';
import type { AdminModuleKey, ClusterRoomOverview } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

interface ClusterOverviewHomeProps {
    rooms: readonly ClusterRoomOverview[];
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onOpenModule: (moduleKey: AdminModuleKey) => void;
    onOpenCalendar?: () => void;
}

const ClusterOverviewHomeComponent: FC<ClusterOverviewHomeProps> = ({
    rooms,
    onOpenRoom,
    onOpenModule,
    onOpenCalendar,
}) => {
    const { t } = useTranslation();
    const { backendOnline, recorderEnabled, hasPerm } = useOpsAuth();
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

    const shortcuts = useMemo(
        () => [
            { key: 'Ctrl + I', desc: t('header.shortcuts.quickInvite') },
            { key: 'Ctrl + F', desc: t('header.shortcuts.searchParticipants') },
            { key: 'F5', desc: t('header.shortcuts.redialOffline') },
            { key: 'Esc', desc: t('header.shortcuts.closeDialog') },
        ],
        [t]
    );

    return (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 bg-[var(--bg-canvas)]">
            <div className="max-w-[1120px] mx-auto flex flex-col gap-4">
                <header className="flex items-start justify-between flex-wrap gap-3">
                    <div className="min-w-0">
                        <h1 className="m-0 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                            {t('overview.title')}
                        </h1>
                        <p className="mt-1 mb-0 text-[12.5px] text-[var(--text-muted)]">
                            {t('overview.subtitle')}
                        </p>
                    </div>
                    <div className="flex items-center flex-wrap gap-1.5">
                        {(onOpenCalendar || (backendOnline && hasPerm('admin'))) && (
                            <button
                                type="button"
                                onClick={() => (onOpenCalendar ? onOpenCalendar() : onOpenModule('schedule'))}
                                className="ops-btn ops-btn--sm"
                            >
                                <Calendar size={13} /> {t('overview.calendarBtn')}
                            </button>
                        )}
                        {backendOnline && hasPerm('admin') && (
                            <button
                                type="button"
                                onClick={() => onOpenModule('vmr')}
                                className="ops-btn ops-btn--sm"
                            >
                                <Video size={13} /> {t('overview.vmrBtn')}
                            </button>
                        )}
                        {backendOnline && recorderEnabled && hasPerm('recordings.view') && (
                            <button
                                type="button"
                                onClick={() => onOpenModule('recordings')}
                                className="ops-btn ops-btn--sm"
                            >
                                <Film size={13} className="text-[var(--text-accent)]" /> {t('overview.recordingsBtn')}
                            </button>
                        )}
                    </div>
                </header>

                <section
                    className="grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] gap-3"
                    aria-label={t('overview.kpiAria')}
                >
                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                {t('overview.activeRoomsTitle')}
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
                                ? t('overview.activeRoomsHint')
                                : t('overview.noActiveRoomsHint')}
                        </div>
                    </div>

                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                {t('overview.endpointsLicenseTitle')}
                            </span>
                            <Users size={14} color="var(--text-accent)" />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {liveParticipants}
                            </span>
                            {backendOnline && (
                                <span className="text-xs font-medium text-[var(--text-dim)]">
                                    {t('overview.portsUnit', { total: licenseMax })}
                                </span>
                            )}
                        </div>
                        {licenseMax > 0 ? (
                            <div
                                className="w-full h-[5px] bg-[var(--surface-sub)] overflow-hidden border border-[var(--border-subtle)]"
                                title={t('overview.licensePctTitle', { pct: licensePct })}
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
                                {t('overview.connectedClusterWide')}
                            </div>
                        )}
                    </div>

                    <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                {t('overview.nodeInfraTitle')}
                            </span>
                            <Server size={14} color="var(--text-secondary)" />
                        </div>
                        <div className="ops-tabular flex items-baseline gap-1.5">
                            <span className="text-[22px] font-bold leading-tight text-[var(--text-primary)]">
                                {nodes.length}
                            </span>
                            <span className="text-xs font-medium text-[var(--text-dim)]">
                                {t('overview.nodeUnit')}
                            </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-dim)]">
                            {t('overview.peakMediaLoad')}{' '}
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

                    {(recorderEnabled || recordingCount > 0) && (
                        <div className="ops-panel px-3.5 py-3 flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] font-semibold text-[var(--text-muted)]">
                                    {t('overview.dualRecTitle')}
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
                                    {t('overview.recRoomUnit')}
                                </span>
                            </div>
                            <div className="text-[11px] text-[var(--text-dim)]">
                                {recordingCount > 0
                                    ? t('overview.recActiveHint')
                                    : t('overview.recStandbyHint')}
                            </div>
                        </div>
                    )}
                </section>

                <div className="ops-overview-grid">
                    <section className="ops-panel px-3.5 py-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="inline-flex items-center gap-1.5">
                                <Radio
                                    size={13}
                                    color={showingActive ? 'var(--text-success)' : 'var(--text-accent)'}
                                />
                                <strong className="text-[12.5px] text-[var(--text-primary)]">
                                    {showingActive
                                        ? t('overview.liveRoomsHeader', { count: activeRooms.length })
                                        : t('overview.standbyRoomsHeader', { count: standbyRooms.length })}
                                </strong>
                            </div>
                            <span className="text-[11px] text-[var(--text-dim)]">
                                {showingActive
                                    ? t('overview.clickCardAutoConnect')
                                    : t('overview.clickCardOpen')}
                            </span>
                        </div>

                        {featuredRooms.length === 0 ? (
                            <div className="p-4 flex flex-col items-center justify-center gap-2 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                                <span>{t('overview.emptyRoomsList')}</span>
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
                                                    ? t('overview.openAutoConnectTitle', { name: room.name })
                                                    : t('overview.openStandbyTitle', { name: room.name })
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
                                                            {t('overview.openNowBtn')} <ArrowRight size={11} />
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Play size={10} /> {t('overview.openRoomBtn')}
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

                    <section className="ops-panel px-3.5 py-3 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5">
                                <Activity size={13} color="var(--text-accent)" />
                                <strong className="text-[12.5px] text-[var(--text-primary)]">
                                    {t('overview.nodeStatusTitle', { count: nodes.length })}
                                </strong>
                            </div>
                        </div>

                        {nodes.length === 0 ? (
                            <div className="p-4 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                                {t('overview.emptyNodes')}
                            </div>
                        ) : (
                            <div className="flex flex-col gap-2.5">
                                {nodes.map((n) => {
                                    const nodeNameKey = safeTrim(n.name).toLowerCase();
                                    const nodeIpKey = safeTrim(n.ip).toLowerCase();
                                    const count =
                                        nodeCounts.byNode[nodeNameKey] ??
                                        (nodeIpKey ? nodeCounts.byNode[nodeIpKey] : undefined) ??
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
                                                        {t('overview.pointsShort', { count })}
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

                <footer className="flex items-center flex-wrap gap-x-4 gap-y-1.5 pt-2 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                        <Keyboard size={12} /> {t('overview.shortcutsPrefix')}
                    </span>
                    {shortcuts.map((item) => (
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
