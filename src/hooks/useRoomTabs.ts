import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ENV_CONFIG } from '../config/env';
import type {
    ClusterRoomOverview,
    RoomTabItem,
    RoomTabSummary,
    RoomWorkspaceHandle,
} from '../types/pexip';

const ROOM_TABS_STORAGE_PREFIX = 'pexip_ops_room_tabs_v1:';
const MAX_HIDDEN_BACKGROUND_TABS = 3;

interface PersistedRoomTab {
    id: string;
    roomLabel?: string;
    initialConferenceAlias: string;
    initialDefaultLayout?: string;
}

interface PersistedRoomTabsState {
    tabs: PersistedRoomTab[];
    activeTabId: string;
}

function storageKeyForScope(scope: string | null): string | null {
    return scope ? `${ROOM_TABS_STORAGE_PREFIX}${scope}` : null;
}

export function clearRoomTabsForScope(scope: string | null): void {
    const key = storageKeyForScope(scope);
    if (!key) return;
    try {
        window.localStorage.removeItem(key);
    } catch {
        // ignore
    }
}

function loadPersistedRoomTabs(scope: string | null): {
    tabs: RoomTabItem[];
    activeTabId: string;
    maxSeq: number;
} {
    const key = storageKeyForScope(scope);
    if (key) {
        try {
            const raw = window.localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<PersistedRoomTabsState>;
                if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
                    let maxSeq = 1;
                    const restored: RoomTabItem[] = [];
                    for (const item of parsed.tabs) {
                        if (!item || typeof item.id !== 'string') continue;
                        const seqMatch = item.id.match(/^room-(\d+)$/);
                        if (seqMatch) maxSeq = Math.max(maxSeq, Number(seqMatch[1]));
                        const alias = String(item.initialConferenceAlias ?? '').trim();
                        restored.push(
                            createInitialTab(item.id, {
                                roomLabel: item.roomLabel,
                                initialNodeAddress: ENV_CONFIG.nodeIp,
                                initialConferenceAlias: alias,
                                initialDisplayName: ENV_CONFIG.displayName,
                                initialPin: '',
                                initialDefaultLayout: item.initialDefaultLayout,
                                autoConnect: false,
                            })
                        );
                    }
                    if (restored.length > 0) {
                        const activeId =
                            typeof parsed.activeTabId === 'string' &&
                            restored.some((t) => t.id === parsed.activeTabId)
                                ? parsed.activeTabId
                                : restored[0].id;
                        return { tabs: restored, activeTabId: activeId, maxSeq };
                    }
                }
            }
        } catch {
            // ignore storage parse errors
        }
    }

    if (ENV_CONFIG.conferenceAlias.trim()) {
        return { tabs: [createInitialTab('room-1')], activeTabId: 'room-1', maxSeq: 1 };
    }
    return { tabs: [], activeTabId: '', maxSeq: 1 };
}

function createInitialTab(id: string, overrides?: Partial<RoomTabItem>): RoomTabItem {
    return {
        id,
        initialNodeAddress: ENV_CONFIG.nodeIp,
        initialConferenceAlias: ENV_CONFIG.conferenceAlias,
        initialDisplayName: ENV_CONFIG.displayName,
        initialPin: '',
        autoConnect: false,
        ...overrides,
    };
}

