import { useMemo, useState, type FC } from 'react';
import { Calendar, CalendarPlus, Eye, X } from 'lucide-react';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import {
    DAY_NAMES_MINI_MON,
    DAY_NAMES_MINI_SUN,
    endOfDay,
    formatTimeLabel,
    getMonthMatrix,
    MONTH_NAMES_FULL,
    startOfDay,
    toDateKey,
} from '@/utils/dateGrid';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface YearViewProps {
    year: number;
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    onJumpToDay: (date: Date) => void;
    onCreateOnDate?: (date: Date) => void;
    onSelectEvent: (ev: PexipMeetingEvent, rect: DOMRect) => void;
    onContextMenuEvent?: (ev: PexipMeetingEvent, x: number, y: number) => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i);

export const YearView: FC<YearViewProps> = ({
    year,
    events,
    settings,
    onJumpToDay,
    onCreateOnDate,
    onSelectEvent,
    onContextMenuEvent,
}) => {
    const [previewDate, setPreviewDate] = useState<Date | null>(null);
    const {
        menu: dayMenu,
        menuDomRef: dayMenuRef,
        openMenu: openDayMenu,
        closeMenu: closeDayMenu,
    } = useContextMenu<Date>();

    const dayMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!dayMenu) return [];
        const d = dayMenu.target;
        const label = d.toLocaleDateString('vi-VN', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        return [
            { kind: 'header', id: 'hdr-year-day', label },
            ...(onCreateOnDate
                ? [
                      {
                          id: 'year-create-day',
                          label: 'Đặt lịch họp ngày này',
                          icon: <CalendarPlus size={13} />,
                          onSelect: () => onCreateOnDate(d),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            {
                id: 'year-preview-day',
                label: 'Xem nhanh danh sách họp',
                icon: <Eye size={13} />,
                onSelect: () => setPreviewDate(d),
            },
            {
                id: 'year-jump-day',
                label: 'Mở chế độ xem Ngày (Day)',
                icon: <Calendar size={13} />,
                onSelect: () => onJumpToDay(d),
            },
        ];
    }, [dayMenu, onCreateOnDate, onJumpToDay]);

    const eventCountByDate = useMemo(() => {
        const map = new Map<string, number>();
        for (const ev of events) {
            const dk = toDateKey(new Date(ev.startAt));
            map.set(dk, (map.get(dk) ?? 0) + 1);
        }
        return map;
    }, [events]);

    const previewEvents = useMemo(() => {
        if (!previewDate) return [];
        const s = startOfDay(previewDate).getTime();
        const e = endOfDay(previewDate).getTime();
        return events.filter((ev) => ev.startAt <= e && ev.endAt >= s);
    }, [events, previewDate]);

    const miniHeaders = settings.weekStartsOn === 1 ? DAY_NAMES_MINI_MON : DAY_NAMES_MINI_SUN;

    return (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 bg-[var(--cal-cell)] select-none">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 max-w-[1400px] mx-auto">
                {MONTHS.map((monthIdx) => {
                    const cells = getMonthMatrix(year, monthIdx, settings.weekStartsOn);
                    return (
                        <div
                            key={monthIdx}
                            className="p-2.5 bg-[var(--cal-surface)] border border-[var(--cal-border)] flex flex-col gap-1.5"
                        >
                            <div className="text-xs font-bold text-[var(--cal-text)] px-1">
                                {MONTH_NAMES_FULL[monthIdx]}
                            </div>
                            <div className="grid grid-cols-7 text-center">
                                {miniHeaders.map((h, i) => (
                                    <span
                                        key={i}
                                        className="text-[9.5px] font-semibold text-[var(--cal-text-dim)] py-0.5"
                                    >
                                        {h}
                                    </span>
                                ))}
                            </div>
                            <div className="grid grid-cols-7 gap-y-0.5 text-center">
                                {cells.map((cell) => {
                                    const count = cell.isCurrentMonth
                                        ? eventCountByDate.get(cell.dateKey) ?? 0
                                        : 0;
                                    return (
                                        <button
                                            key={cell.dateKey}
                                            type="button"
                                            onClick={() => setPreviewDate(cell.date)}
                                            onDoubleClick={() => onJumpToDay(cell.date)}
                                            onContextMenu={(e) => openDayMenu(e, cell.date)}
                                            className={`h-6 w-full flex flex-col items-center justify-center border-0 cursor-pointer text-[11px] tabular-nums relative ${
                                                cell.isToday
                                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] font-bold cal-round'
                                                    : cell.isCurrentMonth
                                                        ? 'bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)]'
                                                        : 'bg-transparent text-[var(--cal-text-dim)] opacity-35'
                                            }`}
                                            title={count > 0 ? `${count} cuộc họp` : undefined}
                                        >
                                            <span>{cell.dayNumber}</span>
                                            {count > 0 && !cell.isToday && (
                                                <span className="w-1 h-1 bg-[var(--cal-accent-bg)] cal-round absolute bottom-0.5" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>

            {previewDate && (
                <div
                    className="fixed inset-0 z-50 bg-[var(--surface-overlay)] flex items-center justify-center p-4"
                >
                    <div
                        className="w-full max-w-sm bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl p-3.5 flex flex-col gap-2.5"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--cal-border)]">
                            <strong className="text-xs text-[var(--cal-text)]">
                                {previewDate.toLocaleDateString('vi-VN', {
                                    weekday: 'long',
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric',
                                })}
                            </strong>
                            <button
                                type="button"
                                onClick={() => setPreviewDate(null)}
                                className="w-6 h-6 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] cursor-pointer"
                            >
                                <X size={13} />
                            </button>
                        </div>

                        {previewEvents.length === 0 ? (
                            <div className="py-5 text-center text-xs text-[var(--cal-text-muted)]">
                                Không có cuộc họp nào trong ngày này.
                            </div>
                        ) : (
                            <div className="max-h-60 overflow-y-auto flex flex-col gap-1">
                                {previewEvents.map((ev) => {
                                    const holiday = isHolidayEvent(ev);
                                    return (
                                        <button
                                            key={ev.id}
                                            type="button"
                                            onClick={(e) => {
                                                const rect = e.currentTarget.getBoundingClientRect();
                                                setPreviewDate(null);
                                                onSelectEvent(ev, rect);
                                            }}
                                            onContextMenu={(e) => {
                                                if (holiday) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setPreviewDate(null);
                                                onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                            }}
                                            className="w-full px-2 py-1.5 text-left text-xs text-white border-0 cursor-pointer flex items-center justify-between gap-2"
                                            style={{ backgroundColor: ev.color }}
                                        >
                                            <span className="truncate font-semibold">{ev.title}</span>
                                            <span className="text-[10px] opacity-90 tabular-nums shrink-0">
                                                {ev.allDay
                                                    ? 'All-day'
                                                    : formatTimeLabel(ev.startAt, settings.use24Hour)}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <div className="flex justify-end pt-1 border-t border-[var(--cal-border)]">
                            <button
                                type="button"
                                onClick={() => {
                                    const d = previewDate;
                                    setPreviewDate(null);
                                    onJumpToDay(d);
                                }}
                                className="h-8 px-3 inline-flex items-center gap-1.5 bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-0 text-xs font-semibold cursor-pointer"
                            >
                                <Calendar size={12} /> Mở chế độ xem Day
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {dayMenu && (
                <ContextMenu
                    x={dayMenu.x}
                    y={dayMenu.y}
                    items={dayMenuItems}
                    menuRef={dayMenuRef}
                    onClose={closeDayMenu}
                    ariaLabel="Menu ngữ cảnh ngày lịch năm"
                />
            )}
        </div>
    );
};
