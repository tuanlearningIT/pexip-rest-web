import { useEffect, useMemo, useRef, useState, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import { CalendarPlus, Clock, Radio, Repeat } from 'lucide-react';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import {
    DAY_NAMES_SHORT_SUN,
    endOfDay,
    formatHourLabel,
    formatTimeLabel,
    formatTimezoneGmtLabel,
    getTimezoneOffsetHours,
    isToday,
    MS_PER_MINUTE,
    startOfDay,
    toDateKey,
} from '@/utils/dateGrid';
import { computeOverlapLayout } from '@/utils/overlapLayout';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

const HOUR_HEIGHT = 42;
const MINUTES_PER_DAY = 24 * 60;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

interface TimeGridViewProps {
    dates: Date[];
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    nowMs: number;
    onSelectTimeRange: (startAt: number, endAt: number, anchorRect?: DOMRect) => void;
    onSelectEvent: (ev: PexipMeetingEvent, anchorRect: DOMRect) => void;
    onContextMenuEvent?: (ev: PexipMeetingEvent, x: number, y: number) => void;
    onMoveOrResizeEvent: (ev: PexipMeetingEvent, nextStartAt: number, nextEndAt: number) => boolean;
    draftRange?: { startAt: number; endAt: number; allDay?: boolean } | null;
}

type InteractionState =
    | { kind: 'create'; dayIdx: number; startMin: number; currentMin: number }
    | {
          kind: 'move';
          event: PexipMeetingEvent;
          durationMin: number;
          offsetMin: number;
          targetDayIdx: number;
          targetStartMin: number;
      }
    | {
          kind: 'resize';
          event: PexipMeetingEvent;
          dayIdx: number;
          origStartMin: number;
          targetEndMin: number;
      };

function floor15(mins: number): number {
    return Math.max(0, Math.min(MINUTES_PER_DAY - 15, Math.floor(mins / 15) * 15));
}

function snap15(mins: number): number {
    return Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(mins / 15) * 15));
}

function computeGridPos(
    gridEl: HTMLDivElement | null,
    clientX: number,
    clientY: number,
    dayCount: number
): { dayIdx: number; minutes: number } | null {
    if (!gridEl || dayCount <= 0) return null;
    const rect = gridEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const dayIdx = Math.max(0, Math.min(dayCount - 1, Math.floor((relX / rect.width) * dayCount)));
    // Use rect.height ratio so coordinates stay exact under any CSS zoom / browser DPI / scroll offset
    const minutes = (relY / rect.height) * MINUTES_PER_DAY;
    return { dayIdx, minutes };
}

