import type { PexipMeetingEvent, RecurrenceRule } from '@/types/pexipCalendar';
import { addDays, parseDateKey, startOfDay, toDateKey } from './dateGrid';

const MAX_OCCURRENCES_PER_SERIES = 366;

export function describeRecurrence(rule: RecurrenceRule): string {
    switch (rule.frequency) {
        case 'none':
            return 'Không lặp lại';
        case 'daily':
            return rule.interval > 1 ? `Mỗi ${rule.interval} ngày` : 'Hàng ngày';
        case 'weekdays':
            return 'Các ngày trong tuần (T2 – T6)';
        case 'weekly':
            return rule.interval > 1 ? `Mỗi ${rule.interval} tuần` : 'Hàng tuần';
        case 'monthly':
            return rule.interval > 1 ? `Mỗi ${rule.interval} tháng` : 'Hàng tháng';
        case 'custom': {
            const days = rule.byWeekDays?.length
                ? ` (${rule.byWeekDays.map((d) => ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d]).join(', ')})`
                : '';
            return `Tùy chỉnh · mỗi ${Math.max(1, rule.interval)} tuần${days}`;
        }
    }
}

function makeOccurrence(
    base: PexipMeetingEvent,
    startMs: number,
    durationMs: number
): PexipMeetingEvent {
    const occDateKey = toDateKey(new Date(startMs));
    return {
        ...base,
        id: `${base.id}__${occDateKey}`,
        seriesId: base.id,
        occurrenceDate: occDateKey,
        startAt: startMs,
        endAt: startMs + durationMs,
    };
}

/**
 * Expand base events (including recurring rules) into concrete instances intersecting [rangeStartMs, rangeEndMs].
 */
export function expandEventsInRange(
    events: readonly PexipMeetingEvent[],
    rangeStartMs: number,
    rangeEndMs: number
): PexipMeetingEvent[] {
    const result: PexipMeetingEvent[] = [];

    for (const ev of events) {
        const freq = ev.recurrence?.frequency ?? 'none';
        if (freq === 'none') {
            if (ev.endAt >= rangeStartMs && ev.startAt <= rangeEndMs) {
                result.push(ev);
            }
            continue;
        }

        const durationMs = Math.max(15 * 60_000, ev.endAt - ev.startAt);
        const interval = Math.max(1, ev.recurrence.interval || 1);
        const excluded = new Set(ev.excludedDates ?? []);
        const untilMs = ev.recurrence.until
            ? parseDateKey(ev.recurrence.until).getTime() + 86_400_000 - 1
            : Number.POSITIVE_INFINITY;
        const maxCount = ev.recurrence.count ?? MAX_OCCURRENCES_PER_SERIES;

        const baseStart = new Date(ev.startAt);
        const hours = baseStart.getHours();
        const mins = baseStart.getMinutes();

        let emittedCount = 0;

        if (freq === 'daily') {
            let cursor = startOfDay(baseStart);
            for (let step = 0; step < MAX_OCCURRENCES_PER_SERIES && emittedCount < maxCount; step += 1) {
                const occStart = new Date(
                    cursor.getFullYear(),
                    cursor.getMonth(),
                    cursor.getDate(),
                    hours,
                    mins,
                    0,
                    0
                ).getTime();
                if (occStart > untilMs || occStart > rangeEndMs) break;
                const occKey = toDateKey(cursor);
                if (!excluded.has(occKey)) {
                    emittedCount += 1;
                    if (occStart + durationMs >= rangeStartMs && occStart <= rangeEndMs) {
                        result.push(makeOccurrence(ev, occStart, durationMs));
                    }
                }
                cursor = addDays(cursor, interval);
            }
            continue;
        }

        if (freq === 'weekdays') {
            let cursor = startOfDay(baseStart);
            for (let step = 0; step < MAX_OCCURRENCES_PER_SERIES * 2 && emittedCount < maxCount; step += 1) {
                const dow = cursor.getDay();
                if (dow >= 1 && dow <= 5) {
                    const occStart = new Date(
                        cursor.getFullYear(),
                        cursor.getMonth(),
                        cursor.getDate(),
                        hours,
                        mins,
                        0,
                        0
                    ).getTime();
                    if (occStart > untilMs || occStart > rangeEndMs) break;
                    const occKey = toDateKey(cursor);
                    if (!excluded.has(occKey)) {
                        emittedCount += 1;
                        if (occStart + durationMs >= rangeStartMs && occStart <= rangeEndMs) {
                            result.push(makeOccurrence(ev, occStart, durationMs));
                        }
                    }
                }
                cursor = addDays(cursor, 1);
            }
            continue;
        }

        if (freq === 'weekly' || freq === 'custom') {
            const targetDays =
                ev.recurrence.byWeekDays && ev.recurrence.byWeekDays.length > 0
                    ? [...ev.recurrence.byWeekDays].sort((a, b) => a - b)
                    : [baseStart.getDay()];
            const baseWeekStart = addDays(startOfDay(baseStart), -baseStart.getDay());
            for (let w = 0; w < 120 && emittedCount < maxCount; w += 1) {
                const weekOrigin = addDays(baseWeekStart, w * interval * 7);
                if (weekOrigin.getTime() > untilMs || weekOrigin.getTime() > rangeEndMs + 7 * 86_400_000) {
                    break;
                }
                for (const dow of targetDays) {
                    const day = addDays(weekOrigin, dow);
                    const occStart = new Date(
                        day.getFullYear(),
                        day.getMonth(),
                        day.getDate(),
                        hours,
                        mins,
                        0,
                        0
                    ).getTime();
                    if (occStart < ev.startAt) continue;
                    if (occStart > untilMs || occStart > rangeEndMs) break;
                    const occKey = toDateKey(day);
                    if (!excluded.has(occKey)) {
                        emittedCount += 1;
                        if (occStart + durationMs >= rangeStartMs && occStart <= rangeEndMs) {
                            result.push(makeOccurrence(ev, occStart, durationMs));
                        }
                    }
                    if (emittedCount >= maxCount) break;
                }
            }
            continue;
        }

        if (freq === 'monthly') {
            const targetDom = baseStart.getDate();
            for (let m = 0; m < 60 && emittedCount < maxCount; m += 1) {
                const year = baseStart.getFullYear() + Math.floor((baseStart.getMonth() + m * interval) / 12);
                const month = (baseStart.getMonth() + m * interval) % 12;
                const lastDom = new Date(year, month + 1, 0).getDate();
                const dayNum = Math.min(targetDom, lastDom);
                const occDate = new Date(year, month, dayNum, hours, mins, 0, 0);
                const occStart = occDate.getTime();
                if (occStart > untilMs || occStart > rangeEndMs) break;
                const occKey = toDateKey(occDate);
                if (!excluded.has(occKey)) {
                    emittedCount += 1;
                    if (occStart + durationMs >= rangeStartMs && occStart <= rangeEndMs) {
                        result.push(makeOccurrence(ev, occStart, durationMs));
                    }
                }
            }
        }
    }

    return result.sort((a, b) => a.startAt - b.startAt || b.endAt - a.endAt);
}
