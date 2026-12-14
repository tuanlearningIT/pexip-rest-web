import { useMemo, type FC } from 'react';
import { Calendar, CalendarPlus, ExternalLink, Radio, Users } from 'lucide-react';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import {
    DAY_NAMES_SHORT_SUN,
    formatTimeLabel,
    isToday,
    MONTH_NAMES_SHORT,
    toDateKey,
} from '@/utils/dateGrid';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface ScheduleViewProps {
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    onSelectEvent: (ev: PexipMeetingEvent, rect: DOMRect) => void;
    onContextMenuEvent?: (ev: PexipMeetingEvent, x: number, y: number) => void;
    onCreateOnDate?: (date: Date) => void;
    onScheduleNew?: () => void;
    onJumpToDay?: (date: Date) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
}

const STATUS_BADGE: Record<PexipMeetingEvent['status'], { label: string; cls: string }> = {
    live: { label: 'LIVE', cls: 'bg-rose-600 text-white' },
    ready: { label: 'Ready', cls: 'bg-amber-500 text-slate-950' },
    scheduled: { label: 'Scheduled', cls: 'bg-sky-600/15 text-sky-500 border border-sky-500/35' },
    ended: { label: 'Ended', cls: 'bg-zinc-500/15 text-[var(--cal-text-muted)]' },
    cancelled: { label: 'Cancelled', cls: 'bg-rose-500/15 text-rose-400 line-through' },
};