export function useRoomTabs(storageScope: string | null) {
    const initialPersisted = useMemo(() => loadPersistedRoomTabs(storageScope), [storageScope]);
    const [tabs, setTabs] = useState<RoomTabItem[]>(() => initialPersisted.tabs);
    const [activeTabId, setActiveTabId] = useState(() => initialPersisted.activeTabId);
    const [tabSummaries, setTabSummaries] = useState<Record<string, RoomTabSummary>>({});
    const [closingTabIds, setClosingTabIds] = useState<Set<string>>(() => new Set());

    const nextTabSeqRef = useRef(initialPersisted.maxSeq);
    const workspaceRefs = useRef<Map<string, RoomWorkspaceHandle>>(new Map());
    const activeTabIdRef = useRef(activeTabId);
    const tabsRef = useRef(tabs);
    const tabSummariesRef = useRef(tabSummaries);
    const closingTabIdsRef = useRef<Set<string>>(new Set());
    const lastSavedJsonRef = useRef<string>('');

    useEffect(() => {
        activeTabIdRef.current = activeTabId;
    }, [activeTabId]);

    useEffect(() => {
        tabsRef.current = tabs;
    }, [tabs]);

    useEffect(() => {
        tabSummariesRef.current = tabSummaries;
    }, [tabSummaries]);

    useEffect(() => {
        const key = storageKeyForScope(storageScope);
        if (!key) return;
        const visibleOnly = tabs.filter((tab) => !tab.hidden);
        const payload: PersistedRoomTabsState = {
            activeTabId: visibleOnly.some((t) => t.id === activeTabId)
                ? activeTabId
                : (visibleOnly[0]?.id ?? ''),
            tabs: visibleOnly.map((tab) => {
                const summary = tabSummaries[tab.id];
                return {
                    id: tab.id,
                    roomLabel: summary?.label || tab.roomLabel,
                    initialConferenceAlias: summary?.alias || tab.initialConferenceAlias,
                    initialDefaultLayout: summary?.layout || tab.initialDefaultLayout,
                };
            }),
        };
        const json = JSON.stringify(payload);
        if (json === lastSavedJsonRef.current) return;
        lastSavedJsonRef.current = json;
        try {
            window.localStorage.setItem(key, json);
        } catch {
            // ignore storage quota errors
        }
    }, [activeTabId, storageScope, tabSummaries, tabs]);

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
        // Tự dọn các tab chạy nền (hidden) ngay khi phiên của nó đã ngắt/kết thúc để không rò rỉ DOM & bộ nhớ
        const matchedTab = tabsRef.current.find((t) => t.id === tabId);
        if (matchedTab?.hidden && !summary.connected && !summary.connecting) {
            workspaceRefs.current.delete(tabId);
            setTabs((prev) => prev.filter((t) => t.id !== tabId));
            setTabSummaries((prev) => {
                if (!(tabId in prev)) return prev;
                const next = { ...prev };
                delete next[tabId];
                return next;
            });
            return;
        }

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
                existing.connecting === summary.connecting &&
                existing.hasError === summary.hasError &&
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

    const visibleTabs = useMemo(() => tabs.filter((t) => !t.hidden), [tabs]);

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
            if (existingTab.hidden) {
                setTabs((prev) =>
                    prev.map((t) => (t.id === existingTab.id ? { ...t, hidden: false } : t))
                );
            }
            setActiveTabId(existingTab.id);
            return;
        }

        const activeSummary = currentSummaries[activeTabIdRef.current];
        const newId = `room-${++nextTabSeqRef.current}`;
        const newTab = createInitialTab(newId, {
            initialNodeAddress: room.mediaNodeIp || activeSummary?.nodeAddress || ENV_CONFIG.nodeIp,
            initialConferenceAlias: room.primaryAlias,
            initialDisplayName: activeSummary?.displayName || ENV_CONFIG.displayName,
            initialPin: room.hostPin || '',
            initialDefaultLayout: room.defaultLayout,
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
        const summary = tabSummariesRef.current[tabId];
        const keepAliveInBackground = Boolean(summary?.connected || summary?.connecting);

        const computeNextFocus = (current: RoomTabItem[]): string | null => {
            if (activeTabIdRef.current !== tabId) return null;
            const visibleBefore = current.filter((t) => !t.hidden);
            const visibleIdx = visibleBefore.findIndex((t) => t.id === tabId);
            const remainingVisible = visibleBefore.filter((t) => t.id !== tabId);
            if (remainingVisible.length === 0) return '';
            const nextFocus =
                remainingVisible[Math.max(0, visibleIdx - 1)] ?? remainingVisible[0];
            return nextFocus.id;
        };

        if (keepAliveInBackground) {
            // Đóng tab trên thanh giao diện nhưng giữ nguyên phiên Pexip chạy nền (chỉ tắt Live Monitor để khỏi phát tiếng)
            void workspaceRefs.current.get(tabId)?.stopMonitorOnly?.().catch(() => undefined);

            const current = tabsRef.current;
            const nextFocusId = computeNextFocus(current);

            // Giới hạn tối đa MAX_HIDDEN_BACKGROUND_TABS tab ẩn chạy nền để không cạn kết nối HTTP/1.1 của trình duyệt
            const alreadyHidden = current.filter((t) => t.hidden && t.id !== tabId);
            const overflowCount = alreadyHidden.length + 1 - MAX_HIDDEN_BACKGROUND_TABS;
            const toEvictIds = new Set(
                overflowCount > 0 ? alreadyHidden.slice(0, overflowCount).map((t) => t.id) : []
            );
            for (const evictId of toEvictIds) {
                void workspaceRefs.current.get(evictId)?.disconnectAndRelease().catch(() => undefined);
                workspaceRefs.current.delete(evictId);
            }
            if (toEvictIds.size > 0) {
                setTabSummaries((prev) => {
                    const next = { ...prev };
                    for (const evictId of toEvictIds) delete next[evictId];
                    return next;
                });
            }

            setTabs((prevTabs) =>
                prevTabs
                    .filter((t) => !toEvictIds.has(t.id))
                    .map((t) => (t.id === tabId ? { ...t, hidden: true } : t))
            );
            if (nextFocusId !== null) {
                setActiveTabId(nextFocusId);
            }
            return;
        }

        closingTabIdsRef.current.add(tabId);
        setClosingTabIds(new Set(closingTabIdsRef.current));

        try {
            await workspaceRefs.current.get(tabId)?.stopMonitorOnly?.();
        } catch {
            // ignore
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

        const nextFocusId = computeNextFocus(tabsRef.current);
        setTabs((prevTabs) => prevTabs.filter((t) => t.id !== tabId));
        if (nextFocusId !== null) {
            setActiveTabId(nextFocusId);
        }
    }, []);

    const disconnectAllTabs = useCallback(async () => {
        const handles = Array.from(workspaceRefs.current.values());
        if (handles.length === 0) return;
        await Promise.allSettled(handles.map((handle) => handle.disconnectAndRelease()));
    }, []);

    return {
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
        disconnectAllTabs,
    };
}
