import { memo, type FC } from 'react';
import { AlertTriangle, Hand, Plus, X } from 'lucide-react';
import type { RoomTabItem, RoomTabSummary } from '@/types/pexip';

const MAX_RECOMMENDED_SSE_TABS = 4;

interface WorkspaceTabBarProps {
    embedded?: boolean;
    tabs: RoomTabItem[];
    activeTabId: string;
    summaries: Record<string, RoomTabSummary>;
    closingTabIds: ReadonlySet<string>;
    liveSseCount: number;
    onSelectRoomTab: (tabId: string) => void;
    onAddRoomTab: () => void;
    onCloseRoomTab: (tabId: string) => void;
}

const WorkspaceTabBarComponent: FC<WorkspaceTabBarProps> = ({
    embedded = false,
    tabs,
    activeTabId,
    summaries,
    closingTabIds,
    liveSseCount,
    onSelectRoomTab,
    onAddRoomTab,
    onCloseRoomTab,
}) => (
    <div
        className={
            embedded
                ? 'flex items-center gap-1 min-w-0 flex-wrap'
                : 'h-[var(--worktabs-h)] pt-0.5 px-2 bg-[var(--surface-sub)] border-b border-[var(--border-default)] flex items-end gap-[3px] overflow-x-auto overflow-y-hidden shrink-0'
        }
        role="tablist"
        aria-label="Các phòng họp đang mở"
    >
        {tabs.map((tab, idx) => {
            const summary = summaries[tab.id];
            const isActive = tab.id === activeTabId;
            const isClosing = closingTabIds.has(tab.id);
            const displayAlias =
                summary?.alias || tab.initialConferenceAlias || `Phòng #${idx + 1}`;
            const displayTitle =
                tab.roomLabel && tab.roomLabel !== displayAlias
                    ? tab.roomLabel
                    : displayAlias;
            const raisedHandsCount = summary?.raisedHandsCount ?? 0;
            const tabDotClass =
                summary?.connected && summary?.sseConnected
                    ? 'ops-dot ops-dot--connected'
                    : summary?.connecting || (summary?.connected && !summary?.sseConnected)
                        ? 'ops-dot ops-dot--connecting'
                        : summary?.hasError
                            ? 'ops-dot ops-dot--error'
                            : 'ops-dot ops-dot--disconnected';

            const borderColorClass = isActive
                ? 'border-[var(--border-default)]'
                : raisedHandsCount > 0
                    ? 'border-[var(--badge-amber-border)]'
                    : 'border-[var(--border-subtle)]';

            return (
                <div
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    className={`ops-tab-item inline-flex items-center gap-1.5 pl-2 pr-1.5 border cursor-pointer shrink-0 select-none ${
                        embedded
                            ? 'h-[var(--ctrl-sm)] max-w-[240px]'
                            : 'h-[25px] border-t-2 -mb-px max-w-[215px]'
                    } ${borderColorClass} ${
                        !embedded && isActive
                            ? 'border-t-[var(--accent-primary)] border-b-[var(--surface-panel)]'
                            : ''
                    } ${
                        isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
                    } ${isClosing ? 'opacity-50' : 'opacity-100'}${
                        isActive ? ' ops-tab-item--active' : ''
                    }`}
                    style={
                        embedded && isActive
                            ? { boxShadow: 'inset 0 2px 0 var(--accent-primary)' }
                            : undefined
                    }
                    onClick={() => onSelectRoomTab(tab.id)}
                    title={`${displayTitle}${displayAlias !== displayTitle ? ` (${displayAlias})` : ''}${raisedHandsCount > 0 ? ` — ${raisedHandsCount} điểm cầu đang giơ tay phát biểu` : ''}`}
                >
                    <span aria-hidden="true" className={tabDotClass} />
                    <span className="text-[11.5px] font-semibold truncate">{displayTitle}</span>
                    {raisedHandsCount > 0 && (
                        <span
                            className="ops-badge ops-badge--amber ops-tabular px-1.5 py-px text-[10px] leading-tight gap-[3px] shrink-0"
                            title={`Có ${raisedHandsCount} điểm cầu đang giơ tay xin phát biểu`}
                        >
                            <Hand size={10} /> {raisedHandsCount}
                        </span>
                    )}
                    <button
                        type="button"
                        disabled={isClosing}
                        title={summary?.connected ? 'Ẩn tab (giữ phòng chạy nền)' : 'Đóng tab'}
                        onClick={(e) => {
                            e.stopPropagation();
                            onCloseRoomTab(tab.id);
                        }}
                        className="border-0 bg-transparent text-[var(--text-dim)] p-0.5 inline-flex items-center justify-center cursor-pointer"
                    >
                        <X size={11} />
                    </button>
                </div>
            );
        })}

        <button
            type="button"
            onClick={onAddRoomTab}
            className="ops-icon-btn w-[var(--ctrl-sm)] h-[var(--ctrl-sm)] ml-0.5"
            title="Mở thêm tab phòng mới"
            aria-label="Mở thêm tab phòng mới"
        >
            <Plus size={13} />
        </button>

        {liveSseCount >= MAX_RECOMMENDED_SSE_TABS && (
            <span
                className="ops-badge ops-badge--amber ml-1"
                title={`Đang mở ${liveSseCount} luồng SSE song song — trình duyệt giới hạn ~6 kết nối HTTP/1.1 cùng lúc`}
            >
                <AlertTriangle size={10} /> {liveSseCount} SSE
            </span>
        )}
    </div>
);

export const WorkspaceTabBar = memo(WorkspaceTabBarComponent);
