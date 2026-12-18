import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ENV_CONFIG } from '@/config/env';
import { useOpsAuth, useOpsRoomStore } from '@/context/OpsBackendContext';
import { BottomStatusBar, ClusterSidebar } from '@/features/cluster';
import { useResizableSidebars } from '@/hooks/useResizableSidebars';
import { useRoomTabs } from '@/hooks/useRoomTabs';
import { useThemeMode } from '@/hooks/useThemeMode';
import { AppHeader } from '@/pages/ops-cockpit/AppHeader';
import { useCockpitUiState, useOpsStore } from '@/stores';
import type { ClusterRoomOverview } from '@/types/pexip';
import { coerceAliasList, safeTrim } from '@/utils/formatters';
import { installRmxWindowManager } from '@/utils/rmxModalWindows';

async function retryImport<T>(importer: () => Promise<T>, retries = 2): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
            return await importer();
        } catch (err) {
            lastError = err;
            if (attempt < retries) {
                await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            }
        }
    }
    throw lastError;
}

const LazyLoginScreen = lazy(() =>
    retryImport(() => import('@/features/auth/LoginScreen').then((m) => ({ default: m.LoginScreen })))
);
const LazyClusterOverviewHome = lazy(() =>
    retryImport(() =>
        import('@/pages/ops-cockpit/ClusterOverviewHome').then((m) => ({
            default: m.ClusterOverviewHome,
        }))
    )
);
const LazyRoomWorkspace = lazy(() =>
    retryImport(() =>
        import('@/pages/ops-cockpit/RoomWorkspace').then((m) => ({
            default: m.RoomWorkspace,
        }))
    )
);
const LazyAdminModalShell = lazy(() =>
    retryImport(() => import('@/pages/admin-console').then((m) => ({ default: m.AdminModalShell })))
);
const LazyPortalView = lazy(() =>
    retryImport(() => import('@/pages/portal').then((m) => ({ default: m.PortalView })))
);
const LazyChangePasswordModal = lazy(() =>
    retryImport(() => import('@/features/auth/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal })))
);
const LazyCalendarPage = lazy(() =>
    retryImport(() => import('@/features/calendar').then((m) => ({ default: m.CalendarPage })))
);

const EMPTY_CLUSTER_ROOMS: ClusterRoomOverview[] = [];

export function App() {
    const { t } = useTranslation();
    const { theme, setTheme, toggleTheme } = useThemeMode();
    const { booting, backendOnline, user, hasPerm } = useOpsAuth();

    if (booting) {
        return (
            <div style={{ minHeight: 'calc(100vh / var(--ui-zoom, 1))', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-secondary)' }}>
                <Loader2 size={20} className="ops-spin" color="var(--text-accent)" />
                <span>{t('app.booting')}</span>
            </div>
        );
    }

    if (backendOnline && !user) {
        return (
            <Suspense fallback={null}>
                <LazyLoginScreen theme={theme} onToggleTheme={toggleTheme} />
            </Suspense>
        );
    }

    if (backendOnline && user && !hasPerm('console')) {
        return (
            <Suspense fallback={null}>
                <LazyPortalView theme={theme} onSelectTheme={setTheme} />
            </Suspense>
        );
    }

    const storageScope = backendOnline ? (user?.id ?? null) : 'standalone';
    return (
        <CockpitShell
            key={storageScope ?? 'anon'}
            storageScope={storageScope}
            theme={theme}
            onToggleTheme={toggleTheme}
        />
    );
}

interface CockpitShellProps {
    storageScope: string | null;
    theme: ReturnType<typeof useThemeMode>['theme'];
    onToggleTheme: () => void;
}

function CockpitShell({ storageScope, theme, onToggleTheme }: CockpitShellProps) {
    const { t } = useTranslation();
    const roomStore = useOpsRoomStore();
    const { registerBeforeLogout } = useOpsAuth();

    const [mgmtNode, setMgmtNode] = useState<string>(ENV_CONFIG.mgmtIp);
    const [mgmtUser, setMgmtUser] = useState<string>(ENV_CONFIG.mgmtUser);
    const [mgmtPass, setMgmtPass] = useState<string>('');
    const [clusterRooms, setClusterRooms] = useState<ClusterRoomOverview[]>([]);
    const {
        activeAdminModule: activeModule,
        setActiveAdminModule: setActiveModule,
        showCalendar,
        setShowCalendar,
        showChangePassword: showChangePw,
        setShowChangePassword: setShowChangePw,
    } = useCockpitUiState();
    const { startResizeLeft, resetLeftWidth, startResizeRight, resetRightWidth } =
        useResizableSidebars({ leftCollapsed: false });

    useEffect(() => installRmxWindowManager(), []);

    const {
        tabs,
        visibleTabs,
        activeTabId,
        tabSummaries,
        registerWorkspaceHandle,
        logToActiveTab,
        handleSummaryChange,
        handleOpenRoomFromDashboard,
        handleCloseTab,
        disconnectAllTabs,
    } = useRoomTabs(storageScope);

    useEffect(
        () => registerBeforeLogout(disconnectAllTabs),
        [disconnectAllTabs, registerBeforeLogout]
    );

    const autoOpenedInitialRoomRef = useRef(false);
    const userClosedRoomRef = useRef(false);

    useEffect(() => {
        if (autoOpenedInitialRoomRef.current || userClosedRoomRef.current) return;
        if (visibleTabs.length > 0) {
            autoOpenedInitialRoomRef.current = true;
            return;
        }
        const firstLive = clusterRooms.find((r) => r.isActive);
        if (!firstLive) return;
        autoOpenedInitialRoomRef.current = true;
        handleOpenRoomFromDashboard(firstLive);
    }, [clusterRooms, handleOpenRoomFromDashboard, visibleTabs.length]);

    const handleOpenChangePassword = useCallback(() => setShowChangePw(true), [setShowChangePw]);
    const handleCloseChangePassword = useCallback(() => setShowChangePw(false), [setShowChangePw]);
    const handleOpenVmrManager = useCallback(() => setActiveModule('vmr'), [setActiveModule]);
    const handleCloseAdminModule = useCallback(() => setActiveModule(null), [setActiveModule]);
    const handleOpenCalendar = useCallback(() => {
        setShowCalendar(true);
        if (window.location.hash !== '#calendar') {
            window.history.replaceState(null, '', '#calendar');
        }
    }, [setShowCalendar]);
    const handleCloseCalendar = useCallback(() => {
        setShowCalendar(false);
        if (window.location.hash === '#calendar') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
    }, [setShowCalendar]);

    const handleJumpToConference = useCallback(
        (conferenceId: string) => {
            const c = roomStore.getConferences().find((x) => x.id === conferenceId);
            if (!c) return;
            handleOpenRoomFromDashboard({
                key: c.id,
                name: c.name,
                primaryAlias: c.alias,
                aliases: [c.alias],
                serviceType: c.serviceType,
                isActive: true,
                participantCount: 0,
                isLocked: c.locked,
                hostPin: '',
            });
        },
        [handleOpenRoomFromDashboard, roomStore]
    );

    const handleOpenOpsConsoleFromCalendar = useCallback(
        (vmrAlias: string) => {
            handleCloseCalendar();
            const normalized = safeTrim(vmrAlias);
            if (!normalized) return;
            const existing = roomStore
                .getConferences()
                .find((c) => safeTrim(c.alias).toLowerCase() === normalized.toLowerCase());
            handleOpenRoomFromDashboard({
                key: existing?.id ?? `cal-${normalized}`,
                name: existing?.name ?? normalized,
                primaryAlias: existing?.alias ?? normalized,
                aliases: [existing?.alias ?? normalized],
                serviceType: existing?.serviceType ?? 'conference',
                isActive: true,
                participantCount: 0,
                isLocked: existing?.locked ?? false,
                hostPin: '',
            });
        },
        [handleCloseCalendar, handleOpenRoomFromDashboard, roomStore]
    );

    const handleOpenRoomByAlias = useCallback(
        (targetAlias: string) => {
            const safeTarget = safeTrim(targetAlias);
            const needle = safeTarget.toLowerCase();
            if (!needle) return;
            const matchedCluster = clusterRooms.find(
                (r) =>
                    safeTrim(r.primaryAlias).toLowerCase() === needle ||
                    safeTrim(r.name).toLowerCase() === needle ||
                    coerceAliasList(r.aliases).some((a) => a.toLowerCase() === needle)
            );
            if (matchedCluster) {
                handleOpenRoomFromDashboard(matchedCluster);
                return;
            }
            const existing = roomStore
                .getConferences()
                .find(
                    (c) =>
                        safeTrim(c.alias).toLowerCase() === needle ||
                        safeTrim(c.name).toLowerCase() === needle
                );
            handleOpenRoomFromDashboard({
                key: existing?.id ?? `transfer-${needle}`,
                name: existing?.name ?? safeTarget,
                primaryAlias: existing?.alias ?? safeTarget,
                aliases: [existing?.alias ?? safeTarget],
                serviceType: existing?.serviceType ?? 'conference',
                isActive: true,
                participantCount: 0,
                isLocked: existing?.locked ?? false,
                hostPin: '',
            });
        },
        [clusterRooms, handleOpenRoomFromDashboard, roomStore]
    );

    const handleCloseTabClick = useCallback(
        (tabId: string) => {
            userClosedRoomRef.current = true;
            void handleCloseTab(tabId);
        },
        [handleCloseTab]
    );

    const effectiveActiveTabId =
        visibleTabs.length === 0
            ? ''
            : visibleTabs.some((t) => t.id === activeTabId)
                ? activeTabId
                : visibleTabs[0].id;

    useEffect(() => {
        useOpsStore.getState().setActiveRoomId(effectiveActiveTabId);
    }, [effectiveActiveTabId]);

    const activeTab = visibleTabs.find((t) => t.id === effectiveActiveTabId);
    const activeAlias = (
        safeTrim(tabSummaries[effectiveActiveTabId]?.alias) ||
        safeTrim(activeTab?.initialConferenceAlias)
    ).toLowerCase();

    return (
        <>
            {showCalendar && (
                <Suspense
                    fallback={
                        <div className="h-full flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)] gap-2">
                            <Loader2 size={16} className="ops-spin" />
                            <span>{t('app.openingCalendar')}</span>
                        </div>
                    }
                >
                    <LazyCalendarPage
                        theme={theme}
                        onToggleTheme={onToggleTheme}
                        onExitCalendar={handleCloseCalendar}
                        onOpenOpsConsole={handleOpenOpsConsoleFromCalendar}
                    />
                </Suspense>
            )}

            <div className={showCalendar ? 'ops-cockpit-shell hidden' : 'ops-cockpit-shell'}>
            <AppHeader
                theme={theme}
                onToggleTheme={onToggleTheme}
                onOpenModule={setActiveModule}
                onOpenChangePassword={handleOpenChangePassword}
                onOpenCalendar={handleOpenCalendar}
                onJumpToConference={handleJumpToConference}
            />

            <div className="cockpit-body">
                <ClusterSidebar
                    mgmtNode={mgmtNode}
                    setMgmtNode={setMgmtNode}
                    username={mgmtUser}
                    setUsername={setMgmtUser}
                    password={mgmtPass}
                    setPassword={setMgmtPass}
                    activeAlias={activeAlias}
                    tabSummaries={tabSummaries}
                    onOpenRoom={handleOpenRoomFromDashboard}
                    onCloseActiveRoom={
                        effectiveActiveTabId
                            ? () => handleCloseTabClick(effectiveActiveTabId)
                            : undefined
                    }
                    onRoomsLoaded={setClusterRooms}
                    onCreateRoom={handleOpenVmrManager}
                    onLogResponse={logToActiveTab}
                />

                <div
                    className="cockpit-resizer"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={t('app.resizeLeftAria')}
                    title={t('app.resizeWidthTitle')}
                    onPointerDown={startResizeLeft}
                    onDoubleClick={resetLeftWidth}
                />

                <main className="cockpit-main">
                    <Suspense
                        fallback={
                            <div className="h-full flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)] gap-2">
                                <Loader2 size={16} className="ops-spin" />
                            </div>
                        }
                    >
                        {visibleTabs.length === 0 && (
                            <LazyClusterOverviewHome
                                rooms={clusterRooms}
                                onOpenRoom={handleOpenRoomFromDashboard}
                                onOpenModule={setActiveModule}
                                onOpenCalendar={handleOpenCalendar}
                            />
                        )}
                        {tabs.map((tab) => {
                            const tabIsActive = !tab.hidden && tab.id === effectiveActiveTabId;
                            return (
                                <LazyRoomWorkspace
                                    key={tab.id}
                                    tabId={tab.id}
                                    onRegisterHandle={registerWorkspaceHandle}
                                    roomLabel={tab.roomLabel}
                                    isActive={tabIsActive}
                                    initialNodeAddress={tab.initialNodeAddress}
                                    initialConferenceAlias={tab.initialConferenceAlias}
                                    initialDisplayName={tab.initialDisplayName}
                                    initialPin={tab.initialPin}
                                    initialDefaultLayout={tab.initialDefaultLayout}
                                    autoConnect={tab.autoConnect}
                                    mgmtNode={mgmtNode}
                                    mgmtUser={mgmtUser}
                                    mgmtPass={mgmtPass}
                                    availableRooms={tabIsActive ? clusterRooms : EMPTY_CLUSTER_ROOMS}
                                    onOpenRoomByAlias={handleOpenRoomByAlias}
                                    onSummaryChange={handleSummaryChange}
                                    onResizeRightStart={startResizeRight}
                                    onResetRightWidth={resetRightWidth}
                                />
                            );
                        })}
                    </Suspense>
                </main>
            </div>

            <BottomStatusBar />

            {activeModule && (
                <Suspense fallback={null}>
                    <LazyAdminModalShell
                        moduleKey={activeModule}
                        onSelectModule={setActiveModule}
                        onOpenCalendar={handleOpenCalendar}
                        onOpenOpsConsole={handleOpenOpsConsoleFromCalendar}
                        onClose={handleCloseAdminModule}
                    />
                </Suspense>
            )}

            {showChangePw && (
                <Suspense fallback={null}>
                    <LazyChangePasswordModal onClose={handleCloseChangePassword} />
                </Suspense>
            )}
        </div>
        </>
    );
}

export default App;
