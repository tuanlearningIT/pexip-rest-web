import { memo, useCallback, useEffect, useRef, useState, type FC, type WheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, Hand, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { useOpsStore } from '@/stores';
import { Z_INDEX } from '@/styles/zIndex';
import type { RoomTabItem, RoomTabSummary } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';

const MAX_RECOMMENDED_SSE_TABS = 4;

interface WorkspaceTabBarProps {
    embedded?: boolean;
    tabs: RoomTabItem[];
    activeTabId: string;
    summaries: Record<string, RoomTabSummary>;
    closingTabIds: ReadonlySet<string>;
    liveSseCount: number;
    onSelectRoomTab: (tabId: string) => void;
    onCloseRoomTab: (tabId: string) => void;
}

interface WorkspaceTabChipProps {
    tab: RoomTabItem;
    index: number;
    tabs: RoomTabItem[];
    isActive: boolean;
    isClosing: boolean;
    summary?: RoomTabSummary;
    onSelectRoomTab: (tabId: string) => void;
    onCloseRoomTab: (tabId: string) => void;
}

function getTabDotClass(summary?: RoomTabSummary): string {
    if (summary?.connected && summary?.sseConnected) return 'ops-dot ops-dot--sm ops-dot--connected';
    if (summary?.connecting || (summary?.connected && !summary?.sseConnected)) {
        return 'ops-dot ops-dot--sm ops-dot--connecting';
    }
    if (summary?.hasError) return 'ops-dot ops-dot--sm ops-dot--error';
    return 'ops-dot ops-dot--sm ops-dot--disconnected';
}

function getTabLabel(tab: RoomTabItem, index: number, t: TFunction, summary?: RoomTabSummary) {
    const realAlias = safeTrim(summary?.alias) || safeTrim(tab.initialConferenceAlias);
    const displayTitle =
        safeTrim(tab.roomLabel) ||
        realAlias ||
        safeTrim(t('room.tabs.roomFallback', { index: index + 1 }));
    return { realAlias, displayTitle };
}

/**
 * Mỗi tab subscribe atomic vào đúng `openRooms[tab.id]` trong Zustand để nhận badge
 * giơ tay / đang ghi hình của phòng chạy nền mà không kéo theo re-render các tab khác.
 */
const WorkspaceTabChip = memo<WorkspaceTabChipProps>(function WorkspaceTabChip({
    tab,
    index,
    tabs,
    isActive,
    isClosing,
    summary,
    onSelectRoomTab,
    onCloseRoomTab,
}) {
    const { t } = useTranslation();
    const storeRaisedHands = useOpsStore((s) => s.openRooms[tab.id]?.raisedHandsCount ?? 0);
    const storeIsRecording = useOpsStore((s) => s.openRooms[tab.id]?.isRecording ?? false);
    const { realAlias, displayTitle } = getTabLabel(tab, index, t, summary);
    const raisedHandsCount = Math.max(summary?.raisedHandsCount ?? 0, storeRaisedHands);
    const tabDotClass = getTabDotClass(summary);

    const stateClass = isActive
        ? 'bg-[color-mix(in_srgb,var(--accent-primary)_13%,var(--surface-panel))] text-[var(--text-accent)] z-[1]'
        : raisedHandsCount > 0
            ? 'bg-[var(--badge-amber-bg)] text-[var(--badge-amber-text)]'
            : 'bg-transparent text-[var(--text-muted)] hover:bg-[var(--surface-tab-hover)] hover:text-[var(--text-primary)]';

    return (
        <div
            data-room-tab-id={tab.id}
            className={`group relative inline-flex items-center gap-1 h-full pl-2.5 pr-1.5 max-w-[148px] min-w-[74px] shrink-0 select-none transition-colors ${stateClass} ${
                !isActive
                    ? 'before:content-[""] before:absolute before:right-0 before:top-1/2 before:-translate-y-1/2 before:h-3.5 before:w-px before:bg-[var(--border-subtle)]'
                    : ''
            } ${isClosing ? 'opacity-50' : 'opacity-100'}`}
        >
            <button
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectRoomTab(tab.id)}
                onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                    const idx = tabs.findIndex((tb) => tb.id === tab.id);
                    if (idx < 0 || tabs.length <= 1) return;
                    e.preventDefault();
                    const nextIdx =
                        e.key === 'ArrowRight'
                            ? (idx + 1) % tabs.length
                            : (idx - 1 + tabs.length) % tabs.length;
                    onSelectRoomTab(tabs[nextIdx].id);
                }}
                className="inline-flex items-center gap-1.5 min-w-0 flex-1 border-0 bg-transparent p-0 text-inherit cursor-pointer text-left"
                title={`${displayTitle}${realAlias && realAlias !== displayTitle ? ` (${realAlias})` : ''}${storeIsRecording ? t('room.tabs.recordingSuffix') : ''}${raisedHandsCount > 0 ? t('room.tabs.raisedHandsSuffix', { count: raisedHandsCount }) : ''}`}
            >
                <span aria-hidden="true" className={tabDotClass} />
                <span className={`text-[11px] truncate ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {displayTitle}
                </span>
                {storeIsRecording && (
                    <span
                        className="ops-badge ops-badge--red px-1 py-0 text-[9px] leading-tight shrink-0"
                        title={t('room.tabs.recordingBadgeTitle')}
                    >
                        REC
                    </span>
                )}
                {raisedHandsCount > 0 && (
                    <span
                        className="ops-badge ops-badge--amber ops-tabular px-1 py-0 text-[9.5px] leading-tight gap-0.5 shrink-0"
                        title={t('room.tabs.raisedHandsBadgeTitle', { count: raisedHandsCount })}
                    >
                        <Hand size={9} aria-hidden="true" /> {raisedHandsCount}
                    </span>
                )}
            </button>
            <button
                type="button"
                disabled={isClosing}
                title={summary?.connected ? t('room.tabs.hideTabTitle') : t('room.tabs.closeTabTitle')}
                aria-label={
                    summary?.connected
                        ? t('room.tabs.hideTabAria', { name: displayTitle })
                        : t('room.tabs.closeTabAria', { name: displayTitle })
                }
                onClick={(e) => {
                    e.stopPropagation();
                    onCloseRoomTab(tab.id);
                }}
                className={`border-0 bg-transparent w-4 h-4 p-0 inline-flex items-center justify-center cursor-pointer shrink-0 transition-opacity hover:bg-[var(--badge-red-bg)] hover:text-[var(--badge-red-text)] ${
                    isActive
                        ? 'text-[var(--text-accent)] opacity-70 hover:opacity-100'
                        : 'text-[var(--text-dim)] opacity-0 group-hover:opacity-85 hover:opacity-100'
                }`}
            >
                <X size={10} aria-hidden="true" />
            </button>
        </div>
    );
});

const WorkspaceTabBarComponent: FC<WorkspaceTabBarProps> = ({
    embedded = false,
    tabs,
    activeTabId,
    summaries,
    closingTabIds,
    liveSseCount,
    onSelectRoomTab,
    onCloseRoomTab,
}) => {
    const { t } = useTranslation();
    const stripRef = useRef<HTMLDivElement | null>(null);
    const listBtnRef = useRef<HTMLButtonElement | null>(null);
    const listMenuRef = useRef<HTMLDivElement | null>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);
    const [listOpen, setListOpen] = useState(false);
    const [menuPos, setMenuPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
    const [filterText, setFilterText] = useState('');

    const updateScrollState = useCallback(() => {
        const el = stripRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 2);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    }, []);

    useEffect(() => {
        updateScrollState();
        const el = stripRef.current;
        if (!el) return;
        const ro = new ResizeObserver(updateScrollState);
        ro.observe(el);
        return () => ro.disconnect();
    }, [tabs.length, updateScrollState]);

    useEffect(() => {
        const el = stripRef.current;
        if (!el || !activeTabId) return;
        const activeEl = el.querySelector<HTMLElement>(`[data-room-tab-id="${CSS.escape(activeTabId)}"]`);
        activeEl?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }, [activeTabId]);

    useEffect(() => {
        if (!listOpen) return;
        const onMouseDown = (e: MouseEvent) => {
            const target = e.target as Node | null;
            if (
                listMenuRef.current?.contains(target) ||
                listBtnRef.current?.contains(target)
            ) {
                return;
            }
            setListOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setListOpen(false);
        };
        document.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [listOpen]);

    const handleScrollBy = (delta: number) => {
        stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
    };

    const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
        const el = stripRef.current;
        if (!el || el.scrollWidth <= el.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            el.scrollLeft += e.deltaY;
            updateScrollState();
        }
    };

    const toggleListMenu = () => {
        if (listOpen) {
            setListOpen(false);
            return;
        }
        const rect = listBtnRef.current?.getBoundingClientRect();
        if (rect) {
            const zoom = getCurrentUiZoom();
            const vw = window.innerWidth / zoom;
            const rawLeft = rect.right / zoom - 250;
            setMenuPos({
                left: Math.round(Math.max(8, Math.min(rawLeft, vw - 258))),
                top: Math.round(rect.bottom / zoom + 4),
            });
        }
        setFilterText('');
        setListOpen(true);
    };

    const trimmedFilter = safeTrim(filterText);
    const filteredTabs = trimmedFilter
        ? tabs.filter((tabItem, idx) => {
              const { displayTitle, realAlias } = getTabLabel(tabItem, idx, t, summaries[tabItem.id]);
              const q = trimmedFilter.toLowerCase();
              return displayTitle.toLowerCase().includes(q) || realAlias.toLowerCase().includes(q);
          })
        : tabs;

    const hasOverflow = canScrollLeft || canScrollRight;

    return (
        <div
            className={
                embedded
                    ? 'flex items-stretch min-w-0 flex-1 h-full overflow-hidden'
                    : 'h-[var(--worktabs-h)] px-2 bg-[var(--surface-sub)] border-b border-[var(--border-default)] flex items-stretch overflow-hidden shrink-0'
            }
        >
            <div
                ref={stripRef}
                role="tablist"
                aria-label={t('room.tabs.tablistAria')}
                onScroll={updateScrollState}
                onWheel={handleWheel}
                className="flex items-stretch flex-nowrap min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
                {tabs.map((tab, idx) => (
                    <WorkspaceTabChip
                        key={tab.id}
                        tab={tab}
                        index={idx}
                        tabs={tabs}
                        isActive={tab.id === activeTabId}
                        isClosing={closingTabIds.has(tab.id)}
                        summary={summaries[tab.id]}
                        onSelectRoomTab={onSelectRoomTab}
                        onCloseRoomTab={onCloseRoomTab}
                    />
                ))}
            </div>

            {(hasOverflow || liveSseCount >= MAX_RECOMMENDED_SSE_TABS) && (
                <div className="inline-flex items-center gap-0.5 pl-1 pr-0.5 ml-0.5 border-l border-[var(--border-default)] bg-[var(--surface-panel)] shadow-[-6px_0_8px_-5px_rgba(0,0,0,0.14)] shrink-0 z-[2]">
                    {hasOverflow && (
                        <>
                            <button
                                type="button"
                                disabled={!canScrollLeft}
                                onClick={() => handleScrollBy(-180)}
                                className="w-5 h-6 p-0 border-0 bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-tab-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:cursor-default inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                                title={t('room.tabs.scrollLeft')}
                                aria-label={t('room.tabs.scrollLeft')}
                            >
                                <ChevronLeft size={12} />
                            </button>
                            <button
                                type="button"
                                disabled={!canScrollRight}
                                onClick={() => handleScrollBy(180)}
                                className="w-5 h-6 p-0 border-0 bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-tab-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:cursor-default inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                                title={t('room.tabs.scrollRight')}
                                aria-label={t('room.tabs.scrollRight')}
                            >
                                <ChevronRight size={12} />
                            </button>
                        </>
                    )}

                    {hasOverflow && tabs.length > 1 && (
                        <button
                            ref={listBtnRef}
                            type="button"
                            onClick={toggleListMenu}
                            className={`h-6 px-1.5 border-0 text-[10.5px] font-semibold inline-flex items-center gap-0.5 cursor-pointer shrink-0 transition-colors ${
                                listOpen
                                    ? 'bg-[color-mix(in_srgb,var(--accent-primary)_14%,var(--surface-panel))] text-[var(--text-accent)]'
                                    : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-tab-hover)] hover:text-[var(--text-primary)]'
                            }`}
                            title={t('room.tabs.allTabsTitle', { count: tabs.length })}
                            aria-label={t('room.tabs.allTabsTitle', { count: tabs.length })}
                            aria-expanded={listOpen}
                        >
                            <span className="ops-tabular">{tabs.length}</span>
                            <ChevronDown size={11} />
                        </button>
                    )}

                    {liveSseCount >= MAX_RECOMMENDED_SSE_TABS && (
                        <span
                            className="ops-badge ops-badge--amber ml-0.5"
                            title={t('room.tabs.sseWarnTitle', { count: liveSseCount })}
                        >
                            <AlertTriangle size={10} /> {liveSseCount} SSE
                        </span>
                    )}
                </div>
            )}

            {listOpen &&
                createPortal(
                    <div
                        ref={listMenuRef}
                        className="ops-popover fixed w-[250px] flex flex-col overflow-hidden"
                        style={{
                            left: menuPos.left,
                            top: menuPos.top,
                            maxHeight: 'min(360px, 70vh)',
                            zIndex: Z_INDEX.popover + 4,
                        }}
                    >
                        <div className="p-1.5 border-b border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                            <input
                                type="text"
                                value={filterText}
                                onChange={(e) => setFilterText(e.target.value)}
                                placeholder={t('room.tabs.searchTabsPlaceholder', { count: tabs.length })}
                                autoFocus
                                className="ops-input ops-input--sm w-full h-6 text-[11px]"
                            />
                        </div>
                        <div className="flex-1 min-h-0 overflow-y-auto py-1">
                            {filteredTabs.length === 0 ? (
                                <div className="px-3 py-3 text-center text-[11px] text-[var(--text-muted)]">
                                    {t('room.tabs.noMatchingRoom')}
                                </div>
                            ) : (
                                filteredTabs.map((tabItem, idx) => {
                                    const { displayTitle, realAlias } = getTabLabel(
                                        tabItem,
                                        idx,
                                        t,
                                        summaries[tabItem.id]
                                    );
                                    const isAct = tabItem.id === activeTabId;
                                    return (
                                        <div
                                            key={tabItem.id}
                                            className={`flex items-center gap-1.5 px-2 py-1 text-[11.5px] ${
                                                isAct
                                                    ? 'bg-[color-mix(in_srgb,var(--accent-primary)_12%,var(--surface-panel))] text-[var(--text-accent)] font-bold'
                                                    : 'text-[var(--text-primary)] hover:bg-[var(--surface-tab-hover)]'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    onSelectRoomTab(tabItem.id);
                                                    setListOpen(false);
                                                }}
                                                className="flex-1 min-w-0 inline-flex items-center gap-1.5 border-0 bg-transparent p-0 text-left text-inherit cursor-pointer"
                                            >
                                                <span className={getTabDotClass(summaries[tabItem.id])} />
                                                <span className="truncate">{displayTitle}</span>
                                                {realAlias && realAlias !== displayTitle && (
                                                    <span className="ops-mono text-[10px] text-[var(--text-muted)] truncate">
                                                        {realAlias}
                                                    </span>
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                disabled={closingTabIds.has(tabItem.id)}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onCloseRoomTab(tabItem.id);
                                                }}
                                                className="w-4 h-4 p-0 border-0 bg-transparent text-[var(--text-dim)] hover:bg-[var(--badge-red-bg)] hover:text-[var(--badge-red-text)] inline-flex items-center justify-center cursor-pointer shrink-0"
                                                title={t('room.tabs.closeTabTitle')}
                                                aria-label={t('room.tabs.closeTabAria', { name: displayTitle })}
                                            >
                                                <X size={10} />
                                            </button>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
};

export const WorkspaceTabBar = memo(WorkspaceTabBarComponent);