export const TimeGridView: FC<TimeGridViewProps> = ({
    dates,
    events,
    settings,
    nowMs,
    onSelectTimeRange,
    onSelectEvent,
    onContextMenuEvent,
    onMoveOrResizeEvent,
    draftRange,
}) => {
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const stickyHeaderRef = useRef<HTMLDivElement | null>(null);
    const gridRef = useRef<HTMLDivElement | null>(null);
    const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
    const cardDragCleanupRef = useRef<(() => void) | null>(null);
    const [interaction, setInteraction] = useState<InteractionState | null>(null);
    const interactionRef = useRef<InteractionState | null>(null);
    const {
        menu: slotMenu,
        menuDomRef: slotMenuRef,
        openMenu: openSlotMenu,
        closeMenu: closeSlotMenu,
    } = useContextMenu<{ day: Date; startMin: number }>();

    const updateInteraction = (
        next: InteractionState | null | ((prev: InteractionState | null) => InteractionState | null)
    ) => {
        setInteraction((prev) => {
            const resolved = typeof next === 'function' ? next(prev) : next;
            interactionRef.current = resolved;
            return resolved;
        });
    };

    useEffect(() => {
        return () => {
            cardDragCleanupRef.current?.();
            cardDragCleanupRef.current = null;
        };
    }, []);

    // Auto-scroll to 07:30 working hours on initial mount
    useEffect(() => {
        const el = scrollRef.current;
        if (el) {
            el.scrollTop = 7.5 * HOUR_HEIGHT;
        }
    }, []);

    const hasSecondaryTz = Boolean(settings.secondaryTimezone && settings.secondaryTimezone !== settings.timezone);
    const tzDiffHours = useMemo(() => {
        if (!hasSecondaryTz) return 0;
        return getTimezoneOffsetHours(settings.secondaryTimezone) - getTimezoneOffsetHours(settings.timezone);
    }, [hasSecondaryTz, settings.secondaryTimezone, settings.timezone]);

    // Separate all-day / multi-day events from timed events
    const { allDayEvents, timedByDayKey } = useMemo(() => {
        const allDay: PexipMeetingEvent[] = [];
        const byDay = new Map<string, PexipMeetingEvent[]>();
        for (const d of dates) byDay.set(toDateKey(d), []);

        for (const ev of events) {
            const spansMultiDay = ev.allDay || toDateKey(new Date(ev.startAt)) !== toDateKey(new Date(ev.endAt - 1));
            if (spansMultiDay) {
                allDay.push(ev);
                continue;
            }
            const dk = toDateKey(new Date(ev.startAt));
            const bucket = byDay.get(dk);
            if (bucket) bucket.push(ev);
        }
        return { allDayEvents: allDay, timedByDayKey: byDay };
    }, [dates, events]);

    const isInteracting = interaction !== null;

    useEffect(() => {
        if (!isInteracting) return;

        const updateFromPointer = (clientX: number, clientY: number) => {
            const pos = computeGridPos(gridRef.current, clientX, clientY, dates.length);
            if (!pos) return;

            updateInteraction((prev) => {
                if (!prev) return null;
                if (prev.kind === 'create') {
                    return { ...prev, currentMin: snap15(pos.minutes) };
                }
                if (prev.kind === 'move') {
                    const nextStart = snap15(pos.minutes - prev.offsetMin);
                    const clampedStart = Math.max(0, Math.min(MINUTES_PER_DAY - prev.durationMin, nextStart));
                    return { ...prev, targetDayIdx: pos.dayIdx, targetStartMin: clampedStart };
                }
                const nextEnd = Math.max(prev.origStartMin + 15, snap15(pos.minutes));
                return { ...prev, targetEndMin: Math.min(MINUTES_PER_DAY, nextEnd) };
            });
        };

        const onMouseMove = (e: MouseEvent) => {
            lastPointerRef.current = { x: e.clientX, y: e.clientY };
            updateFromPointer(e.clientX, e.clientY);
        };

        const onMouseUp = () => {
            lastPointerRef.current = null;
            const current = interactionRef.current;
            interactionRef.current = null;
            setInteraction(null);
            if (!current) return;

            if (current.kind === 'create') {
                const day = dates[current.dayIdx];
                if (day) {
                    const lo = Math.min(current.startMin, current.currentMin);
                    const hi = Math.max(current.startMin, current.currentMin);
                    const finalEnd = Math.min(
                        MINUTES_PER_DAY - 1,
                        hi - lo < 15 ? lo + 60 : hi
                    );
                    const dayStart = startOfDay(day).getTime();
                    let anchorRect: DOMRect | undefined;
                    const colEl = gridRef.current?.children[current.dayIdx];
                    if (colEl instanceof HTMLElement) {
                        const cr = colEl.getBoundingClientRect();
                        const scrollRect = scrollRef.current?.getBoundingClientRect();
                        const headerBottom =
                            stickyHeaderRef.current?.getBoundingClientRect().bottom ?? scrollRect?.top ?? 0;
                        const visibleTop = Math.max(headerBottom, scrollRect?.top ?? headerBottom);
                        const visibleBottom = scrollRect?.bottom ?? cr.bottom;
                        const topOffset = (lo / MINUTES_PER_DAY) * cr.height;
                        const boxHeight = Math.max(24, ((finalEnd - lo) / MINUTES_PER_DAY) * cr.height);
                        const rawTop = cr.top + topOffset;
                        const clampedTop = Math.max(visibleTop, Math.min(visibleBottom - 24, rawTop));
                        const clampedHeight = Math.max(24, Math.min(boxHeight, visibleBottom - clampedTop));
                        anchorRect = new DOMRect(cr.left, clampedTop, cr.width, clampedHeight);
                    }
                    onSelectTimeRange(
                        dayStart + lo * MS_PER_MINUTE,
                        dayStart + finalEnd * MS_PER_MINUTE,
                        anchorRect
                    );
                }
            } else if (current.kind === 'move') {
                const day = dates[current.targetDayIdx];
                if (day) {
                    const dayStart = startOfDay(day).getTime();
                    const nextStart = dayStart + current.targetStartMin * MS_PER_MINUTE;
                    const nextEnd = nextStart + current.durationMin * MS_PER_MINUTE;
                    if (nextStart !== current.event.startAt || nextEnd !== current.event.endAt) {
                        onMoveOrResizeEvent(current.event, nextStart, nextEnd);
                    }
                }
            } else if (current.kind === 'resize') {
                const day = dates[current.dayIdx];
                if (day) {
                    const dayStart = startOfDay(day).getTime();
                    const nextEnd = dayStart + current.targetEndMin * MS_PER_MINUTE;
                    if (nextEnd !== current.event.endAt) {
                        onMoveOrResizeEvent(current.event, current.event.startAt, nextEnd);
                    }
                }
            }
        };

        const onScroll = () => {
            const ptr = lastPointerRef.current;
            if (ptr) {
                updateFromPointer(ptr.x, ptr.y);
            }
        };

        let rafId = 0;
        const tickAutoScroll = () => {
            const ptr = lastPointerRef.current;
            const scrollEl = scrollRef.current;
            if (ptr && scrollEl) {
                const sRect = scrollEl.getBoundingClientRect();
                const edgePx = 48;
                const headerBottom = stickyHeaderRef.current?.getBoundingClientRect().bottom ?? sRect.top;
                const topTrigger = Math.max(sRect.top, headerBottom) + edgePx;
                let delta = 0;
                if (ptr.y < topTrigger) {
                    const ratio = Math.min(1, (topTrigger - ptr.y) / edgePx);
                    delta = -Math.ceil(4 + ratio * 14);
                } else if (ptr.y > sRect.bottom - edgePx) {
                    const ratio = Math.min(1, (ptr.y - (sRect.bottom - edgePx)) / edgePx);
                    delta = Math.ceil(4 + ratio * 14);
                }
                if (delta !== 0) {
                    const prevTop = scrollEl.scrollTop;
                    scrollEl.scrollTop += delta;
                    if (scrollEl.scrollTop !== prevTop) {
                        updateFromPointer(ptr.x, ptr.y);
                    }
                }
            }
            rafId = window.requestAnimationFrame(tickAutoScroll);
        };
        rafId = window.requestAnimationFrame(tickAutoScroll);

        const scrollEl = scrollRef.current;
        scrollEl?.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        return () => {
            window.cancelAnimationFrame(rafId);
            scrollEl?.removeEventListener('scroll', onScroll);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };
    }, [dates, isInteracting, onMoveOrResizeEvent, onSelectTimeRange]);

    const handleSlotMouseDown = (e: ReactMouseEvent<HTMLDivElement>, dayIdx: number) => {
        if (e.button !== 0) return;
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
        const pos = computeGridPos(gridRef.current, e.clientX, e.clientY, dates.length);
        if (!pos) return;
        const startMin = floor15(pos.minutes);
        updateInteraction({ kind: 'create', dayIdx, startMin, currentMin: startMin + 15 });
    };

    const handleSlotContextMenu = (e: ReactMouseEvent<HTMLDivElement>, day: Date) => {
        const pos = computeGridPos(gridRef.current, e.clientX, e.clientY, dates.length);
        const startMin = pos ? floor15(pos.minutes) : 9 * 60;
        openSlotMenu(e, { day, startMin });
    };

    const slotMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!slotMenu) return [];
        const { day, startMin } = slotMenu.target;
        const dayStart = startOfDay(day).getTime();
        const slotStart = dayStart + startMin * MS_PER_MINUTE;
        const slotEnd60 = dayStart + Math.min(MINUTES_PER_DAY - 1, startMin + 60) * MS_PER_MINUTE;
        const slotEnd30 = dayStart + Math.min(MINUTES_PER_DAY - 1, startMin + 30) * MS_PER_MINUTE;
        const dateLabel = day.toLocaleDateString('vi-VN', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
        });
        const startLabel = formatTimeLabel(slotStart, settings.use24Hour);
        return [
            { kind: 'header', id: 'hdr-slot', label: `${dateLabel} · ${startLabel}` },
            {
                id: 'create-slot-60',
                label: `Đặt lịch họp lúc ${startLabel} (60 phút)`,
                icon: <CalendarPlus size={13} />,
                onSelect: () => onSelectTimeRange(slotStart, slotEnd60),
            },
            {
                id: 'create-slot-30',
                label: `Đặt lịch họp nhanh lúc ${startLabel} (30 phút)`,
                icon: <Clock size={13} />,
                onSelect: () => onSelectTimeRange(slotStart, slotEnd30),
            },
        ];
    }, [onSelectTimeRange, settings.use24Hour, slotMenu]);

    const nowDate = new Date(nowMs);
    const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
    const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT;

    const gutterWidthClass = hasSecondaryTz ? 'w-[104px]' : 'w-[58px]';

    return (
        <div className="flex-1 min-h-0 flex flex-col bg-[var(--cal-cell)] select-none overflow-hidden">
            {/* Single Scrollable Container so Sticky Headers & 24h Grid Share Exact Column Widths */}
            <div ref={scrollRef} className="flex-1 min-h-0 overflow-auto relative">
                <div className={dates.length > 3 ? 'min-w-[640px]' : 'min-w-0'}>
                <div ref={stickyHeaderRef} className="sticky top-0 z-40 bg-[var(--cal-surface)]">
                    {/* Day Column Headers */}
                    <div className="shrink-0 flex border-b border-[var(--cal-border)] bg-[var(--cal-surface)]">
                        <div
                            className={`${gutterWidthClass} shrink-0 border-r border-[var(--cal-border)] flex items-end justify-end px-1.5 pb-1 text-[10px] font-mono text-[var(--cal-text-dim)]`}
                        >
                            <div className="flex items-center gap-2">
                                {hasSecondaryTz && (
                                    <span>{formatTimezoneGmtLabel(settings.secondaryTimezone)}</span>
                                )}
                                <span>{formatTimezoneGmtLabel(settings.timezone)}</span>
                            </div>
                        </div>
                        <div
                            className="flex-1 grid"
                            style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}
                        >
                            {dates.map((d) => {
                                const todayFlag = isToday(d);
                                return (
                                    <div
                                        key={toDateKey(d)}
                                        className="py-2 px-2 border-r border-[var(--cal-border)] last:border-r-0 flex flex-col items-center justify-center gap-0.5"
                                    >
                                        <span
                                            className={`text-[10px] font-bold tracking-wider ${
                                                todayFlag ? 'text-[var(--cal-accent-bg)]' : 'text-[var(--cal-text-muted)]'
                                            }`}
                                        >
                                            {DAY_NAMES_SHORT_SUN[d.getDay()]}
                                        </span>
                                        <span
                                            className={`w-7 h-7 flex items-center justify-center text-sm font-bold tabular-nums ${
                                                todayFlag
                                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] cal-round'
                                                    : 'text-[var(--cal-text)]'
                                            }`}
                                        >
                                            {d.getDate()}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Sticky All-day Row */}
                    {allDayEvents.length > 0 && (
                        <div className="shrink-0 flex border-b border-[var(--cal-border)] bg-[var(--cal-cell-muted)]">
                            <div
                                className={`${gutterWidthClass} shrink-0 border-r border-[var(--cal-border)] px-1.5 py-1.5 text-right text-[10px] font-semibold text-[var(--cal-text-dim)]`}
                            >
                                All-day
                            </div>
                            <div
                                className="flex-1 grid py-1 gap-y-1"
                                style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}
                            >
                                {allDayEvents.map((ev) => {
                                    const firstIdx = dates.findIndex((d) => endOfDay(d).getTime() >= ev.startAt);
                                    let lastIdx = -1;
                                    for (let i = dates.length - 1; i >= 0; i -= 1) {
                                        if (startOfDay(dates[i]).getTime() <= ev.endAt) {
                                            lastIdx = i;
                                            break;
                                        }
                                    }
                                    if (firstIdx === -1 || lastIdx === -1 || firstIdx > lastIdx) return null;
                                    return (
                                        <button
                                            key={ev.id}
                                            type="button"
                                            onClick={(e) => onSelectEvent(ev, e.currentTarget.getBoundingClientRect())}
                                            onContextMenu={(e) => {
                                                if (isHolidayEvent(ev)) return;
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                            }}
                                            className="mx-0.5 px-2 py-0.5 text-left text-[11px] font-semibold text-white truncate border-0 cursor-pointer flex items-center gap-1.5"
                                            style={{
                                                gridColumn: `${firstIdx + 1} / ${lastIdx + 2}`,
                                                backgroundColor: ev.color,
                                                opacity: ev.cancelled ? 0.55 : 1,
                                            }}
                                            title={`${ev.title} (${ev.vmrAlias})`}
                                        >
                                            <span className="truncate">{ev.title}</span>
                                            <span className="text-[10px] opacity-85 font-mono shrink-0">
                                                {ev.vmrAlias}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                {/* 24-Hour Grid */}
                <div className="flex relative z-0 overflow-hidden" style={{ height: 24 * HOUR_HEIGHT }}>
                    {/* Left Hour Gutter */}
                    <div
                        className={`${gutterWidthClass} shrink-0 border-r border-[var(--cal-border)] bg-[var(--cal-surface)] relative`}
                    >
                        {HOURS.map((h) => (
                            <div
                                key={h}
                                className="absolute left-0 right-0 flex items-start justify-end gap-2 px-1.5 -translate-y-2 text-[10px] font-mono tabular-nums text-[var(--cal-text-dim)]"
                                style={{ top: h * HOUR_HEIGHT }}
                            >
                                {h > 0 && hasSecondaryTz && (
                                    <span className="opacity-70">
                                        {formatHourLabel(h + tzDiffHours, settings.use24Hour)}
                                    </span>
                                )}
                                {h > 0 && <span>{formatHourLabel(h, settings.use24Hour)}</span>}
                            </div>
                        ))}
                    </div>

                    {/* Columns Container */}
                    <div
                        ref={gridRef}
                        className="flex-1 grid relative"
                        style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` }}
                    >
                        {dates.map((d, dayIdx) => {
                            const dk = toDateKey(d);
                            const dayEvents = timedByDayKey.get(dk) ?? [];
                            const overlapMap = computeOverlapLayout(dayEvents);
                            const todayFlag = isToday(d);

                            return (
                                <div
                                    key={dk}
                                    onMouseDown={(e) => handleSlotMouseDown(e, dayIdx)}
                                    onContextMenu={(e) => handleSlotContextMenu(e, d)}
                                    className="relative border-r border-[var(--cal-border)] last:border-r-0 cursor-crosshair"
                                    style={{ height: 24 * HOUR_HEIGHT }}
                                >
                                    {/* Hour Gridlines */}
                                    {HOURS.map((h) => (
                                        <div
                                            key={h}
                                            className="absolute left-0 right-0 border-t border-[var(--cal-hour-line)] pointer-events-none"
                                            style={{ top: h * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                                        />
                                    ))}

                                    {/* Real-Time Current Time Indicator */}
                                    {todayFlag && (
                                        <div
                                            className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                                            style={{ top: nowTopPx }}
                                        >
                                            <span className="w-2.5 h-2.5 -ml-1.5 bg-rose-500 cal-round shrink-0" />
                                            <div className="flex-1 h-[2px] bg-rose-500" />
                                        </div>
                                    )}

                                    {/* Drag-to-Create Selection Overlay (live drag or held while modal open) */}
                                    {interaction?.kind === 'create' && interaction.dayIdx === dayIdx && (
                                        <div
                                            className="absolute left-1 right-1 z-30 pointer-events-none bg-[var(--cal-selection-bg)] border-2 border-[var(--cal-selection-border)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--cal-text)] shadow-sm"
                                            style={{
                                                top: (Math.min(interaction.startMin, interaction.currentMin) / 60) * HOUR_HEIGHT,
                                                height: Math.max(
                                                    18,
                                                    (Math.abs(interaction.currentMin - interaction.startMin) / 60) * HOUR_HEIGHT
                                                ),
                                            }}
                                        >
                                            {formatTimeLabel(
                                                startOfDay(d).getTime() +
                                                    Math.min(interaction.startMin, interaction.currentMin) * MS_PER_MINUTE,
                                                settings.use24Hour
                                            )}{' '}
                                            –{' '}
                                            {formatTimeLabel(
                                                startOfDay(d).getTime() +
                                                    Math.min(
                                                        MINUTES_PER_DAY - 1,
                                                        Math.max(
                                                            Math.min(interaction.startMin, interaction.currentMin) + 15,
                                                            Math.max(interaction.startMin, interaction.currentMin)
                                                        )
                                                    ) *
                                                        MS_PER_MINUTE,
                                                settings.use24Hour
                                            )}
                                        </div>
                                    )}
                                    {(!interaction || interaction.kind !== 'create') &&
                                        draftRange &&
                                        !draftRange.allDay &&
                                        toDateKey(new Date(draftRange.startAt)) === dk && (() => {
                                            const ds = new Date(draftRange.startAt);
                                            const de = new Date(draftRange.endAt);
                                            const sMin = ds.getHours() * 60 + ds.getMinutes();
                                            const rawEMin =
                                                toDateKey(de) !== toDateKey(ds)
                                                    ? MINUTES_PER_DAY
                                                    : de.getHours() * 60 + de.getMinutes();
                                            const eMin = Math.max(sMin + 15, rawEMin);
                                            return (
                                                <div
                                                    className="absolute left-1 right-1 z-30 pointer-events-none bg-[var(--cal-selection-bg)] border-2 border-[var(--cal-selection-border)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--cal-text)] shadow-sm"
                                                    style={{
                                                        top: (sMin / 60) * HOUR_HEIGHT,
                                                        height: Math.max(22, ((eMin - sMin) / 60) * HOUR_HEIGHT),
                                                    }}
                                                >
                                                    <div className="truncate font-bold">(Cuộc họp mới)</div>
                                                    <div className="text-[10px] tabular-nums opacity-85">
                                                        {formatTimeLabel(draftRange.startAt, settings.use24Hour)} –{' '}
                                                        {formatTimeLabel(draftRange.endAt, settings.use24Hour)}
                                                    </div>
                                                </div>
                                            );
                                        })()}

                                    {/* Drag-Move Ghost Preview */}
                                    {interaction?.kind === 'move' && interaction.targetDayIdx === dayIdx && (
                                        <div
                                            className="absolute left-1 right-1 z-30 pointer-events-none border-2 border-dashed border-white/80 px-1.5 py-0.5 text-[11px] font-semibold text-white"
                                            style={{
                                                top: (interaction.targetStartMin / 60) * HOUR_HEIGHT,
                                                height: Math.max(20, (interaction.durationMin / 60) * HOUR_HEIGHT),
                                                backgroundColor: interaction.event.color,
                                                opacity: 0.78,
                                            }}
                                        >
                                            <div className="truncate">{interaction.event.title}</div>
                                            <div className="text-[10px] opacity-90 tabular-nums">
                                                {formatTimeLabel(
                                                    startOfDay(d).getTime() +
                                                        interaction.targetStartMin * MS_PER_MINUTE,
                                                    settings.use24Hour
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {/* Timed Event Cards */}
                                    {dayEvents.map((ev) => {
                                        const evStart = new Date(ev.startAt);
                                        const evEnd = new Date(ev.endAt);
                                        const startMin = evStart.getHours() * 60 + evStart.getMinutes();
                                        const rawEndMin =
                                            ev.endAt > ev.startAt && toDateKey(evEnd) !== toDateKey(evStart)
                                                ? 24 * 60
                                                : evEnd.getHours() * 60 + evEnd.getMinutes();
                                        const endMin = Math.max(startMin + 15, rawEndMin);
                                        const isResizing =
                                            interaction?.kind === 'resize' && interaction.event.id === ev.id;
                                        const isMoving =
                                            interaction?.kind === 'move' && interaction.event.id === ev.id;
                                        const effectiveEndMin = isResizing ? interaction.targetEndMin : endMin;

                                        const topPx = (startMin / 60) * HOUR_HEIGHT;
                                        const heightPx = Math.max(
                                            18,
                                            ((effectiveEndMin - startMin) / 60) * HOUR_HEIGHT
                                        );
                                        const slot = overlapMap.get(ev.id) ?? { column: 0, totalColumns: 1 };
                                        const widthPct = 100 / slot.totalColumns;
                                        const leftPct = slot.column * widthPct;

                                        return (
                                            <div
                                                key={ev.id}
                                                onContextMenu={(e) => {
                                                    if (isHolidayEvent(ev)) return;
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                                }}
                                                onMouseDown={(e) => {
                                                    e.stopPropagation();
                                                    if (e.button !== 0) return;
                                                    const pos = computeGridPos(gridRef.current, e.clientX, e.clientY, dates.length);
                                                    const offsetMin = pos ? pos.minutes - startMin : 0;
                                                    const downX = e.clientX;
                                                    const downY = e.clientY;
                                                    const cardRect = e.currentTarget.getBoundingClientRect();
                                                    let startedDrag = false;

                                                    const cleanup = () => {
                                                        window.removeEventListener('mousemove', onMoveCheck);
                                                        window.removeEventListener('mouseup', onUpCheck);
                                                        cardDragCleanupRef.current = null;
                                                    };

                                                    const onMoveCheck = (me: MouseEvent) => {
                                                        if (
                                                            !startedDrag &&
                                                            (Math.abs(me.clientX - downX) > 5 ||
                                                                Math.abs(me.clientY - downY) > 5)
                                                        ) {
                                                            startedDrag = true;
                                                            cleanup();
                                                            lastPointerRef.current = { x: me.clientX, y: me.clientY };
                                                            updateInteraction({
                                                                kind: 'move',
                                                                event: ev,
                                                                durationMin: endMin - startMin,
                                                                offsetMin,
                                                                targetDayIdx: dayIdx,
                                                                targetStartMin: startMin,
                                                            });
                                                        }
                                                    };
                                                    const onUpCheck = () => {
                                                        cleanup();
                                                        if (!startedDrag) {
                                                            onSelectEvent(ev, cardRect);
                                                        }
                                                    };
                                                    cardDragCleanupRef.current?.();
                                                    cardDragCleanupRef.current = cleanup;
                                                    window.addEventListener('mousemove', onMoveCheck);
                                                    window.addEventListener('mouseup', onUpCheck);
                                                }}
                                                className={`absolute z-10 px-1.5 py-0.5 text-white overflow-hidden cursor-pointer border-l-[3px] border-white/50 shadow-sm flex flex-col justify-between ${
                                                    ev.cancelled ? 'opacity-50 line-through' : ''
                                                } ${isMoving ? 'opacity-30' : ''}`}
                                                style={{
                                                    top: topPx,
                                                    height: heightPx,
                                                    left: `calc(${leftPct}% + 2px)`,
                                                    width: `calc(${widthPct}% - 4px)`,
                                                    backgroundColor: ev.color,
                                                }}
                                                title={`${ev.title} · VMR ${ev.vmrAlias}`}
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-1 min-w-0">
                                                        {ev.status === 'live' && (
                                                            <span className="inline-flex items-center gap-0.5 px-1 bg-rose-600 text-[9px] font-bold uppercase shrink-0">
                                                                <Radio size={8} /> LIVE
                                                            </span>
                                                        )}
                                                        {ev.status === 'ready' && (
                                                            <span className="px-1 bg-amber-500 text-slate-950 text-[9px] font-bold uppercase shrink-0">
                                                                READY
                                                            </span>
                                                        )}
                                                        <span className="text-[11px] font-bold truncate">
                                                            {ev.title}
                                                        </span>
                                                        {ev.recurrence.frequency !== 'none' && (
                                                            <Repeat size={9} className="shrink-0 opacity-80" />
                                                        )}
                                                    </div>
                                                    {heightPx >= 30 && (
                                                        <div className="text-[10px] opacity-90 truncate tabular-nums">
                                                            {formatTimeLabel(ev.startAt, settings.use24Hour)} –{' '}
                                                            {formatTimeLabel(ev.endAt, settings.use24Hour)} ·{' '}
                                                            <span className="font-mono">{ev.vmrAlias}</span>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* Bottom Resize Handle (15-min steps) */}
                                                <div
                                                    onContextMenu={(e) => {
                                                    if (isHolidayEvent(ev)) return;
                                                    e.preventDefault();
                                                    e.stopPropagation();
                                                    onContextMenuEvent?.(ev, e.clientX, e.clientY);
                                                }}
                                                onMouseDown={(e) => {
                                                        e.stopPropagation();
                                                        if (e.button !== 0) return;
                                                        lastPointerRef.current = { x: e.clientX, y: e.clientY };
                                                        updateInteraction({
                                                            kind: 'resize',
                                                            event: ev,
                                                            dayIdx,
                                                            origStartMin: startMin,
                                                            targetEndMin: endMin,
                                                        });
                                                    }}
                                                    className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-white/30"
                                                    title="Kéo để thay đổi thời lượng (bước 15 phút)"
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                </div>
                </div>
            </div>
            {slotMenu && (
                <ContextMenu
                    x={slotMenu.x}
                    y={slotMenu.y}
                    items={slotMenuItems}
                    menuRef={slotMenuRef}
                    onClose={closeSlotMenu}
                    ariaLabel="Menu ngữ cảnh khung giờ lịch họp"
                />
            )}
        </div>
    );
};
