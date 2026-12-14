import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { Calendar, CalendarPlus, Radio, X } from 'lucide-react';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import {
    DAY_NAMES_SHORT_MON,
    DAY_NAMES_SHORT_SUN,
    endOfDay,
    formatTimeLabel,
    getMonthMatrix,
    MS_PER_MINUTE,
    startOfDay,
} from '@/utils/dateGrid';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

interface MonthViewProps {
    anchorDate: Date;
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    onCreateOnDate: (date: Date, anchorRect?: DOMRect) => void;
    onCreateRange: (startDate: Date, endDate: Date, anchorRect?: DOMRect) => void;
    onJumpToDay?: (date: Date) => void;
    onSelectEvent: (ev: PexipMeetingEvent, rect: DOMRect) => void;
    onContextMenuEvent?: (ev: PexipMeetingEvent, x: number, y: number) => void;
    onMoveEvent: (ev: PexipMeetingEvent, nextStartAt: number, nextEndAt: number) => boolean;
    draftRange?: { startAt: number; endAt: number } | null;
}

type MonthDragState =
    | { kind: 'range'; startIdx: number; currentIdx: number; rect?: DOMRect }
    | {
          kind: 'move';
          event: PexipMeetingEvent;
          originIdx: number;
          currentIdx: number;
          rect: DOMRect;
      };

const MAX_VISIBLE_PILLS = 3;
const MS_PER_DAY = 24 * 60 * MS_PER_MINUTE;

