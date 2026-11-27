import { memo, type CSSProperties, type FC } from 'react';
import { AlertTriangle, ChevronDown, Hand, Plus, X } from 'lucide-react';
import type { RoomTabItem, RoomTabSummary } from '@/types/pexip';

const MAX_RECOMMENDED_SSE_TABS = 4;

interface WorkspaceTabBarProps {
    embedded?: boolean;
    tabs: RoomTabItem[];
    activeTabId: string;
    summaries: Record<string, RoomTabSummary>;
    closingTabIds: ReadonlySet<string>;
    liveSseCount: number;
    activeTabConnected?: boolean;
    activeInspectorOpen?: boolean;
    onToggleActiveInspector?: () => void;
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
    activeTabConnected = false,
    activeInspectorOpen = false,
    onToggleActiveInspector,
    onSelectRoomTab,
    onAddRoomTab,
    onCloseRoomTab,
}) => (
    <div
        style={embedded ? styles.embeddedBar : styles.bar}
        role="tablist"
        aria-label="Các phòng họp đang mở"
    >
        {tabs.map((tab, idx) => {
            const summary = summaries[tab.id];
            const isActive = tab.id === activeTabId;
            const isClosing = closingTabIds.has(tab.id);
            const canInspect = isActive && activeTabConnected && Boolean(onToggleActiveInspector);
            const displayAlias =
                summary?.alias || tab.initialConferenceAlias || `Phòng #${idx + 1}`;
            const displayTitle =
                tab.roomLabel && tab.roomLabel !== displayAlias
                    ? tab.roomLabel
                    : displayAlias;
            const raisedHandsCount = summary?.raisedHandsCount ?? 0;
            const dotColor = summary?.sseConnected
                ? 'var(--status-success)'
                : summary?.connected
                    ? 'var(--status-warning)'
                    : 'var(--text-dim)';

            const resolvedBorderColor = isActive
                ? activeInspectorOpen
                    ? 'var(--accent-primary)'
                    : 'var(--border-default)'
                : raisedHandsCount > 0
                    ? 'var(--badge-amber-border)'
                    : 'var(--border-subtle)';

            return (
                <div
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    className={`ops-tab-item${isActive ? ' ops-tab-item--active' : ''}`}
                    onClick={() => {
                        if (isActive && canInspect && onToggleActiveInspector) {
                            onToggleActiveInspector();
                        } else {
                            onSelectRoomTab(tab.id);
                        }
                    }}
                    style={{
                        ...(embedded ? styles.embeddedTabItem : styles.tabItem),
                        borderColor: resolvedBorderColor,
                        boxShadow:
                            embedded && isActive
                                ? 'inset 0 2px 0 var(--accent-primary)'
                                : undefined,
                        ...(!embedded && isActive
                            ? {
                                  borderTopColor: 'var(--accent-primary)',
                                  borderBottomColor: 'var(--surface-panel)',
                              }
                            : undefined),
                        color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                        opacity: isClosing ? 0.5 : 1,
                    }}
                    title={
                        canInspect
                            ? `${displayTitle} — Bấm để xem chi tiết phiên kết nối (Node, UUID, Token, Re-sync, Ngắt phiên)`
                            : `${displayTitle}${displayAlias !== displayTitle ? ` (${displayAlias})` : ''}${raisedHandsCount > 0 ? ` — ${raisedHandsCount} điểm cầu đang giơ tay phát biểu` : ''}`
                    }
                >
                    <span
                        className={summary?.sseConnected ? 'ops-live-dot' : undefined}
                        style={{ ...styles.tabDot, backgroundColor: dotColor }}
                    />
                    <span style={styles.tabTitle}>{displayTitle}</span>
                    {summary?.connected && (
                        <span style={styles.tabMeta} className="ops-tabular">
                            {summary.layout || '—'} · {summary.participantCount}
                        </span>
                    )}
                    {raisedHandsCount > 0 && (
                        <span
                            className="ops-badge ops-badge--amber ops-tabular"
                            style={styles.tabRaisedBadge}
                            title={`Có ${raisedHandsCount} điểm cầu đang giơ tay xin phát biểu`}
                        >
                            <Hand size={10} /> {raisedHandsCount}
                        </span>
                    )}
                    {canInspect && (
                        <ChevronDown
                            size={11}
                            color={activeInspectorOpen ? 'var(--text-accent)' : 'var(--text-dim)'}
                            style={{ flexShrink: 0 }}
                        />
                    )}
                    <button
                        type="button"
                        disabled={isClosing}
                        title="Đóng tab & giải phóng phiên"
                        onClick={(e) => {
                            e.stopPropagation();
                            onCloseRoomTab(tab.id);
                        }}
                        style={styles.tabCloseBtn}
                    >
                        <X size={11} />
                    </button>
                </div>
            );
        })}

        <button
            type="button"
            onClick={onAddRoomTab}
            className="ops-icon-btn"
            title="Mở thêm tab phòng mới"
            style={{ width: 24, height: 24, marginLeft: 2 }}
        >
            <Plus size={13} />
        </button>

        {liveSseCount >= MAX_RECOMMENDED_SSE_TABS && (
            <span
                className="ops-badge ops-badge--amber"
                style={{ marginLeft: 4 }}
                title={`Đang mở ${liveSseCount} luồng SSE song song — trình duyệt giới hạn ~6 kết nối HTTP/1.1 cùng lúc`}
            >
                <AlertTriangle size={10} /> {liveSseCount} SSE
            </span>
        )}
    </div>
);

export const WorkspaceTabBar = memo(WorkspaceTabBarComponent);

const styles: Record<string, CSSProperties> = {
    bar: {
        height: 'var(--worktabs-h)',
        padding: '2px 8px 0',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-default)',
        display: 'flex',
        alignItems: 'flex-end',
        gap: 3,
        overflowX: 'auto',
        overflowY: 'hidden',
        flexShrink: 0,
    },
    embeddedBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        minWidth: 0,
        flexWrap: 'wrap',
    },
    tabItem: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 25,
        padding: '0 6px 0 8px',
        borderRadius: 0,
        borderWidth: 1,
        borderStyle: 'solid',
        borderTopWidth: 2,
        marginBottom: -1,
        cursor: 'pointer',
        maxWidth: 215,
        flexShrink: 0,
        userSelect: 'none',
    },
    embeddedTabItem: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 'var(--ctrl-sm)',
        padding: '0 6px 0 8px',
        borderRadius: 0,
        borderWidth: 1,
        borderStyle: 'solid',
        cursor: 'pointer',
        maxWidth: 240,
        flexShrink: 0,
        userSelect: 'none',
    },
    tabDot: { width: 7, height: 7, borderRadius: '50%', flexShrink: 0 },
    tabTitle: {
        fontSize: 11.5,
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    tabMeta: {
        fontSize: 10,
        fontWeight: 600,
        color: 'var(--text-secondary)',
        backgroundColor: 'var(--surface-elevated)',
        padding: '1px 5px',
        borderRadius: 0,
        flexShrink: 0,
    },
    tabRaisedBadge: {
        padding: '1px 5px',
        fontSize: 10,
        lineHeight: 1.2,
        gap: 3,
        flexShrink: 0,
    },
    tabCloseBtn: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-dim)',
        padding: 2,
        borderRadius: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
    },
};
