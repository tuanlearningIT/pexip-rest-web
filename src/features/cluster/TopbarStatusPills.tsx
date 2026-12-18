import { memo, useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
    AlertTriangle,
    Bell,
    CheckCircle2,
    Trash2,
    Wifi,
    WifiOff,
    X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusDot } from '@/components/StatusDot';
import { LOAD_THRESHOLDS } from '@/constants/layout';
import {
    useNodeParticipantCounts,
    useOpsAlerts,
    useOpsAuth,
    useOpsInfra,
} from '@/context/OpsBackendContext';
import { Z_INDEX } from '@/styles/zIndex';
import { formatTimeVi } from '@/utils/formatters';

function getAlertBorderColor(level: string): string {
    if (level === 'error') return 'var(--status-danger)';
    if (level === 'warning') return 'var(--status-warning)';
    return 'var(--status-success)';
}

interface AlertsIconTriggerProps {
    onJumpToConference?: (conferenceId: string) => void;
    onAlertsOpenChange?: (open: boolean) => void;
}

const AlertsIconTriggerComponent: FC<AlertsIconTriggerProps> = ({
    onJumpToConference,
    onAlertsOpenChange,
}) => {
    const { t } = useTranslation();
    const { backendOnline } = useOpsAuth();
    const { alerts, unreadAlerts, markAlertsRead, clearAlerts } = useOpsAlerts();
    const [showAlerts, setShowAlerts] = useState(false);
    const wrapRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        onAlertsOpenChange?.(showAlerts);
    }, [onAlertsOpenChange, showAlerts]);

    useEffect(() => {
        if (!showAlerts) return;
        const onMouseDown = (e: MouseEvent) => {
            if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) {
                setShowAlerts(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowAlerts(false);
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [showAlerts]);

    const hasErrorAlert = useMemo(() => alerts.some((a) => a.level === 'error'), [alerts]);

    if (!backendOnline) return null;

    const alertActive = unreadAlerts > 0 || hasErrorAlert;

    return (
        <div ref={wrapRef} className="relative">
            <button
                type="button"
                onClick={() => {
                    const next = !showAlerts;
                    setShowAlerts(next);
                    if (next) markAlertsRead();
                }}
                className={`relative w-[26px] h-[26px] border inline-flex items-center justify-center cursor-pointer shrink-0 ${
                    alertActive
                        ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                        : 'bg-[var(--rmx-brandbar-btn-bg)] border-[var(--rmx-brandbar-btn-border)] text-[var(--rmx-brandbar-fg)]'
                }`}
                title={t('header.alertsPanelTitle', { count: alerts.length })}
                aria-label={t('header.alertsAria')}
                aria-expanded={showAlerts}
            >
                <Bell
                    size={14}
                    className={
                        alertActive
                            ? 'shrink-0'
                            : 'text-[var(--rmx-brandbar-emblem-fg)] shrink-0'
                    }
                    aria-hidden="true"
                />
                {unreadAlerts > 0 && (
                    <span
                        aria-live="polite"
                        className="ops-tabular absolute -top-[3px] -right-[3px] min-w-[14px] h-[14px] px-[3px] bg-[var(--status-danger)] text-[var(--status-fg)] text-[9px] font-extrabold leading-[14px] text-center"
                    >
                        {unreadAlerts > 9 ? '9+' : unreadAlerts}
                    </span>
                )}
            </button>

            {showAlerts && (
                <div
                    className="ops-popover absolute right-0 top-[calc(100%+6px)] w-[400px] p-3 flex flex-col gap-2"
                    style={{
                        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 16px)',
                        maxHeight: 'calc(68dvh / var(--ui-zoom, 1))',
                        zIndex: Z_INDEX.popover + 6,
                    }}
                >
                    <div className="flex items-center justify-between gap-2">
                        <strong className="text-xs text-[var(--text-primary)]">
                            {t('header.alertsPanelTitle', { count: alerts.length })}
                        </strong>
                        <div className="flex gap-1">
                            {alerts.length > 0 && (
                                <button
                                    type="button"
                                    onClick={clearAlerts}
                                    className="ops-btn ops-btn--xs"
                                >
                                    <Trash2 size={11} /> {t('header.clearAlerts')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowAlerts(false)}
                                className="ops-btn ops-btn--xs"
                                aria-label={t('header.closeAlertsAria')}
                            >
                                <X size={12} />
                            </button>
                        </div>
                    </div>
                    <div className="flex flex-col gap-1 max-h-[260px] overflow-y-auto">
                        {alerts.length === 0 ? (
                            <div className="p-3.5 text-center text-xs text-[var(--text-muted)]">
                                {t('header.noAlerts')}
                            </div>
                        ) : (
                            alerts.map((a) =>
                                a.conferenceId && onJumpToConference ? (
                                    <button
                                        key={a.id}
                                        type="button"
                                        onClick={() => {
                                            if (a.conferenceId) onJumpToConference(a.conferenceId);
                                            setShowAlerts(false);
                                        }}
                                        className="w-full text-left flex items-center gap-2 px-2 py-1.5 bg-[var(--surface-sub)] border-0 border-l-[3px] cursor-pointer"
                                        style={{ borderLeftColor: getAlertBorderColor(a.level) }}
                                    >
                                        <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                            {formatTimeVi(new Date(a.time))}
                                        </span>
                                        <span className="text-[11.5px] text-[var(--text-primary)]">
                                            {a.text}
                                        </span>
                                    </button>
                                ) : (
                                    <div
                                        key={a.id}
                                        className="flex items-center gap-2 px-2 py-1.5 bg-[var(--surface-sub)] border-l-[3px] cursor-default"
                                        style={{ borderLeftColor: getAlertBorderColor(a.level) }}
                                    >
                                        <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                            {formatTimeVi(new Date(a.time))}
                                        </span>
                                        <span className="text-[11.5px] text-[var(--text-primary)]">
                                            {a.text}
                                        </span>
                                    </div>
                                )
                            )
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export const AlertsIconTrigger = memo(AlertsIconTriggerComponent);

const BottomStatusBarComponent: FC = () => {
    const { t } = useTranslation();
    const { backendOnline } = useOpsAuth();
    const { platforms, license } = useOpsInfra();
    const { wsConnected } = useOpsAlerts();
    const nodeCounts = useNodeParticipantCounts(backendOnline);
    const [showLicense, setShowLicense] = useState(false);
    const licenseRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!showLicense) return;
        const onMouseDown = (e: MouseEvent) => {
            if (licenseRef.current && e.target instanceof Node && !licenseRef.current.contains(e.target)) {
                setShowLicense(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowLicense(false);
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [showLicense]);

    const { anyPlatformConnected, allNodes, hasHighLoad, avgLoadPct } = useMemo(() => {
        let connected = false;
        const collectedNodes = [];
        let highLoad = false;
        let loadSum = 0;
        for (const p of platforms) {
            if (p.connected) connected = true;
            for (const n of p.nodes) {
                collectedNodes.push(n);
                loadSum += n.mediaLoad;
                if (n.mediaLoad > LOAD_THRESHOLDS.criticalPct || n.maintenance) {
                    highLoad = true;
                }
            }
        }
        return {
            anyPlatformConnected: connected,
            allNodes: collectedNodes,
            hasHighLoad: highLoad,
            avgLoadPct: collectedNodes.length > 0 ? Math.round(loadSum / collectedNodes.length) : 0,
        };
    }, [platforms]);

    const usedPorts = license.portsUsed > 0 ? license.portsUsed : nodeCounts.total;
    const licPct =
        anyPlatformConnected && license.portsTotal > 0
            ? Math.min(100, Math.round((usedPorts / license.portsTotal) * 100))
            : 0;
    const licDanger = licPct > LOAD_THRESHOLDS.licenseDangerPct;
    const licWarning = !licDanger && licPct > LOAD_THRESHOLDS.warningPct;

    if (!backendOnline) {
        return (
            <footer
                className="h-6 px-2.5 bg-[var(--surface-sub)] border-t border-[var(--border-default)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)] shrink-0 select-none overflow-x-auto"
                aria-label={t('cluster.footerAria')}
            >
                <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <StatusDot state="disconnected" size={6} title="Standalone" />
                    <span>Standalone Pexip Client API</span>
                </div>
            </footer>
        );
    }

    const barColor = licDanger
        ? 'var(--status-danger)'
        : licWarning
            ? 'var(--status-warning)'
            : 'var(--status-success)';

    const portsDisplay = !anyPlatformConnected
        ? '—'
        : license.portsTotal > 0
            ? t('cluster.footerPortsValue', { used: usedPorts, total: license.portsTotal })
            : `${usedPorts} / —`;

    const portsTitle = !anyPlatformConnected
        ? t('cluster.footerDegraded')
        : t('cluster.footerPortsTitle', {
              used: usedPorts,
              total: license.portsTotal || '∞',
              pct: licPct,
          });

    const systemStatus = !wsConnected || !anyPlatformConnected
        ? {
              label: t('cluster.footerSystemError'),
              tone: 'danger' as const,
              title: t('cluster.footerDegraded'),
          }
        : allNodes.length === 0 || hasHighLoad
            ? {
                  label: t('cluster.footerSystemWarning'),
                  tone: 'warning' as const,
                  title: t('cluster.footerSystemWarning'),
              }
            : {
                  label: t('cluster.footerSystemHealthy'),
                  tone: 'success' as const,
                  title: t('cluster.footerLiveWs', { count: allNodes.length }),
              };

    return (
        <footer
            className="h-[var(--footer-h)] px-2 bg-[var(--surface-sub)] border-t border-[var(--border-default)] flex items-center justify-between gap-2.5 text-[11px] text-[var(--text-primary)] relative z-[var(--z-footer)] shrink-0 select-none whitespace-nowrap"
            aria-label={t('cluster.footerAria')}
        >
            <div className="flex items-center gap-2.5 min-w-0">
                <span
                    className="inline-flex items-center gap-1 whitespace-nowrap"
                    title={wsConnected ? t('cluster.footerLiveWs', { count: allNodes.length }) : t('cluster.footerDegraded')}
                    aria-label={wsConnected ? t('cluster.footerLiveWs', { count: allNodes.length }) : t('cluster.footerDegraded')}
                >
                    {wsConnected && anyPlatformConnected ? (
                        <Wifi size={12} className="text-[var(--text-success)] shrink-0" />
                    ) : (
                        <WifiOff size={12} className="text-[var(--status-danger)] shrink-0" />
                    )}
                </span>
            </div>

            <div className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
                {allNodes.length > 0 && (
                    <span
                        className={`ops-mono ops-tabular text-[10.5px] font-bold px-1.5 border border-[var(--border-subtle)] ${
                            avgLoadPct > LOAD_THRESHOLDS.criticalPct
                                ? 'text-[var(--badge-red-text)]'
                                : avgLoadPct > LOAD_THRESHOLDS.warningPct
                                    ? 'text-[var(--badge-amber-text)]'
                                    : 'text-[var(--text-primary)]'
                        }`}
                        title={t('cluster.footerCpu')}
                    >
                        {t('cluster.footerCpu')} {avgLoadPct}%
                    </span>
                )}

                <div ref={licenseRef} className="relative inline-flex items-center gap-1.5 whitespace-nowrap">
                    <button
                        type="button"
                        onClick={() => setShowLicense((v) => !v)}
                        title={portsTitle}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap border-0 bg-transparent px-0.5 cursor-pointer text-inherit"
                    >
                        <span className="text-[var(--text-muted)] text-[10.5px] font-semibold">
                            {t('cluster.footerLicenseLabel')}
                        </span>
                        <span className="relative w-[76px] h-[15px] px-1 bg-[var(--surface-panel)] border border-[var(--border-default)] flex items-center justify-center overflow-hidden">
                            <span
                                className="absolute left-0 top-0 bottom-0 transition-[width] duration-200 opacity-[0.28]"
                                style={{ width: `${licPct}%`, backgroundColor: barColor }}
                            />
                            <span className="ops-mono ops-tabular relative z-[1] text-[10px] font-bold text-[var(--text-primary)]">
                                {portsDisplay}
                            </span>
                        </span>
                    </button>

                    {showLicense && (
                        <div
                            className="ops-popover absolute right-0 bottom-[calc(100%+8px)] w-[300px] p-3 flex flex-col gap-2"
                            style={{
                                maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
                                zIndex: Z_INDEX.popover + 4,
                            }}
                        >
                            <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border-subtle)]">
                                <span className="font-bold text-xs text-[var(--text-primary)]">
                                    {t('cluster.footerLicensePopoverTitle')}
                                </span>
                                <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--ghost"
                                    onClick={() => setShowLicense(false)}
                                    aria-label={t('common.close')}
                                >
                                    <X size={12} />
                                </button>
                            </div>

                            <div className="flex flex-col gap-1.5 text-[11.5px]">
                                <div className="flex justify-between">
                                    <span className="text-[var(--text-muted)]">{t('cluster.footerLicenseActivePorts')}</span>
                                    <strong className="ops-mono ops-tabular text-[var(--text-primary)]">
                                        {portsDisplay} ({licPct}%)
                                    </strong>
                                </div>
                                <div className="h-[6px] bg-[var(--surface-sub)] border border-[var(--border-subtle)] overflow-hidden">
                                    <div
                                        className="h-full transition-[width] duration-200"
                                        style={{ width: `${licPct}%`, backgroundColor: barColor }}
                                    />
                                </div>
                                <div className="flex justify-between">
                                    <span className="text-[var(--text-muted)]">{t('cluster.footerLicenseParticipants')}</span>
                                    <strong className="ops-mono ops-tabular text-[var(--text-primary)]">
                                        {nodeCounts.total}
                                    </strong>
                                </div>
                            </div>

                            <div className="pt-1 border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
                                <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                                    {t('cluster.footerLicenseNodesTitle')}
                                </div>
                                {allNodes.length === 0 ? (
                                    <div className="text-[11px] text-[var(--text-dim)]">
                                        {t('cluster.footerLicenseNoNodes')}
                                    </div>
                                ) : (
                                    allNodes.map((n) => {
                                        const pct = Math.max(0, Math.min(100, Math.round(n.mediaLoad)));
                                        const nColor =
                                            pct > LOAD_THRESHOLDS.criticalPct
                                                ? 'var(--status-danger)'
                                                : pct > LOAD_THRESHOLDS.warningPct
                                                    ? 'var(--status-warning)'
                                                    : 'var(--accent-primary)';
                                        return (
                                            <div key={n.id} className="flex flex-col gap-0.5 text-[11px]">
                                                <div className="flex justify-between">
                                                    <span className="font-semibold text-[var(--text-primary)] truncate">
                                                        {n.name}
                                                    </span>
                                                    <span className="ops-mono ops-tabular font-bold" style={{ color: nColor }}>
                                                        {pct}%
                                                    </span>
                                                </div>
                                                <div className="h-[5px] bg-[var(--surface-sub)] border border-[var(--border-subtle)] overflow-hidden">
                                                    <div className="h-full" style={{ width: `${pct}%`, backgroundColor: nColor }} />
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            <div className="ops-mono text-[10px] text-[var(--text-dim)] text-right">
                                {t('cluster.footerLicenseUpdatedAt', { time: formatTimeVi(new Date()) })}
                            </div>
                        </div>
                    )}
                </div>

                <span
                    className={`inline-flex items-center gap-1 font-bold whitespace-nowrap ${
                        systemStatus.tone === 'danger'
                            ? 'text-[var(--badge-red-text)]'
                            : systemStatus.tone === 'warning'
                                ? 'text-[var(--badge-amber-text)]'
                                : 'text-[var(--text-success)]'
                    }`}
                    title={systemStatus.title}
                >
                    {systemStatus.tone !== 'success' ? (
                        <AlertTriangle size={11} />
                    ) : (
                        <CheckCircle2 size={11} />
                    )}
                    <span>{systemStatus.label}</span>
                </span>
            </div>
        </footer>
    );
};

export const BottomStatusBar = memo(BottomStatusBarComponent);
export const TopbarStatusPills = BottomStatusBar;
