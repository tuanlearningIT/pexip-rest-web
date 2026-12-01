import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ENV_CONFIG } from '../config/env';
import type {
    ClusterRoomOverview,
    RoomTabItem,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '../types/pexip';

function createInitialTab(id: string, overrides?: Partial<RoomTabItem>): RoomTabItem {
    return {
        id,
        initialNodeAddress: ENV_CONFIG.nodeIp,
        initialConferenceAlias: ENV_CONFIG.conferenceAlias,
        initialDisplayName: ENV_CONFIG.displayName,
        initialPin: ENV_CONFIG.hostPin,
        autoConnect: false,
        ...overrides,
    };
}

export function useRoomTabs() {
    const [tabs, setTabs] = useState<RoomTabItem[]>(() => [createInitialTab('room-1')]);
    const [activeTabId, setActiveTabId] = useState('room-1');
    const [tabSummaries, setTabSummaries] = useState<Record<string, RoomTabSummary>>({});
    const [closingTabIds, setClosingTabIds] = useState<Set<string>>(() => new Set());

    const nextTabSeqRef = useRef(1);
    const workspaceRefs = useRef<Map<string, RoomWorkspaceHandle>>(new Map());
    const activeTabIdRef = useRef(activeTabId);
    const tabsRef = useRef(tabs);
    const tabSummariesRef = useRef(tabSummaries);
    const closingTabIdsRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        activeTabIdRef.current = activeTabId;
    }, [activeTabId]);

    useEffect(() => {
        tabsRef.current = tabs;
    }, [tabs]);

    useEffect(() => {
        tabSummariesRef.current = tabSummaries;
    }, [tabSummaries]);

    const registerWorkspaceHandle = useCallback(
        (tabId: string, instance: RoomWorkspaceHandle | null) => {
            if (instance) {
                workspaceRefs.current.set(tabId, instance);
            } else {
                workspaceRefs.current.delete(tabId);
            }
        },
        []
    );

    const logToActiveTab = useCallback((text: string) => {
        workspaceRefs.current.get(activeTabIdRef.current)?.setExternalLog(text);
    }, []);

    const openDevStudioOnActiveTab = useCallback(() => {
        workspaceRefs.current.get(activeTabIdRef.current)?.openDevStudio();
    }, []);

    const getActiveSummary = useCallback(
        (): RoomTabSummary | undefined => tabSummariesRef.current[activeTabIdRef.current],
        []
    );

    const handleSummaryChange = useCallback((tabId: string, summary: RoomTabSummary) => {
        setTabSummaries((prev) => {
            const existing = prev[tabId];
            if (
                existing &&
                existing.alias === summary.alias &&
                existing.label === summary.label &&
                existing.nodeAddress === summary.nodeAddress &&
                existing.displayName === summary.displayName &&
                existing.connected === summary.connected &&
                existing.sseConnected === summary.sseConnected &&
                existing.role === summary.role &&
                existing.layout === summary.layout &&
                existing.participantCount === summary.participantCount &&
                existing.raisedHandsCount === summary.raisedHandsCount
            ) {
                return prev;
            }
            return { ...prev, [tabId]: summary };
        });
    }, []);

    const globalStats = useMemo(() => {
        let sseCount = 0;
        for (const tab of tabs) {
            const summary = tabSummaries[tab.id];
            if (summary?.sseConnected) sseCount += 1;
        }
        return { sseCount };
    }, [tabSummaries, tabs]);

    const handleAddManualTab = useCallback(() => {
        const activeSummary = tabSummariesRef.current[activeTabIdRef.current];
        const newId = `room-${++nextTabSeqRef.current}`;
        const newTab = createInitialTab(newId, {
            initialNodeAddress: activeSummary?.nodeAddress || ENV_CONFIG.nodeIp,
            initialDisplayName: activeSummary?.displayName || ENV_CONFIG.displayName,
            initialConferenceAlias: '',
            autoConnect: false,
        });
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newId);
    }, []);

    const handleOpenRoomFromDashboard = useCallback((room: ClusterRoomOverview) => {
        const targetAliases = new Set(
            [room.primaryAlias, ...room.aliases].map((a) => a.trim().toLowerCase()).filter(Boolean)
        );
        const currentTabs = tabsRef.current;
        const currentSummaries = tabSummariesRef.current;

        const existingTab = currentTabs.find((tab) => {
            const alias = (currentSummaries[tab.id]?.alias || tab.initialConferenceAlias)
                .trim()
                .toLowerCase();
            return Boolean(alias) && targetAliases.has(alias);
        });

        if (existingTab) {
            setActiveTabId(existingTab.id);
            return;
        }

        const activeSummary = currentSummaries[activeTabIdRef.current];
        const newId = `room-${++nextTabSeqRef.current}`;
        const newTab = createInitialTab(newId, {
            initialNodeAddress: room.mediaNodeIp || activeSummary?.nodeAddress || ENV_CONFIG.nodeIp,
            initialConferenceAlias: room.primaryAlias,
            initialDisplayName: activeSummary?.displayName || ENV_CONFIG.displayName,
            initialPin: room.hostPin || ENV_CONFIG.hostPin,
            roomLabel: room.name,
            autoConnect: false,
        });

        const singleTab = currentTabs.length === 1 ? currentTabs[0] : null;
        const isSingleBlankTab =
            singleTab !== null &&
            !currentSummaries[singleTab.id]?.connected &&
            !(currentSummaries[singleTab.id]?.alias || singleTab.initialConferenceAlias).trim();

        if (isSingleBlankTab && singleTab) {
            workspaceRefs.current.delete(singleTab.id);
            setTabSummaries((prev) => {
                const next = { ...prev };
                delete next[singleTab.id];
                return next;
            });
            setTabs([newTab]);
            setActiveTabId(newId);
            return;
        }

        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newId);
    }, []);

    const handleCloseTab = useCallback(async (tabId: string) => {
        if (closingTabIdsRef.current.has(tabId)) return;
        closingTabIdsRef.current.add(tabId);
        setClosingTabIds(new Set(closingTabIdsRef.current));

        try {
            await workspaceRefs.current.get(tabId)?.disconnectAndRelease();
        } catch {
            // Bỏ qua lỗi mạng khi release_token để vẫn đóng được tab
        } finally {
            closingTabIdsRef.current.delete(tabId);
            setClosingTabIds(new Set(closingTabIdsRef.current));
        }

        workspaceRefs.current.delete(tabId);
        setTabSummaries((prev) => {
            if (!(tabId in prev)) return prev;
            const next = { ...prev };
            delete next[tabId];
            return next;
        });

        let nextFocusId: string | null = null;
        setTabs((prevTabs) => {
            const idx = prevTabs.findIndex((t) => t.id === tabId);
            const remaining = prevTabs.filter((t) => t.id !== tabId);

            if (remaining.length === 0) {
                const freshId = `room-${++nextTabSeqRef.current}`;
                const freshTab = createInitialTab(freshId, {
                    initialConferenceAlias: '',
                    autoConnect: false,
                });
                nextFocusId = freshId;
                return [freshTab];
            }

            if (activeTabIdRef.current === tabId) {
                const nextFocus = remaining[Math.max(0, idx - 1)] ?? remaining[0];
                nextFocusId = nextFocus.id;
            }
            return remaining;
        });

        if (nextFocusId) {
            setActiveTabId(nextFocusId);
        }
    }, []);

    return {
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
    };
}