export const MonthView: FC<MonthViewProps> = ({
    anchorDate,
    events,
    settings,
    onCreateOnDate,
    onCreateRange,
    onJumpToDay,
    onSelectEvent,
    onContextMenuEvent,
    onMoveEvent,
    draftRange,
}) => {
    const [overflowDay, setOverflowDay] = useState<{ dateKey: string; label: string; events: PexipMeetingEvent[] } | null>(null);
    const [drag, setDrag] = useState<MonthDragState | null>(null);
    const dragRef = useRef<MonthDragState | null>(null);
    const {
        menu: cellMenu,
        menuDomRef: cellMenuRef,
        openMenu: openCellMenu,
        closeMenu: closeCellMenu,
    } = useContextMenu<{ date: Date; rect: DOMRect }>();

    const cellMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!cellMenu) return [];
        const { date, rect } = cellMenu.target;
        const label = date.toLocaleDateString('vi-VN', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        });
        return [
            { kind: 'header', id: 'hdr-month-day', label },
            {
                id: 'month-create-day',
                label: 'Đặt lịch họp ngày này',
                icon: <CalendarPlus size={13} />,
                onSelect: () => onCreateOnDate(date, rect),
            },
            ...(onJumpToDay
                ? [
                      {
                          id: 'month-jump-day',
                          label: 'Mở chế độ xem Ngày (Day)',
                          icon: <Calendar size={13} />,
                          onSelect: () => onJumpToDay(date),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
        ];
    }, [cellMenu, onCreateOnDate, onJumpToDay]);

    const updateDrag = useCallback((next: MonthDragState | null) => {
        dragRef.current = next;
        setDrag(next);
    }, []);

    const rawCells = useMemo(
        () => getMonthMatrix(anchorDate.getFullYear(), anchorDate.getMonth(), settings.weekStartsOn),
        [anchorDate, settings.weekStartsOn]
    );

    const visibleCells = useMemo(
        () => (settings.showWeekends ? rawCells : rawCells.filter((c) => !c.isWeekend)),
        [rawCells, settings.showWeekends]
    );

    const colHeaders = useMemo(() => {
        const base = settings.weekStartsOn === 1 ? DAY_NAMES_SHORT_MON : DAY_NAMES_SHORT_SUN;
        return settings.showWeekends ? base : base.filter((d) => d !== 'SUN' && d !== 'SAT');
    }, [settings.showWeekends, settings.weekStartsOn]);

    const eventsByDayKey = useMemo(() => {
        const map = new Map<string, PexipMeetingEvent[]>();
        for (const cell of visibleCells) {
            const dStart = startOfDay(cell.date).getTime();
            const dEnd = endOfDay(cell.date).getTime();
            const matched = events
                .filter((ev) => ev.startAt <= dEnd && ev.endAt >= dStart)
                .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt - b.startAt);
            map.set(cell.dateKey, matched);
        }
        return map;
    }, [events, visibleCells]);

    const isDragging = drag !== null;

    // Kết thúc kéo: chuột thả ở bất kỳ đâu trên cửa sổ
    useEffect(() => {
        if (!isDragging) return;
        const onMouseUp = () => {
            const state = dragRef.current;
            updateDrag(null);
            if (!state) return;
            if (state.kind === 'range') {
                const lo = Math.min(state.startIdx, state.currentIdx);
                const hi = Math.max(state.startIdx, state.currentIdx);
                const a = visibleCells[lo];
                const b = visibleCells[hi];
                if (!a || !b) return;
                if (state.startIdx === state.currentIdx) onCreateOnDate(a.date, state.rect);
                else onCreateRange(a.date, b.date, state.rect);
                return;
            }
            const origin = visibleCells[state.originIdx];
            const target = visibleCells[state.currentIdx];
            if (!origin || !target || state.originIdx === state.currentIdx) {
                onSelectEvent(state.event, state.rect);
                return;
            }
            const deltaDays = Math.round(
                (startOfDay(target.date).getTime() - startOfDay(origin.date).getTime()) / MS_PER_DAY
            );
            if (deltaDays === 0) {
                onSelectEvent(state.event, state.rect);
                return;
            }
            onMoveEvent(
                state.event,
                state.event.startAt + deltaDays * MS_PER_DAY,
                state.event.endAt + deltaDays * MS_PER_DAY
            );
        };
        window.addEventListener('mouseup', onMouseUp);
        return () => window.removeEventListener('mouseup', onMouseUp);
    }, [isDragging, onCreateOnDate, onCreateRange, onMoveEvent, onSelectEvent, updateDrag, visibleCells]);

    const handleCellEnter = (idx: number) => {
        const state = dragRef.current;
        if (!state || state.currentIdx === idx) return;
        updateDrag({ ...state, currentIdx: idx });
    };

    const rangeMin = drag?.kind === 'range' ? Math.min(drag.startIdx, drag.currentIdx) : -1;
    const rangeMax = drag?.kind === 'range' ? Math.max(drag.startIdx, drag.currentIdx) : -1;
    const draftStartMs = draftRange ? startOfDay(new Date(draftRange.startAt)).getTime() : null;
    const draftEndMs = draftRange ? endOfDay(new Date(draftRange.endAt)).getTime() : null;
    const moveTargetIdx = drag?.kind === 'move' && drag.currentIdx !== drag.originIdx ? drag.currentIdx : -1;
    const movingEventId = drag?.kind === 'move' ? drag.event.id : null;

    const colsPerRow = colHeaders.length;
    const rowCount = Math.ceil(visibleCells.length / colsPerRow);

    return (
        <div
            className={`flex-1 min-h-0 flex flex-col bg-[var(--cal-cell)] relative overflow-hidden select-none ${
                drag?.kind === 'move' ? 'cursor-grabbing' : ''
            }`}
        >
            {/* Weekday Headers */}
            <div
                className="grid shrink-0 border-b border-[var(--cal-border)] bg-[var(--cal-surface)]"
                style={{ gridTemplateColumns: `repeat(${colHeaders.length}, minmax(0, 1fr))` }}
            >
                {colHeaders.map((day) => (
                    <div
                        key={day}
                        className="py-1.5 text-center text-[11px] font-bold tracking-wider text-[var(--cal-text-muted)] border-r border-[var(--cal-border)] last:border-r-0"
                    >
                        {day}
                    </div>
                ))}
            </div>

            {/* Day Matrix: kéo chuột qua nhiều ngày để tạo lịch nhiều ngày, kéo thẻ lịch sang ngày khác để dời lịch */}
            <div
                className="flex-1 min-h-0 grid"
                style={{
                    gridTemplateColumns: `repeat(${colHeaders.length}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))`,
                }}
            >
                {visibleCells.map((cell, idx) => {
                    const dayEvs = eventsByDayKey.get(cell.dateKey) ?? [];
                    const shown = dayEvs.slice(0, MAX_VISIBLE_PILLS);
                    const hiddenCount = Math.max(0, dayEvs.length - MAX_VISIBLE_PILLS);
                    const cellDayMs = startOfDay(cell.date).getTime();
                    const inDragRange = idx >= rangeMin && idx <= rangeMax;
                    const inDraftRange =
                        !inDragRange &&
                        draftStartMs !== null &&
                        draftEndMs !== null &&
                        cellDayMs >= draftStartMs &&
                        cellDayMs <= draftEndMs;
                    const isSelectedRange = inDragRange || inDraftRange;
                    const isMoveTarget = idx === moveTargetIdx;

                    // Tính cạnh viền nối liền cho vùng đã kéo / đang giữ khi mở modal
                    const prevCell = idx > 0 ? visibleCells[idx - 1] : null;
                    const nextCell = idx < visibleCells.length - 1 ? visibleCells[idx + 1] : null;
                    const isSameSelection = (c: typeof prevCell, cIdx: number) => {
                        if (!c) return false;
                        if (inDragRange) return cIdx >= rangeMin && cIdx <= rangeMax;
                        if (inDraftRange && draftStartMs !== null && draftEndMs !== null) {
                            const ms = startOfDay(c.date).getTime();
                            return ms >= draftStartMs && ms <= draftEndMs;
                        }
                        return false;
                    };
                    const isRowStart = idx % colsPerRow === 0;
                    const isRowEnd = idx % colsPerRow === colsPerRow - 1;
                    const hasLeftEdge = isSelectedRange && (isRowStart || !isSameSelection(prevCell, idx - 1));
                    const hasRightEdge = isSelectedRange && (isRowEnd || !isSameSelection(nextCell, idx + 1));

                    return (
                        <div
                            key={cell.dateKey}
                            onMouseDown={(e) => {
                                if (e.button !== 0) return;
                                updateDrag({
                                    kind: 'range',
                                    startIdx: idx,
                                    currentIdx: idx,
                                    rect: e.currentTarget.getBoundingClientRect(),
                                });
                            }}
                            onContextMenu={(e) =>
                                openCellMenu(e, {
                                    date: cell.date,
                                    rect: e.currentTarget.getBoundingClientRect(),
                                })
                            }
                            onMouseEnter={() => handleCellEnter(idx)}
                            style={
                                isMoveTarget
                                    ? { boxShadow: 'inset 0 0 0 2px var(--cal-selection-border)' }
                                    : undefined
                            }
                            className={`p-1 border-r border-b border-[var(--cal-border)] flex flex-col gap-0.5 min-w-0 min-h-0 overflow-visible cursor-pointer ${
                                isMoveTarget
                                    ? 'bg-[var(--cal-selection-bg)]'
                                    : cell.isCurrentMonth
                                      ? 'bg-[var(--cal-cell)] hover:bg-[var(--cal-hover)]/40'
                                      : 'bg-[var(--cal-cell-muted)] hover:bg-[var(--cal-hover)]/40'
                            }`}
                        >
                            <div className="flex items-center justify-between px-0.5 mb-0.5 shrink-0">
                                <span
                                    className={`w-6 h-6 inline-flex items-center justify-center text-xs tabular-nums ${
                                        cell.isToday
                                            ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] font-bold cal-round'
                                            : cell.isCurrentMonth
                                                ? 'text-[var(--cal-text)] font-semibold'
                                                : 'text-[var(--cal-text-dim)]'
                                    }`}
                                >
                                    {cell.dayNumber}
                                </span>
                            </div>

                            <div className="flex-1 min-h-0 flex flex-col gap-0.5 overflow-visible">
                                {isSelectedRange && (
                                    <div
                                        className={`relative z-20 px-1.5 py-0.5 text-left text-[11px] font-semibold bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] truncate shrink-0 ${
                                            hasLeftEdge ? 'ml-0' : '-ml-1'
                                        } ${hasRightEdge ? 'mr-0' : '-mr-[5px]'}`}
                                    >
                                        {hasLeftEdge ? '(Cuộc họp mới)' : '\u00A0'}
                                    </div>
                                )}
                                {shown.map((ev) => {
                                    const holiday = isHolidayEvent(ev);
                                    return (
                                    <button
                                        key={ev.id}
                                        type="button"
                                        onContextMenu={(e) => {
                                            if (holiday) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                            onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                        }}
                                        onMouseDown={(e) => {
                                            if (e.button !== 0) return;
                                            e.stopPropagation();
                                            if (holiday) {
                                                onSelectEvent(ev, e.currentTarget.getBoundingClientRect());
                                                return;
                                            }
                                            updateDrag({
                                                kind: 'move',
                                                event: ev,
                                                originIdx: idx,
                                                currentIdx: idx,
                                                rect: e.currentTarget.getBoundingClientRect(),
                                            });
                                        }}
                                        onClick={(e) => {
                                            if (e.detail !== 0) return;
                                            e.stopPropagation();
                                            onSelectEvent(ev, e.currentTarget.getBoundingClientRect());
                                        }}
                                        className={`w-full px-1.5 py-0.5 text-left text-[11px] font-medium text-white truncate border-0 ${
                                            holiday ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                                        } flex items-center gap-1 shrink-0 ${
                                            ev.cancelled ? 'opacity-50 line-through' : ''
                                        } ${movingEventId === ev.id ? 'opacity-50' : ''}`}
                                        style={{ backgroundColor: ev.color }}
                                        title={
                                            holiday
                                                ? `${ev.title} — ${ev.description}`
                                                : `${ev.title} (${ev.vmrAlias}) · Kéo sang ngày khác hoặc chuột phải để đổi màu`
                                        }
                                    >
                                        {ev.status === 'live' && (
                                            <Radio size={9} className="shrink-0 text-rose-200" />
                                        )}
                                        {!ev.allDay && (
                                            <span className="text-[10px] opacity-85 tabular-nums shrink-0">
                                                {formatTimeLabel(ev.startAt, settings.use24Hour)}
                                            </span>
                                        )}
                                        <span className="truncate font-semibold">{ev.title}</span>
                                    </button>
                                    );
                                })}

                                {hiddenCount > 0 && (
                                    <button
                                        type="button"
                                        onMouseDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setOverflowDay({
                                                dateKey: cell.dateKey,
                                                label: cell.date.toLocaleDateString('vi-VN', {
                                                    weekday: 'short',
                                                    day: '2-digit',
                                                    month: '2-digit',
                                                    year: 'numeric',
                                                }),
                                                events: dayEvs,
                                            });
                                        }}
                                        className="w-full px-1.5 py-0.5 text-left text-[10.5px] font-bold text-[var(--cal-accent-bg)] bg-transparent border-0 hover:bg-[var(--cal-hover)] cursor-pointer shrink-0"
                                    >
                                        +{hiddenCount} more
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* +N more Overflow Popover */}
            {overflowDay && (
                <div
                    className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
                    onClick={() => setOverflowDay(null)}
                >
                    <div
                        className="w-full max-w-sm bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl p-3 flex flex-col gap-2"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-[var(--cal-border)]">
                            <strong className="text-xs text-[var(--cal-text)]">
                                Lịch họp ngày {overflowDay.label} ({overflowDay.events.length})
                            </strong>
                            <button
                                type="button"
                                onClick={() => setOverflowDay(null)}
                                className="w-6 h-6 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:text-[var(--cal-text)] cursor-pointer"
                            >
                                <X size={13} />
                            </button>
                        </div>
                        <div className="max-h-72 overflow-y-auto flex flex-col gap-1">
                            {overflowDay.events.map((ev) => {
                                const holiday = isHolidayEvent(ev);
                                return (
                                    <button
                                        key={ev.id}
                                        type="button"
                                        onClick={(e) => {
                                            const rect = e.currentTarget.getBoundingClientRect();
                                            setOverflowDay(null);
                                            onSelectEvent(ev, rect);
                                        }}
                                        onContextMenu={(e) => {
                                            if (holiday) return;
                                            e.preventDefault();
                                            e.stopPropagation();
                                            setOverflowDay(null);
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
                    </div>
                </div>
            )}

            {cellMenu && (
                <ContextMenu
                    x={cellMenu.x}
                    y={cellMenu.y}
                    items={cellMenuItems}
                    menuRef={cellMenuRef}
                    onClose={closeCellMenu}
                    ariaLabel="Menu ngữ cảnh ô ngày lịch tháng"
                />
            )}
        </div>
    );
};
