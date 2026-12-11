import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ENV_CONFIG } from '@/config/env';
import { useOpsAuth, useOpsRoomStore } from '@/context/OpsBackendContext';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { BottomStatusBar, ClusterSidebar } from '@/features/cluster';
import { useResizableSidebars } from '@/hooks/useResizableSidebars';
import { useRoomTabs } from '@/hooks/useRoomTabs';
import { useThemeMode } from '@/hooks/useThemeMode';
import { useViewportTier } from '@/hooks/useViewportTier';
import { AppHeader, ClusterOverviewHome, RoomWorkspace } from '@/pages/ops-cockpit';
import { checkPexipNodesHealthApi, opsApi } from '@/services';
import type { AdminModuleKey, ClusterRoomOverview, NodeHealthResult, RoomTabSummary } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

const EMPTY_TAB_SUMMARIES: Record<string, RoomTabSummary> = {};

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

function isCalendarUrlInitial(): boolean {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#calendar' || params.get('view') === 'calendar';
}

const LEFT_RAIL_STORAGE_KEY = 'pexip_ops_left_collapsed_v1';

function loadLeftCollapsed(): boolean {
    try {
        return window.localStorage.getItem(LEFT_RAIL_STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

export function App() {
    const { theme, setTheme, toggleTheme } = useThemeMode();
    const { booting, backendOnline, user, hasPerm } = useOpsAuth();

    if (booting) {
        return (
            <div style={{ minHeight: 'calc(100vh / var(--ui-zoom, 1))', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-secondary)' }}>
                <Loader2 size={20} className="ops-spin" color="var(--text-accent)" />
                <span>Đang khởi tạo Trung tâm Điều hành Pexip...</span>
            </div>
        );
    }

    if (backendOnline && !user) {
        return <LoginScreen />;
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
    const { backendOnline } = useOpsAuth();
    const roomStore = useOpsRoomStore();

    const [mgmtNode, setMgmtNode] = useState<string>(ENV_CONFIG.mgmtIp);
    const [mgmtUser, setMgmtUser] = useState<string>(ENV_CONFIG.mgmtUser);
    const [mgmtPass, setMgmtPass] = useState<string>('');
    const mgmtNodeRef = useRef(mgmtNode);
    const openRoomReqSeqRef = useRef(0);
    useEffect(() => {
        mgmtNodeRef.current = mgmtNode;
    }, [mgmtNode]);

    const [nodeHealthResults, setNodeHealthResults] = useState<NodeHealthResult[]>([]);
    const [checkingHealth, setCheckingHealth] = useState(false);
    const [clusterRooms, setClusterRooms] = useState<ClusterRoomOverview[]>([]);
    const [activeModule, setActiveModule] = useState<AdminModuleKey | null>(null);
    const [showChangePw, setShowChangePw] = useState(false);
    const [showCalendar, setShowCalendar] = useState<boolean>(isCalendarUrlInitial);
    const [leftCollapsed, setLeftCollapsed] = useState<boolean>(loadLeftCollapsed);
    const [mobileLeftOpen, setMobileLeftOpen] = useState<boolean>(false);
    const { isCompactViewport } = useViewportTier();
    const effectiveLeftCollapsed = isCompactViewport ? !mobileLeftOpen : leftCollapsed;
    const { startResizeLeft, resetLeftWidth, startResizeRight, resetRightWidth } =
        useResizableSidebars({ leftCollapsed: effectiveLeftCollapsed });

    useEffect(() => {
        if (!isCompactViewport || !mobileLeftOpen) return;
        window.dispatchEvent(new CustomEvent<'left' | 'right'>('ops:compact-drawer-open', { detail: 'left' }));
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setMobileLeftOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isCompactViewport, mobileLeftOpen]);

    useEffect(() => {
        if (!isCompactViewport) return;
        const onOtherDrawerOpen = (e: Event) => {
            if ((e as CustomEvent<'left' | 'right'>).detail === 'right') {
                setMobileLeftOpen(false);
            }
        };
        window.addEventListener('ops:compact-drawer-open', onOtherDrawerOpen);
        return () => window.removeEventListener('ops:compact-drawer-open', onOtherDrawerOpen);
    }, [isCompactViewport]);

    const {
        tabs,
        visibleTabs,
        activeTabId,
        setActiveTabId,
        tabSummaries,
        closingTabIds,
        globalStats,
        registerWorkspaceHandle,
        logToActiveTab,
        openDevStudioOnActiveTab,
        getActiveSummary,
        handleSummaryChange,
        handleAddManualTab,
        handleOpenRoomFromDashboard,
        handleCloseTab,
    } = useRoomTabs(storageScope);

    const handleToggleLeft = useCallback(() => {
        if (isCompactViewport) {
            setMobileLeftOpen((prev) => !prev);
            return;
        }
        setLeftCollapsed((prev) => {
            const next = !prev;
            try {
                window.localStorage.setItem(LEFT_RAIL_STORAGE_KEY, next ? '1' : '0');
            } catch {
                // ignore
            }
            return next;
        });
    }, [isCompactViewport]);

    const handleOpenChangePassword = useCallback(() => setShowChangePw(true), []);
    const handleCloseChangePassword = useCallback(() => setShowChangePw(false), []);
    const handleCloseAdminModule = useCallback(() => setActiveModule(null), []);
    const handleOpenCalendar = useCallback(() => {
        setShowCalendar(true);
        if (window.location.hash !== '#calendar') {
            window.history.replaceState(null, '', '#calendar');
        }
    }, []);
    const handleCloseCalendar = useCallback(() => {
        setShowCalendar(false);
        if (window.location.hash === '#calendar') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
    }, []);

    const handleCheckHealth = useCallback(async () => {
        const activeSummary = getActiveSummary();
        const backendNodeIps = roomStore
            .getPlatforms()
            .flatMap((p) => [p.managementNode, ...p.nodes.map((n) => n.ip ?? '')].filter(Boolean));
        const targetHosts = [
            ...backendNodeIps,
            mgmtNodeRef.current.trim(),
            activeSummary?.nodeAddress ?? '',
            ENV_CONFIG.nodeIp,
            ...ENV_CONFIG.fallbackNodes,
        ].filter(Boolean);

        if (targetHosts.length === 0) {
            logToActiveTab(
                '// Chưa có IP node nào để kiểm tra. Hãy nhập Node IP hoặc cấu hình trong server/.env.'
            );
            return;
        }

        setCheckingHealth(true);
        try {
            const data = await checkPexipNodesHealthApi(targetHosts, 443);
            setNodeHealthResults(data.results);
            logToActiveTab(JSON.stringify(data, null, 2));
        } catch (err: unknown) {
            logToActiveTab(`Lỗi kiểm tra mạng: ${getErrorMessage(err)}`);
        } finally {
            setCheckingHealth(false);
        }
    }, [getActiveSummary, logToActiveTab, roomStore]);

    const handleOpenRoomUnified = useCallback(
        (room: ClusterRoomOverview) => {
            if (isCompactViewport) setMobileLeftOpen(false);
            if (!backendOnline) {
                handleOpenRoomFromDashboard(room);
                return;
            }
            const reqSeq = ++openRoomReqSeqRef.current;
            void opsApi
                .monitorTicket(room.primaryAlias, 'host')
                .then((ticket) => {
                    if (reqSeq !== openRoomReqSeqRef.current) return;
                    handleOpenRoomFromDashboard({
                        ...room,
                        hostPin: ticket.pin ?? room.hostPin,
                        mediaNodeIp: ticket.nodeIp || room.mediaNodeIp,
                    });
                })
                .catch(() => {
                    if (reqSeq !== openRoomReqSeqRef.current) return;
                    handleOpenRoomFromDashboard(room);
                });
        },
        [backendOnline, handleOpenRoomFromDashboard, isCompactViewport]
    );

    const handleJumpToConference = useCallback(
        (conferenceId: string) => {
            const c = roomStore.getConferences().find((x) => x.id === conferenceId);
            if (!c) return;
            handleOpenRoomUnified({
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
        [handleOpenRoomUnified, roomStore]
    );

    const handleOpenOpsConsoleFromCalendar = useCallback(
        (vmrAlias: string) => {
            handleCloseCalendar();
            const normalized = vmrAlias.trim();
            if (!normalized) return;
            const existing = roomStore
                .getConferences()
                .find((c) => c.alias.toLowerCase() === normalized.toLowerCase());
            handleOpenRoomUnified({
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
        [handleCloseCalendar, handleOpenRoomUnified, roomStore]
    );

    const handleCloseTabClick = useCallback(
        (tabId: string) => {
            void handleCloseTab(tabId);
        },
        [handleCloseTab]
    );

    const handleCheckHealthClick = useCallback(() => {
        void handleCheckHealth();
    }, [handleCheckHealth]);

    const effectiveActiveTabId =
        visibleTabs.length === 0
            ? ''
            : visibleTabs.some((t) => t.id === activeTabId)
                ? activeTabId
                : visibleTabs[0].id;

    const activeTab = visibleTabs.find((t) => t.id === effectiveActiveTabId);
    const activeAlias = (
        tabSummaries[effectiveActiveTabId]?.alias ||
        activeTab?.initialConferenceAlias ||
        ''
    )
        .trim()
        .toLowerCase();

    return (
        <>
            {showCalendar && (
                <Suspense
                    fallback={
                        <div className="h-full flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)] gap-2">
                            <Loader2 size={16} className="ops-spin" />
                            <span>Đang mở Pexip Meeting Calendar...</span>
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
                leftCollapsed={effectiveLeftCollapsed}
                onToggleLeft={handleToggleLeft}
                checkingHealth={checkingHealth}
                onCheckHealth={handleCheckHealthClick}
                onOpenModule={setActiveModule}
                onOpenDevStudio={openDevStudioOnActiveTab}
                onOpenChangePassword={handleOpenChangePassword}
                onOpenCalendar={handleOpenCalendar}
                onJumpToConference={handleJumpToConference}
            />

            <div className="cockpit-body">
                {isCompactViewport && mobileLeftOpen && (
                    <div
                        className="cockpit-drawer-backdrop"
                        onClick={() => setMobileLeftOpen(false)}
                        aria-hidden="true"
                    />
                )}
                <ClusterSidebar
                    collapsed={effectiveLeftCollapsed}
                    onToggleCollapse={handleToggleLeft}
                    mgmtNode={mgmtNode}
                    setMgmtNode={setMgmtNode}
                    username={mgmtUser}
                    setUsername={setMgmtUser}
                    password={mgmtPass}
                    setPassword={setMgmtPass}
                    activeAlias={activeAlias}
                    tabSummaries={tabSummaries}
                    onOpenRoom={handleOpenRoomUnified}
                    onAddTab={handleAddManualTab}
                    onRoomsLoaded={setClusterRooms}
                    onLogResponse={logToActiveTab}
                />

                {!effectiveLeftCollapsed && !isCompactViewport && (
                    <div
                        className="cockpit-resizer"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="Kéo để thay đổi độ rộng cột bên trái"
                        title="Kéo để đổi độ rộng cột trái (Nháy đúp để khôi phục mặc định)"
                        onPointerDown={startResizeLeft}
                        onDoubleClick={resetLeftWidth}
                    />
                )}

                <main className="cockpit-main">
                    {visibleTabs.length === 0 && (
                        <ClusterOverviewHome
                            rooms={clusterRooms}
                            onOpenRoom={handleOpenRoomUnified}
                            onAddManualTab={handleAddManualTab}
                            onOpenModule={setActiveModule}
                            onOpenCalendar={handleOpenCalendar}
                        />
                    )}
                    {tabs.map((tab) => {
                        const tabIsActive = !tab.hidden && tab.id === effectiveActiveTabId;
                        return (
                            <RoomWorkspace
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
                                nodeHealthResults={nodeHealthResults}
                                checkingHealth={checkingHealth}
                                availableRooms={clusterRooms}
                                onCheckHealth={handleCheckHealthClick}
                                onSummaryChange={handleSummaryChange}
                                onResizeRightStart={startResizeRight}
                                onResetRightWidth={resetRightWidth}
                                allTabs={visibleTabs}
                                activeTabId={effectiveActiveTabId}
                                tabSummaries={tabIsActive ? tabSummaries : EMPTY_TAB_SUMMARIES}
                                closingTabIds={closingTabIds}
                                liveSseCount={globalStats.sseCount}
                                onSelectRoomTab={setActiveTabId}
                                onAddRoomTab={handleAddManualTab}
                                onCloseRoomTab={handleCloseTabClick}
                            />
                        );
                    })}
                </main>
            </div>

            <BottomStatusBar />

            {activeModule && (
                <Suspense fallback={null}>
                    <LazyAdminModalShell
                        moduleKey={activeModule}
                        onSelectModule={setActiveModule}
                        onOpenCalendar={handleOpenCalendar}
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
