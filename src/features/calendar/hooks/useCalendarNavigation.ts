import { useCallback, useState } from 'react';
import type { CalendarViewMode } from '@/types/pexipCalendar';
import { addDays, addMonths, startOfDay } from '@/utils/dateGrid';

export function useCalendarNavigation(initialMode: CalendarViewMode = 'week') {
    const [anchorDate, setAnchorDate] = useState<Date>(() => startOfDay(new Date()));
    const [viewMode, setViewModeState] = useState<CalendarViewMode>(initialMode);
    const [customRangeDates, setCustomRangeDates] = useState<Date[] | null>(null);

    const setViewMode = useCallback((mode: CalendarViewMode) => {
        setCustomRangeDates(null);
        setViewModeState(mode);
    }, []);

    const goToToday = useCallback(() => {
        setCustomRangeDates(null);
        setAnchorDate(startOfDay(new Date()));
    }, []);

    const jumpToDate = useCallback((date: Date, switchToDay = false) => {
        setCustomRangeDates(null);
        setAnchorDate(startOfDay(date));
        if (switchToDay) {
            setViewModeState('day');
        }
    }, []);

    const selectCustomRange = useCallback((dates: Date[]) => {
        if (dates.length <= 1) {
            if (dates[0]) {
                setCustomRangeDates(null);
                setAnchorDate(startOfDay(dates[0]));
            }
            return;
        }
        const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
        setAnchorDate(startOfDay(sorted[0]));
        setCustomRangeDates(sorted.map(startOfDay));
        if (viewMode === 'month' || viewMode === 'year' || viewMode === 'schedule') {
            setViewModeState('week');
        }
    }, [viewMode]);

    const nextPeriod = useCallback(() => {
        if (customRangeDates && customRangeDates.length > 0) {
            const len = customRangeDates.length;
            const shifted = customRangeDates.map((d) => addDays(d, len));
            setCustomRangeDates(shifted);
            setAnchorDate(shifted[0]);
            return;
        }
        setAnchorDate((prev) => {
            switch (viewMode) {
                case 'day':
                    return addDays(prev, 1);
                case 'fourDays':
                    return addDays(prev, 4);
                case 'week':
                    return addDays(prev, 7);
                case 'month':
                case 'schedule':
                    return addMonths(prev, 1);
                case 'year':
                    return new Date(prev.getFullYear() + 1, prev.getMonth(), 1);
            }
        });
    }, [customRangeDates, viewMode]);

    const prevPeriod = useCallback(() => {
        if (customRangeDates && customRangeDates.length > 0) {
            const len = customRangeDates.length;
            const shifted = customRangeDates.map((d) => addDays(d, -len));
            setCustomRangeDates(shifted);
            setAnchorDate(shifted[0]);
            return;
        }
        setAnchorDate((prev) => {
            switch (viewMode) {
                case 'day':
                    return addDays(prev, -1);
                case 'fourDays':
                    return addDays(prev, -4);
                case 'week':
                    return addDays(prev, -7);
                case 'month':
                case 'schedule':
                    return addMonths(prev, -1);
                case 'year':
                    return new Date(prev.getFullYear() - 1, prev.getMonth(), 1);
            }
        });
    }, [customRangeDates, viewMode]);

    return {
        anchorDate,
        viewMode,
        customRangeDates,
        setViewMode,
        goToToday,
        jumpToDate,
        selectCustomRange,
        nextPeriod,
        prevPeriod,
    };
}
