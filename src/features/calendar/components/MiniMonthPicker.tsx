import { useEffect, useMemo, useState, type FC } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
    addDays,
    addMonths,
    DAY_NAMES_MINI_MON,
    DAY_NAMES_MINI_SUN,
    getMonthMatrix,
    isSameDay,
    MONTH_NAMES_SHORT,
    startOfDay,
    toDateKey,
} from '@/utils/dateGrid';

interface MiniMonthPickerProps {
    anchorDate: Date;
    activeDateKeys: ReadonlySet<string>;
    weekStartsOn: 0 | 1;
    onSelectDate: (date: Date) => void;
    onSelectRange: (dates: Date[]) => void;
}

export const MiniMonthPicker: FC<MiniMonthPickerProps> = ({
    anchorDate,
    activeDateKeys,
    weekStartsOn,
    onSelectDate,
    onSelectRange,
}) => {
    const [displayMonth, setDisplayMonth] = useState<Date>(
        () => new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1)
    );
    const [dragStart, setDragStart] = useState<Date | null>(null);
    const [dragCurrent, setDragCurrent] = useState<Date | null>(null);

    const cells = useMemo(
        () => getMonthMatrix(displayMonth.getFullYear(), displayMonth.getMonth(), weekStartsOn),
        [displayMonth, weekStartsOn]
    );

    const headers = weekStartsOn === 1 ? DAY_NAMES_MINI_MON : DAY_NAMES_MINI_SUN;

    const dragRangeSet = useMemo(() => {
        if (!dragStart || !dragCurrent) return null;
        const a = startOfDay(dragStart).getTime();
        const b = startOfDay(dragCurrent).getTime();
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        const set = new Set<string>();
        let cur = new Date(lo);
        let guard = 0;
        while (cur.getTime() <= hi && guard < 14) {
            set.add(toDateKey(cur));
            cur = addDays(cur, 1);
            guard += 1;
        }
        return set;
    }, [dragCurrent, dragStart]);

    useEffect(() => {
        if (!dragStart) return;
        const onMouseUp = () => {
            if (dragStart && dragCurrent && !isSameDay(dragStart, dragCurrent)) {
                const a = startOfDay(dragStart).getTime();
                const b = startOfDay(dragCurrent).getTime();
                const lo = Math.min(a, b);
                const hi = Math.max(a, b);
                const dates: Date[] = [];
                let cur = new Date(lo);
                while (cur.getTime() <= hi && dates.length < 14) {
                    dates.push(cur);
                    cur = addDays(cur, 1);
                }
                onSelectRange(dates);
            } else if (dragStart) {
                onSelectDate(dragStart);
            }
            setDragStart(null);
            setDragCurrent(null);
        };
        window.addEventListener('mouseup', onMouseUp);
        return () => window.removeEventListener('mouseup', onMouseUp);
    }, [dragCurrent, dragStart, onSelectDate, onSelectRange]);

    return (
        <div className="px-2.5 py-2 border-b border-[var(--cal-border)] select-none">
            <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-bold text-[var(--cal-text)]">
                    {MONTH_NAMES_SHORT[displayMonth.getMonth()]} {displayMonth.getFullYear()}
                </span>
                <div className="inline-flex items-center gap-0.5">
                    <button
                        type="button"
                        onClick={() => setDisplayMonth((d) => addMonths(d, -1))}
                        className="w-6 h-6 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        title="Tháng trước"
                    >
                        <ChevronLeft size={13} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setDisplayMonth((d) => addMonths(d, 1))}
                        className="w-6 h-6 p-0 inline-flex items-center justify-center border-0 bg-transparent text-[var(--cal-text-muted)] hover:bg-[var(--cal-hover)] cursor-pointer"
                        title="Tháng sau"
                    >
                        <ChevronRight size={13} />
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-7 text-center mb-0.5">
                {headers.map((h, i) => (
                    <span key={i} className="text-[10px] font-semibold text-[var(--cal-text-dim)] py-0.5">
                        {h}
                    </span>
                ))}
            </div>

            <div className="grid grid-cols-7 gap-y-0.5 text-center">
                {cells.map((cell) => {
                    const inDrag = dragRangeSet?.has(cell.dateKey) ?? false;
                    const inActive = activeDateKeys.has(cell.dateKey);
                    return (
                        <button
                            key={cell.dateKey}
                            type="button"
                            onMouseDown={(e) => {
                                e.preventDefault();
                                setDragStart(cell.date);
                                setDragCurrent(cell.date);
                            }}
                            onMouseEnter={() => {
                                if (dragStart) setDragCurrent(cell.date);
                            }}
                            className={`h-6 w-full text-[11px] tabular-nums border-0 cursor-pointer flex items-center justify-center ${
                                cell.isToday
                                    ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] font-bold cal-round'
                                    : inDrag || inActive
                                        ? 'bg-[var(--cal-selection-bg)] text-[var(--cal-text)] font-semibold'
                                        : cell.isCurrentMonth
                                            ? 'bg-transparent text-[var(--cal-text-secondary)] hover:bg-[var(--cal-hover)]'
                                            : 'bg-transparent text-[var(--cal-text-dim)] opacity-60 hover:bg-[var(--cal-hover)]'
                            }`}
                            title="Nhấp để chọn ngày · Kéo chọn nhiều ngày liên tiếp"
                        >
                            {cell.dayNumber}
                        </button>
                    );
                })}
            </div>
        </div>
    );
};
