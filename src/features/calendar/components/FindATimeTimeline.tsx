import { useMemo, type FC } from 'react';
import type {
    EndpointResource,
    PexipMeetingEvent,
    VmrResource,
} from '@/types/pexipCalendar';
import { endOfDay, pad2, parseDateKey, startOfDay } from '@/utils/dateGrid';
import { expandEventsInRange } from '@/utils/recurrence';

interface FindATimeTimelineProps {
    dateKey: string;
    selectedStartMin: number;
    selectedEndMin: number;
    selectedVmrId: string;
    selectedEndpointIds: string[];
    events: PexipMeetingEvent[];
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    excludeEventId?: string;
    onPickSlot: (startMin: number, endMin: number, vmrId?: string) => void;
}

const TIMELINE_START_HOUR = 7;
const TIMELINE_END_HOUR = 21;
const TIMELINE_HOURS = Array.from(
    { length: TIMELINE_END_HOUR - TIMELINE_START_HOUR },
    (_, i) => TIMELINE_START_HOUR + i
);
const TOTAL_SPAN_MIN = (TIMELINE_END_HOUR - TIMELINE_START_HOUR) * 60;

function toPct(mins: number): number {
    const clamped = Math.max(TIMELINE_START_HOUR * 60, Math.min(TIMELINE_END_HOUR * 60, mins));
    return ((clamped - TIMELINE_START_HOUR * 60) / TOTAL_SPAN_MIN) * 100;
}

