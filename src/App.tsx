import { lazy, Suspense, useCallback, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ENV_CONFIG } from '@/config/env';
import { useOpsAuth, useOpsRoomStore } from '@/context/OpsBackendContext';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { ClusterSidebar, ClusterStatusFooter } from '@/features/cluster';
import { useRoomTabs } from '@/hooks/useRoomTabs';
import { useThemeMode } from '@/hooks/useThemeMode';
import { AppHeader, RoomWorkspace } from '@/pages/ops-cockpit';
import { checkPexipNodesHealthApi, opsApi } from '@/services';
import type { AdminModuleKey, ClusterRoomOverview, NodeHealthResult } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';

const LazyAdminModalShell = lazy(() =>
    import('@/pages/admin-console').then((m) => ({ default: m.AdminModalShell }))
);
const LazyPortalView = lazy(() =>
    import('@/pages/portal').then((m) => ({ default: m.PortalView }))
);
const LazyChangePasswordModal = lazy(() =>
    import('@/features/auth/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal }))
);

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
    const roomStore = useOpsRoomStore();

    const [mgmtNode, setMgmtNode] = useState<string>(ENV_CONFIG.mgmtIp);
    const [mgmtUser, setMgmtUser] = useState<string>(ENV_CONFIG.mgmtUser);
    const [mgmtPass, setMgmtPass] = useState<string>(ENV_CONFIG.mgmtPass);
    const [nodeHealthResults, setNodeHealthResults] = useState<NodeHealthResult[]>([]);
    const [checkingHealth, setCheckingHealth] = useState(false);
    const [clusterRooms, setClusterRooms] = useState<ClusterRoomOverview[]>([]);
    const [activeModule, setActiveModule] = useState<AdminModuleKey | null>(null);
    const [showChangePw, setShowChangePw] = useState(false);
    const [leftCollapsed, setLeftCollapsed] = useState<boolean>(loadLeftCollapsed);

    const {
        tabs,
        activeTabId,
        setActiveTabId,
        tabSummaries,
        closingTabIds,
        openAliases,
        globalStats,
        getWorkspaceRefCallback,
        logToActiveTab,
        getActiveSummary,
        handleSummaryChange,
        handleAddManualTab,
        handleOpenRoomFromDashboard,
        handleCloseTab,
    } = useRoomTabs();

    const handleToggleLeft = useCallback(() => {
        setLeftCollapsed((prev) => {
            const next = !prev;
            try {
                window.localStorage.setItem(LEFT_RAIL_STORAGE_KEY, next ? '1' : '0');
            } catch {
                // ignore
            }
            return next;
        });
    }, []);

    const handleOpenChangePassword = useCallback(() => setShowChangePw(true), []);
    const handleCloseChangePassword = useCallback(() => setShowChangePw(false), []);
    const handleCloseAdminModule = useCallback(() => setActiveModule(null), []);

    const handleCheckHealth = useCallback(async () => {
        const activeSummary = getActiveSummary();
        const backendNodeIps = roomStore
            .getPlatforms()
            .flatMap((p) => [p.managementNode, ...p.nodes.map((n) => n.ip ?? '')].filter(Boolean));
        const targetHosts = [
            ...backendNodeIps,
            mgmtNode.trim(),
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
    }, [getActiveSummary, logToActiveTab, mgmtNode, roomStore]);

    const handleOpenRoomUnified = useCallback(
        (room: ClusterRoomOverview) => {
            if (!backendOnline) {
                handleOpenRoomFromDashboard(room);
                return;
            }
            void opsApi
                .monitorTicket(room.primaryAlias, 'host')
                .then((ticket) => {
                    handleOpenRoomFromDashboard({
                        ...room,
                        hostPin: ticket.pin ?? room.hostPin,
                    });
                })
                .catch(() => {
                    handleOpenRoomFromDashboard(room);
                });
        },
        [backendOnline, handleOpenRoomFromDashboard]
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

    const handleCloseTabClick = useCallback(
        (tabId: string) => {
            void handleCloseTab(tabId);
        },
        [handleCloseTab]
    );

    const handleCheckHealthClick = useCallback(() => {
        void handleCheckHealth();
    }, [handleCheckHealth]);

    if (booting) {
        return (
            <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-secondary)' }}>
                <Loader2 size={20} className="ops-spin" color="var(--text-accent)" />
                <span>Đang khởi tạo Pexip Operations Console...</span>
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

    return (
        <div className="ops-cockpit-shell">
            <AppHeader
                theme={theme}
                onToggleTheme={toggleTheme}
                tabs={tabs}
                activeTabId={activeTabId}
                summaries={tabSummaries}
                closingTabIds={closingTabIds}
                liveSseCount={globalStats.sseCount}
                leftCollapsed={leftCollapsed}
                onToggleLeft={handleToggleLeft}
                onSelectTab={setActiveTabId}
                onAddTab={handleAddManualTab}
                onCloseTab={handleCloseTabClick}
                onOpenModule={setActiveModule}
                onOpenChangePassword={handleOpenChangePassword}
            />

            <div className="cockpit-body">
                <ClusterSidebar
                    collapsed={leftCollapsed}
                    onToggleCollapse={handleToggleLeft}
                    mgmtNode={mgmtNode}
                    setMgmtNode={setMgmtNode}
                    username={mgmtUser}
                    setUsername={setMgmtUser}
                    password={mgmtPass}
                    setPassword={setMgmtPass}
                    openAliases={openAliases}
                    onOpenRoom={handleOpenRoomUnified}
                    onRoomsLoaded={setClusterRooms}
                    onLogResponse={logToActiveTab}
                />

                <main className="cockpit-main">
                    {tabs.map((tab) => (
                        <RoomWorkspace
                            key={tab.id}
                            ref={getWorkspaceRefCallback(tab.id)}
                            tabId={tab.id}
                            roomLabel={tab.roomLabel}
                            isActive={tab.id === activeTabId}
                            initialNodeAddress={tab.initialNodeAddress}
                            initialConferenceAlias={tab.initialConferenceAlias}
                            initialDisplayName={tab.initialDisplayName}
                            initialPin={tab.initialPin}
                            autoConnect={tab.autoConnect}
                            mgmtNode={mgmtNode}
                            mgmtUser={mgmtUser}
                            mgmtPass={mgmtPass}
                            nodeHealthResults={nodeHealthResults}
                            checkingHealth={checkingHealth}
                            availableRooms={clusterRooms}
                            onCheckHealth={handleCheckHealthClick}
                            onSummaryChange={handleSummaryChange}
                        />
                    ))}
                </main>
            </div>

            <ClusterStatusFooter onJumpToConference={handleJumpToConference} />

            {activeModule && (
                <Suspense fallback={null}>
                    <LazyAdminModalShell
                        moduleKey={activeModule}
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
    );
}

export default App;
