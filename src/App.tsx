import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ENV_CONFIG } from '@/config/env';
import { useOpsAuth, useOpsRoomStore } from '@/context/OpsBackendContext';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { ClusterSidebar, ClusterStatusFooter } from '@/features/cluster';
import { useResizableSidebars } from '@/hooks/useResizableSidebars';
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
    const [leftCollapsed, setLeftCollapsed] = useState<boolean>(loadLeftCollapsed);
    const { startResizeLeft, resetLeftWidth, startResizeRight, resetRightWidth } =
        useResizableSidebars();

    const {
        tabs,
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

    const activeTab = tabs.find((t) => t.id === activeTabId);
    const activeAlias = (
        tabSummaries[activeTabId]?.alias ||
        activeTab?.initialConferenceAlias ||
        ''
    )
        .trim()
        .toLowerCase();

    return (
        <div className="ops-cockpit-shell">
            <AppHeader
                theme={theme}
                onToggleTheme={toggleTheme}
                leftCollapsed={leftCollapsed}
                onToggleLeft={handleToggleLeft}
                checkingHealth={checkingHealth}
                onCheckHealth={handleCheckHealthClick}
                onOpenModule={setActiveModule}
                onOpenDevStudio={openDevStudioOnActiveTab}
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
                    activeAlias={activeAlias}
                    onOpenRoom={handleOpenRoomUnified}
                    onAddTab={handleAddManualTab}
                    onRoomsLoaded={setClusterRooms}
                    onLogResponse={logToActiveTab}
                />

                {!leftCollapsed && (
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
                    {tabs.map((tab) => (
                        <RoomWorkspace
                            key={tab.id}
                            tabId={tab.id}
                            onRegisterHandle={registerWorkspaceHandle}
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
                            onResizeRightStart={startResizeRight}
                            onResetRightWidth={resetRightWidth}
                            allTabs={tabs}
                            activeTabId={activeTabId}
                            tabSummaries={tabSummaries}
                            closingTabIds={closingTabIds}
                            liveSseCount={globalStats.sseCount}
                            onSelectRoomTab={setActiveTabId}
                            onAddRoomTab={handleAddManualTab}
                            onCloseRoomTab={handleCloseTabClick}
                        />
                    ))}
                </main>
            </div>

            <ClusterStatusFooter onJumpToConference={handleJumpToConference} />

            {activeModule && (
                <Suspense fallback={null}>
                    <LazyAdminModalShell
                        moduleKey={activeModule}
                        onSelectModule={setActiveModule}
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