export const FindATimeTimeline: FC<FindATimeTimelineProps> = ({
    dateKey,
    selectedStartMin,
    selectedEndMin,
    selectedVmrId,
    selectedEndpointIds,
    events,
    vmrs,
    endpoints,
    excludeEventId,
    onPickSlot,
}) => {
    const dayStartMs = useMemo(() => startOfDay(parseDateKey(dateKey)).getTime(), [dateKey]);
    const dayEndMs = useMemo(() => endOfDay(parseDateKey(dateKey)).getTime(), [dateKey]);

    const dayEvents = useMemo(() => {
        return expandEventsInRange(events, dayStartMs, dayEndMs).filter(
            (ev) => !ev.cancelled && ev.id !== excludeEventId && ev.seriesId !== excludeEventId
        );
    }, [dayEndMs, dayStartMs, events, excludeEventId]);

    const staticVmrs = useMemo(() => vmrs.filter((v) => v.type === 'static'), [vmrs]);
    const selectedLeftPct = toPct(selectedStartMin);
    const selectedWidthPct = Math.max(2, toPct(selectedEndMin) - selectedLeftPct);
    const durationMin = Math.max(30, selectedEndMin - selectedStartMin);

    const renderTrack = (
        label: string,
        subLabel: string,
        color: string,
        isSelected: boolean,
        busyEvents: PexipMeetingEvent[],
        pickVmrId?: string
    ) => (
        <div
            key={label}
            className={`flex items-center border-b border-[var(--cal-border)] ${
                isSelected ? 'bg-[var(--cal-selection-bg)]/20' : ''
            }`}
        >
            <div className="w-44 shrink-0 px-2 py-1.5 border-r border-[var(--cal-border)] min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 shrink-0 cal-round" style={{ backgroundColor: color }} />
                    <span className="text-[11px] font-semibold text-[var(--cal-text)] truncate">
                        {label}
                    </span>
                </div>
                <div className="text-[10px] font-mono text-[var(--cal-text-dim)] truncate">
                    {subLabel}
                </div>
            </div>

            <div className="flex-1 h-10 relative flex">
                {TIMELINE_HOURS.map((h) => (
                    <button
                        key={h}
                        type="button"
                        onClick={() => onPickSlot(h * 60, Math.min(24 * 60, h * 60 + durationMin), pickVmrId)}
                        className="flex-1 h-full border-0 border-r border-[var(--cal-hour-line)] bg-transparent hover:bg-[var(--cal-hover)] cursor-pointer p-0"
                        title={`Chọn ${pad2(h)}:00 cho ${label}`}
                    />
                ))}

                {/* Current Selected Time Band */}
                <div
                    className="absolute top-0 bottom-0 pointer-events-none bg-[var(--cal-selection-bg)] border-x border-[var(--cal-selection-border)] z-10"
                    style={{ left: `${selectedLeftPct}%`, width: `${selectedWidthPct}%` }}
                />

                {/* Busy Blocks */}
                {busyEvents.map((ev) => {
                    const s = new Date(ev.startAt);
                    const e = new Date(ev.endAt);
                    const sMin = ev.allDay ? TIMELINE_START_HOUR * 60 : s.getHours() * 60 + s.getMinutes();
                    const eMin = ev.allDay ? TIMELINE_END_HOUR * 60 : e.getHours() * 60 + e.getMinutes();
                    const left = toPct(sMin);
                    const width = Math.max(1.5, toPct(eMin) - left);
                    return (
                        <div
                            key={ev.id}
                            className="absolute top-1.5 bottom-1.5 z-20 px-1 text-[9.5px] font-semibold text-white truncate flex items-center pointer-events-none"
                            style={{ left: `${left}%`, width: `${width}%`, backgroundColor: ev.color }}
                            title={`${ev.title} (${pad2(s.getHours())}:${pad2(s.getMinutes())} – ${pad2(e.getHours())}:${pad2(e.getMinutes())})`}
                        >
                            {ev.title}
                        </div>
                    );
                })}
            </div>
        </div>
    );

    return (
        <div className="flex flex-col gap-2">
            <div className="text-[11px] text-[var(--cal-text-muted)] flex items-center justify-between flex-wrap gap-2">
                <span>
                    Nhấp vào ô trống trên dòng bất kỳ để chọn nhanh khung giờ &amp; VMR rảnh ngày{' '}
                    <strong className="text-[var(--cal-text)]">{dateKey}</strong>.
                </span>
                <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-2.5 bg-[var(--cal-selection-bg)] border border-[var(--cal-selection-border)] inline-block" />
                        Khung giờ đang chọn
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <span className="w-3 h-2.5 bg-sky-600 inline-block" />
                        Đã có lịch
                    </span>
                </div>
            </div>

            <div className="border border-[var(--cal-border)] bg-[var(--cal-cell)] overflow-x-auto">
                <div className="min-w-[620px]">
                    {/* Hour Header */}
                    <div className="flex border-b border-[var(--cal-border)] bg-[var(--cal-surface)]">
                        <div className="w-44 shrink-0 px-2 py-1.5 border-r border-[var(--cal-border)] text-[10px] font-bold uppercase text-[var(--cal-text-muted)]">
                            Tài nguyên Pexip
                        </div>
                        <div className="flex-1 flex">
                            {TIMELINE_HOURS.map((h) => (
                                <div
                                    key={h}
                                    className="flex-1 py-1.5 text-center text-[10px] font-mono tabular-nums text-[var(--cal-text-dim)] border-r border-[var(--cal-hour-line)] last:border-r-0"
                                >
                                    {pad2(h)}
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Static VMRs Section */}
                    <div className="px-2 py-1 bg-[var(--cal-cell-muted)] border-b border-[var(--cal-border)] text-[10px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)]">
                        Static VMRs
                    </div>
                    {staticVmrs.map((v) =>
                        renderTrack(
                            v.name,
                            v.alias,
                            v.color,
                            selectedVmrId === v.id,
                            dayEvents.filter((ev) => ev.vmrId === v.id),
                            v.id
                        )
                    )}

                    {/* Endpoints Section */}
                    <div className="px-2 py-1 bg-[var(--cal-cell-muted)] border-b border-[var(--cal-border)] text-[10px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)]">
                        Hardware Endpoints / Điểm cầu
                    </div>
                    {endpoints.map((ep) =>
                        renderTrack(
                            ep.name,
                            ep.address,
                            ep.color,
                            selectedEndpointIds.includes(ep.id),
                            dayEvents.filter((ev) => ev.endpointIds.includes(ep.id))
                        )
                    )}
                </div>
            </div>
        </div>
    );
};
