import type { CalendarDayCell, CalendarViewMode } from '@/types/pexipCalendar';

export const MS_PER_MINUTE = 60_000;
export const MS_PER_HOUR = 3_600_000;
export const MS_PER_DAY = 86_400_000;

export const DAY_NAMES_SHORT_SUN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
export const DAY_NAMES_SHORT_MON = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'] as const;
export const DAY_NAMES_MINI_SUN = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
export const DAY_NAMES_MINI_MON = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export const MONTH_NAMES_FULL = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
] as const;

export const MONTH_NAMES_SHORT = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
] as const;

export function pad2(n: number): string {
    return String(Math.floor(n)).padStart(2, '0');
}

export function toDateKey(date: Date): string {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateKey(dateKey: string): Date {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function startOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

export function endOfDay(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

export function isSameDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

export function isToday(date: Date): boolean {
    return isSameDay(date, new Date());
}

export function addDays(date: Date, days: number): Date {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + days);
    return d;
}

export function addMonths(date: Date, months: number): Date {
    return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

export function startOfWeek(date: Date, weekStartsOn: 0 | 1): Date {
    const d = startOfDay(date);
    const day = d.getDay();
    const diff = (day - weekStartsOn + 7) % 7;
    return addDays(d, -diff);
}

export function getMonthMatrix(
    year: number,
    month: number,
    weekStartsOn: 0 | 1 = 0
): CalendarDayCell[] {
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = (firstOfMonth.getDay() - weekStartsOn + 7) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

    const today = new Date();
    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < totalCells; i += 1) {
        const d = new Date(year, month, 1 - startOffset + i);
        const dow = d.getDay();
        cells.push({
            date: d,
            dateKey: toDateKey(d),
            dayNumber: d.getDate(),
            isCurrentMonth: d.getMonth() === month,
            isToday: isSameDay(d, today),
            isWeekend: dow === 0 || dow === 6,
        });
    }
    return cells;
}

export function getTimeGridDates(
    anchorDate: Date,
    viewMode: CalendarViewMode,
    weekStartsOn: 0 | 1,
    showWeekends: boolean,
    customDates: Date[] | null
): Date[] {
    if (customDates && customDates.length > 0) {
        return customDates;
    }
    if (viewMode === 'day') {
        return [startOfDay(anchorDate)];
    }
    if (viewMode === 'fourDays') {
        const start = startOfDay(anchorDate);
        return Array.from({ length: 4 }, (_, i) => addDays(start, i));
    }
    // Week view
    const ws = startOfWeek(anchorDate, weekStartsOn);
    const all = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    return showWeekends ? all : all.filter((d) => d.getDay() !== 0 && d.getDay() !== 6);
}

export function getViewRangeBounds(
    anchorDate: Date,
    viewMode: CalendarViewMode,
    weekStartsOn: 0 | 1,
    customDates: Date[] | null
): { startMs: number; endMs: number } {
    if (customDates && customDates.length > 0) {
        return {
            startMs: startOfDay(customDates[0]).getTime(),
            endMs: endOfDay(customDates[customDates.length - 1]).getTime(),
        };
    }
    if (viewMode === 'day') {
        return { startMs: startOfDay(anchorDate).getTime(), endMs: endOfDay(anchorDate).getTime() };
    }
    if (viewMode === 'fourDays') {
        const s = startOfDay(anchorDate);
        return { startMs: s.getTime(), endMs: endOfDay(addDays(s, 3)).getTime() };
    }
    if (viewMode === 'week') {
        const ws = startOfWeek(anchorDate, weekStartsOn);
        return { startMs: ws.getTime(), endMs: endOfDay(addDays(ws, 6)).getTime() };
    }
    if (viewMode === 'month') {
        const cells = getMonthMatrix(anchorDate.getFullYear(), anchorDate.getMonth(), weekStartsOn);
        return {
            startMs: startOfDay(cells[0].date).getTime(),
            endMs: endOfDay(cells[cells.length - 1].date).getTime(),
        };
    }
    if (viewMode === 'year') {
        return {
            startMs: new Date(anchorDate.getFullYear(), 0, 1, 0, 0, 0, 0).getTime(),
            endMs: new Date(anchorDate.getFullYear(), 11, 31, 23, 59, 59, 999).getTime(),
        };
    }
    // Schedule (Agenda): 60 days window starting from anchorDate - 7 days
    const s = startOfDay(addDays(anchorDate, -7));
    return { startMs: s.getTime(), endMs: endOfDay(addDays(s, 90)).getTime() };
}

export function formatHeaderRangeTitle(
    anchorDate: Date,
    viewMode: CalendarViewMode,
    weekStartsOn: 0 | 1,
    customDates: Date[] | null
): string {
    if (customDates && customDates.length > 1) {
        const first = customDates[0];
        const last = customDates[customDates.length - 1];
        if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
            return `${MONTH_NAMES_SHORT[first.getMonth()]} ${first.getDate()} – ${last.getDate()}, ${first.getFullYear()}`;
        }
        return `${MONTH_NAMES_SHORT[first.getMonth()]} ${first.getDate()} – ${MONTH_NAMES_SHORT[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;
    }
    if (viewMode === 'day') {
        return `${MONTH_NAMES_FULL[anchorDate.getMonth()]} ${anchorDate.getDate()}, ${anchorDate.getFullYear()}`;
    }
    if (viewMode === 'year') {
        return String(anchorDate.getFullYear());
    }
    if (viewMode === 'month' || viewMode === 'schedule') {
        return `${MONTH_NAMES_FULL[anchorDate.getMonth()]} ${anchorDate.getFullYear()}`;
    }
    // Week or 4 Days
    const start = viewMode === 'week' ? startOfWeek(anchorDate, weekStartsOn) : startOfDay(anchorDate);
    const end = addDays(start, viewMode === 'week' ? 6 : 3);
    if (start.getMonth() === end.getMonth()) {
        return `${MONTH_NAMES_FULL[start.getMonth()]} ${start.getFullYear()}`;
    }
    if (start.getFullYear() === end.getFullYear()) {
        return `${MONTH_NAMES_SHORT[start.getMonth()]} – ${MONTH_NAMES_SHORT[end.getMonth()]} ${start.getFullYear()}`;
    }
    return `${MONTH_NAMES_SHORT[start.getMonth()]} ${start.getFullYear()} – ${MONTH_NAMES_SHORT[end.getMonth()]} ${end.getFullYear()}`;
}

export function formatTimeLabel(dateOrMs: Date | number, use24Hour: boolean): string {
    const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
    const h = d.getHours();
    const m = d.getMinutes();
    if (use24Hour) {
        return `${pad2(h)}:${pad2(m)}`;
    }
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${pad2(m)} ${suffix}`;
}

export function formatHourLabel(hour: number, use24Hour: boolean): string {
    const h = ((hour % 24) + 24) % 24;
    if (use24Hour) return `${pad2(h)}:00`;
    if (h === 0) return '12 AM';
    if (h < 12) return `${h} AM`;
    if (h === 12) return '12 PM';
    return `${h - 12} PM`;
}

export function formatTimeInputValue(ms: number): string {
    const d = new Date(ms);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function combineDateAndTime(dateKey: string, hhmm: string): number {
    const [y, m, d] = dateKey.split('-').map(Number);
    const [hh, mm] = hhmm.split(':').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
}

export function getTimezoneOffsetHours(tz: string): number {
    try {
        const now = new Date();
        const utcStr = now.toLocaleString('en-US', { timeZone: 'UTC' });
        const tzStr = now.toLocaleString('en-US', { timeZone: tz });
        return Math.round((new Date(tzStr).getTime() - new Date(utcStr).getTime()) / MS_PER_HOUR);
    } catch {
        return 7;
    }
}

export function formatTimezoneGmtLabel(tz: string): string {
    const off = getTimezoneOffsetHours(tz);
    return `GMT${off >= 0 ? `+${off}` : off}`;
}
