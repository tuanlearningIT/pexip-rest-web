import { useMemo, type FC } from 'react';
import { ExternalLink, Radio, Users } from 'lucide-react';
import type { CalendarSettings, PexipMeetingEvent } from '@/types/pexipCalendar';
import { formatTimeLabel, isToday, MONTH_NAMES_SHORT, toDateKey } from '@/utils/dateGrid';

interface ScheduleViewProps {
    events: PexipMeetingEvent[];
    settings: CalendarSettings;
    onSelectEvent: (ev: PexipMeetingEvent, rect: DOMRect) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
}

const STATUS_BADGE: Record<PexipMeetingEvent['status'], { label: string; cls: string }> = {
    live: { label: 'LIVE', cls: 'bg-rose-600 text-white' },
    ready: { label: 'Ready (Auto-Opened)', cls: 'bg-amber-500 text-slate-950' },
    scheduled: { label: 'Scheduled', cls: 'bg-sky-600/20 text-sky-400 border border-sky-500/40' },
    ended: { label: 'Ended', cls: 'bg-zinc-500/20 text-[var(--cal-text-muted)]' },
    cancelled: { label: 'Cancelled', cls: 'bg-rose-500/15 text-rose-400 line-through' },
};

export const ScheduleView: FC<ScheduleViewProps> = ({
    events,
    settings,
    onSelectEvent,
    onOpenOpsConsole,
}) => {
    const grouped = useMemo(() => {
        const map = new Map<string, { date: Date; items: PexipMeetingEvent[] }>();
        const sorted = [...events].sort((a, b) => a.startAt - b.startAt);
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
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--cal-text-muted)] bg-[var(--cal-cell)]">
                Không có lịch họp nào khớp bộ lọc trong khoảng thời gian này.
            </div>
        );
    }

    return (
        <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--cal-cell)] px-4 py-3">
            <div className="max-w-4xl mx-auto flex flex-col divide-y divide-[var(--cal-border)]">
                {grouped.map(([dateKey, group]) => {
                    const todayFlag = isToday(group.date);
                    return (
                        <div key={dateKey} className="py-3 flex flex-col sm:flex-row gap-3">
                            <div className="w-36 shrink-0 flex items-baseline gap-2">
                                <span
                                    className={`w-8 h-8 inline-flex items-center justify-center text-sm font-bold tabular-nums ${
                                        todayFlag
                                            ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] cal-round'
                                            : 'text-[var(--cal-text)]'
                                    }`}
                                >
                                    {group.date.getDate()}
                                </span>
                                <span className="text-xs font-semibold text-[var(--cal-text-muted)] uppercase">
                                    {MONTH_NAMES_SHORT[group.date.getMonth()]},{' '}
                                    {group.date.toLocaleDateString('vi-VN', { weekday: 'short' })}
                                </span>
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                                {group.items.map((ev) => {
                                    const badge = STATUS_BADGE[ev.status];
                                    return (
                                        <div
                                            key={ev.id}
                                            onClick={(e) =>
                                                onSelectEvent(ev, e.currentTarget.getBoundingClientRect())
                                            }
                                            className="p-2.5 bg-[var(--cal-surface)] border border-[var(--cal-border)] hover:bg-[var(--cal-hover)] cursor-pointer flex items-center justify-between gap-3 flex-wrap"
                                        >
                                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                                <span
                                                    className="w-2.5 h-2.5 shrink-0 cal-round"
                                                    style={{ backgroundColor: ev.color }}
                                                />
                                                <div className="w-28 shrink-0 text-xs tabular-nums text-[var(--cal-text-secondary)]">
                                                    {ev.allDay
                                                        ? 'Cả ngày'
                                                        : `${formatTimeLabel(ev.startAt, settings.use24Hour)} – ${formatTimeLabel(ev.endAt, settings.use24Hour)}`}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <span
                                                            className={`text-xs font-bold text-[var(--cal-text)] truncate ${
                                                                ev.cancelled ? 'line-through opacity-60' : ''
                                                            }`}
                                                        >
                                                            {ev.title}
                                                        </span>
                                                        <span
                                                            className={`px-1.5 py-0.5 text-[10px] font-bold inline-flex items-center gap-1 ${badge.cls}`}
                                                        >
                                                            {ev.status === 'live' && <Radio size={9} />}
                                                            {badge.label}
                                                            {ev.status === 'live' && ` (${ev.liveParticipantCount})`}
                                                        </span>
                                                    </div>
                                                    <div className="text-[11px] text-[var(--cal-text-muted)] flex items-center gap-2 mt-0.5 flex-wrap">
                                                        <span className="font-mono">{ev.vmrName} ({ev.vmrAlias})</span>
                                                        <span>· Host: {ev.host}</span>
                                                        {ev.endpointIds.length > 0 && (
                                                            <span className="inline-flex items-center gap-0.5">
                                                                · <Users size={10} /> {ev.endpointIds.length} điểm cầu
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {onOpenOpsConsole && !ev.cancelled && (
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        onOpenOpsConsole(ev.vmrAlias);
                                                    }}
                                                    className="h-7 px-2.5 inline-flex items-center gap-1 border border-[var(--cal-border)] bg-[var(--cal-cell)] hover:bg-[var(--cal-accent-bg)] hover:text-[var(--cal-accent-fg)] text-[11px] font-semibold text-[var(--cal-text)] cursor-pointer shrink-0"
                                                >
                                                    <ExternalLink size={11} /> Ops Console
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
        </div>
    );
};