export const ScheduleView: FC<ScheduleViewProps> = ({
    events,
    settings,
    onSelectEvent,
    onContextMenuEvent,
    onCreateOnDate,
    onScheduleNew,
    onJumpToDay,
    onOpenOpsConsole,
}) => {
    const {
        menu: areaMenu,
        menuDomRef: areaMenuRef,
        openMenu: openAreaMenu,
        closeMenu: closeAreaMenu,
    } = useContextMenu<Date | null>();

    const areaMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!areaMenu) return [];
        const date = areaMenu.target;
        if (!date) {
            return [
                {
                    id: 'sched-new-meeting',
                    label: 'Đặt lịch họp mới',
                    icon: <CalendarPlus size={13} />,
                    disabled: !onScheduleNew,
                    onSelect: () => onScheduleNew?.(),
                },
            ];
        }
        const label = date.toLocaleDateString('vi-VN', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        return [
            { kind: 'header', id: 'hdr-sched-day', label },
            ...(onCreateOnDate
                ? [
                      {
                          id: 'sched-create-on-date',
                          label: 'Đặt lịch họp ngày này',
                          icon: <CalendarPlus size={13} />,
                          onSelect: () => onCreateOnDate(date),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            ...(onJumpToDay
                ? [
                      {
                          id: 'sched-jump-day',
                          label: 'Mở chế độ xem Ngày (Day)',
                          icon: <Calendar size={13} />,
                          onSelect: () => onJumpToDay(date),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
        ];
    }, [areaMenu, onCreateOnDate, onJumpToDay, onScheduleNew]);
    const grouped = useMemo(() => {
        const map = new Map<string, { date: Date; items: PexipMeetingEvent[] }>();
        const sorted = [...events].sort((a, b) => {
            const aHol = isHolidayEvent(a) ? 0 : 1;
            const bHol = isHolidayEvent(b) ? 0 : 1;
            if (a.startAt !== b.startAt) return a.startAt - b.startAt;
            return bHol - aHol;
        });
        for (const ev of sorted) {
            const d = new Date(ev.startAt);
            const key = toDateKey(d);
            const bucket = map.get(key);
            if (bucket) bucket.items.push(ev);
            else map.set(key, { date: d, items: [ev] });
        }
        return Array.from(map.entries());
    }, [events]);

    if (grouped.length === 0) {
        return (
            <div
                onContextMenu={(e) => openAreaMenu(e, null)}
                className="flex-1 flex items-center justify-center text-sm text-[var(--cal-text-muted)] bg-[var(--cal-cell)]"
            >
                Không có lịch họp nào khớp bộ lọc trong khoảng thời gian này.
                {areaMenu && (
                    <ContextMenu
                        x={areaMenu.x}
                        y={areaMenu.y}
                        items={areaMenuItems}
                        menuRef={areaMenuRef}
                        onClose={closeAreaMenu}
                        ariaLabel="Menu ngữ cảnh lịch trình"
                    />
                )}
            </div>
        );
    }

    return (
        <div
            onContextMenu={(e) => openAreaMenu(e, null)}
            className="flex-1 min-h-0 overflow-y-auto bg-[var(--cal-cell)]"
        >
            <div className="divide-y divide-[var(--cal-border)]">
                {grouped.map(([dateKey, bucket]) => {
                    const todayFlag = isToday(bucket.date);
                    const monthShort = MONTH_NAMES_SHORT[bucket.date.getMonth()].toUpperCase();
                    const dowShort = DAY_NAMES_SHORT_SUN[bucket.date.getDay()];

                    return (
                        <div
                            key={dateKey}
                            onContextMenu={(e) => openAreaMenu(e, bucket.date)}
                            className="flex items-start px-3 py-1 hover:bg-[var(--cal-hover)]/20"
                        >
                            {/* Left Date Column (Google Calendar Agenda Style) */}
                            <div className="w-32 shrink-0 flex items-center gap-2.5 py-1.5 select-none">
                                <span
                                    className={`w-7 h-7 inline-flex items-center justify-center text-sm font-semibold tabular-nums ${
                                        todayFlag
                                            ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] font-bold cal-round'
                                            : 'text-[var(--cal-text)]'
                                    }`}
                                >
                                    {bucket.date.getDate()}
                                </span>
                                <span
                                    className={`text-[11px] font-semibold tracking-wide ${
                                        todayFlag
                                            ? 'text-[var(--cal-accent-bg)]'
                                            : 'text-[var(--cal-text-muted)]'
                                    }`}
                                >
                                    {monthShort}, {dowShort}
                                </span>
                            </div>

                            {/* Events List for this Date */}
                            <div className="flex-1 min-w-0 flex flex-col">
                                {bucket.items.map((ev) => {
                                    const holiday = isHolidayEvent(ev);
                                    const badge = STATUS_BADGE[ev.status];
                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={(e) =>
                                                onSelectEvent(ev, e.currentTarget.getBoundingClientRect())
                                            }
                                            onContextMenu={(e) => {
                                                if (holiday) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                            }}
                                            className="group flex items-center gap-3 px-2.5 py-1.5 hover:bg-[var(--cal-hover)] cursor-pointer min-w-0"
                                        >
                                            <span
                                                className="w-2.5 h-2.5 shrink-0 cal-round"
                                                style={{ backgroundColor: ev.color }}
                                            />

                                            <div className="w-28 shrink-0 text-xs tabular-nums text-[var(--cal-text-secondary)]">
                                                {ev.allDay
                                                    ? 'All day'
                                                    : `${formatTimeLabel(ev.startAt, settings.use24Hour)} – ${formatTimeLabel(ev.endAt, settings.use24Hour)}`}
                                            </div>

                                            <div className="flex-1 min-w-0 flex items-center gap-2">
                                                <span
                                                    className={`text-xs font-medium text-[var(--cal-text)] truncate ${
                                                        ev.cancelled ? 'line-through opacity-60' : ''
                                                    }`}
                                                >
                                                    {ev.title}
                                                </span>

                                                {!holiday && (
                                                    <>
                                                        <span
                                                            className={`px-1.5 py-[1px] text-[10px] font-bold inline-flex items-center gap-1 shrink-0 ${badge.cls}`}
                                                        >
                                                            {ev.status === 'live' && <Radio size={9} />}
                                                            {badge.label}
                                                            {ev.status === 'live' &&
                                                                ` (${ev.liveParticipantCount})`}
                                                        </span>
                                                        <span className="hidden sm:inline text-[11px] font-mono text-[var(--cal-text-dim)] truncate">
                                                            {ev.vmrAlias}
                                                        </span>
                                                        {ev.endpointIds.length > 0 && (
                                                            <span className="hidden md:inline-flex items-center gap-0.5 text-[11px] text-[var(--cal-text-dim)] shrink-0">
                                                                · <Users size={10} /> {ev.endpointIds.length}
                                                            </span>
                                                        )}
                                                    </>
                                                )}
                                            </div>

                                            {onOpenOpsConsole && !ev.cancelled && !holiday && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onOpenOpsConsole(ev.vmrAlias);
                                                    }}
                                                    className="h-6 px-2 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-surface)] hover:bg-[var(--cal-accent-bg)] hover:text-[var(--cal-accent-fg)] text-[11px] font-semibold text-[var(--cal-text)] cursor-pointer shrink-0 opacity-85 group-hover:opacity-100"
                                                >
                                                    <ExternalLink size={10} /> Ops Console
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
            {areaMenu && (
                <ContextMenu
                    x={areaMenu.x}
                    y={areaMenu.y}
                    items={areaMenuItems}
                    menuRef={areaMenuRef}
                    onClose={closeAreaMenu}
                    ariaLabel="Menu ngữ cảnh lịch trình"
                />
            )}
        </div>
    );
};
