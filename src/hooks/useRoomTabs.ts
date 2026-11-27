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
    const refCallbacksMap = useRef<Map<string, (instance: RoomWorkspaceHandle | null) => void>>(
        new Map()
    );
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

    // Ổn định callback ref theo tabId để React không detach/reattach RoomWorkspace mỗi lần App re-render
    const getWorkspaceRefCallback = useCallback((tabId: string) => {
        let cb = refCallbacksMap.current.get(tabId);
        if (!cb) {
            cb = (instance: RoomWorkspaceHandle | null) => {
                if (instance) {
                    workspaceRefs.current.set(tabId, instance);
                } else {
                    workspaceRefs.current.delete(tabId);
                }
            };
            refCallbacksMap.current.set(tabId, cb);
        }
        return cb;
    }, []);

    const logToActiveTab = useCallback((text: string) => {
        workspaceRefs.current.get(activeTabIdRef.current)?.setExternalLog(text);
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

    // Chỉ cấp Set mới khi tập alias đang mở thực sự thay đổi (giữ memo cho ClusterRoomsPanel)
    const openAliasesKey = useMemo(() => {
        const list: string[] = [];
        for (const tab of tabs) {
            const alias = (tabSummaries[tab.id]?.alias || tab.initialConferenceAlias)
                .trim()
                .toLowerCase();
            if (alias) list.push(alias);
        }
        list.sort();
        return list.join('\n');
    }, [tabSummaries, tabs]);

    const openAliases = useMemo(() => {
        const set = new Set<string>();
        if (openAliasesKey) {
            for (const alias of openAliasesKey.split('\n')) {
                if (alias) set.add(alias);
            }
        }
        return set;
    }, [openAliasesKey]);

    const globalStats = useMemo(() => {
        let sseCount = 0;
        let totalParticipants = 0;
        for (const tab of tabs) {
            const summary = tabSummaries[tab.id];
            if (!summary) continue;
            if (summary.sseConnected) sseCount += 1;
            totalParticipants += summary.participantCount;
        }
        return { sseCount, totalParticipants };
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
        const targetAliasLower = room.primaryAlias.trim().toLowerCase();
        const currentTabs = tabsRef.current;
        const currentSummaries = tabSummariesRef.current;

        const existingTab = currentTabs.find((tab) => {
            const alias = (currentSummaries[tab.id]?.alias || tab.initialConferenceAlias)
                .trim()
                .toLowerCase();
            return alias === targetAliasLower;
        });

        if (existingTab) {
            setActiveTabId(existingTab.id);
            return;
        }

        const activeSummary = currentSummaries[activeTabIdRef.current];
        const newId = `room-${++nextTabSeqRef.current}`;
        const newTab = createInitialTab(newId, {
            initialNodeAddress: activeSummary?.nodeAddress || ENV_CONFIG.nodeIp,
            initialConferenceAlias: room.primaryAlias,
            initialDisplayName: activeSummary?.displayName || ENV_CONFIG.displayName,
            initialPin: room.hostPin || ENV_CONFIG.hostPin,
            roomLabel: room.name,
            autoConnect: false,
        });

        const singleTab = currentTabs.length === 1 ? currentTabs[0] : null;
        const isSingleBlankTab =
            Boolean(singleTab) &&
            !currentSummaries[singleTab!.id]?.connected &&
            !(currentSummaries[singleTab!.id]?.alias || singleTab!.initialConferenceAlias).trim();

        if (isSingleBlankTab && singleTab) {
            workspaceRefs.current.delete(singleTab.id);
            refCallbacksMap.current.delete(singleTab.id);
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
        refCallbacksMap.current.delete(tabId);
        setTabSummaries((prev) => {
            if (!(tabId in prev)) return prev;
            const next = { ...prev };
            delete next[tabId];
            return next;
        });

        const prevTabs = tabsRef.current;
        const idx = prevTabs.findIndex((t) => t.id === tabId);
        const remaining = prevTabs.filter((t) => t.id !== tabId);

        if (remaining.length === 0) {
            const freshId = `room-${++nextTabSeqRef.current}`;
            const freshTab = createInitialTab(freshId, {
                initialConferenceAlias: '',
                autoConnect: false,
            });
            setTabs([freshTab]);
            setActiveTabId(freshId);
            return;
        }

        setTabs(remaining);
        if (activeTabIdRef.current === tabId) {
            const nextFocus = remaining[Math.max(0, idx - 1)] ?? remaining[0];
            setActiveTabId(nextFocus.id);
        }
    }, []);

    return {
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
    };
}
