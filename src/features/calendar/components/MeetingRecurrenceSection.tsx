import type { FC } from 'react';
import { Repeat } from 'lucide-react';
import type { RecurrenceFrequency } from '@/types/pexipCalendar';

const WEEKDAY_LABELS = [
    { idx: 1, label: 'T2' },
    { idx: 2, label: 'T3' },
    { idx: 3, label: 'T4' },
    { idx: 4, label: 'T5' },
    { idx: 5, label: 'T6' },
    { idx: 6, label: 'T7' },
    { idx: 0, label: 'CN' },
] as const;

interface MeetingRecurrenceSectionProps {
    recFreq: RecurrenceFrequency;
    onRecFreqChange: (val: RecurrenceFrequency) => void;
    recInterval: number;
    onRecIntervalChange: (val: number) => void;
    recUntil: string;
    onRecUntilChange: (val: string) => void;
    recWeekDays: number[];
    onToggleWeekDay: (idx: number) => void;
    description: string;
    onDescriptionChange: (val: string) => void;
}

export const MeetingRecurrenceSection: FC<MeetingRecurrenceSectionProps> = ({
    recFreq,
    onRecFreqChange,
    recInterval,
    onRecIntervalChange,
    recUntil,
    onRecUntilChange,
    recWeekDays,
    onToggleWeekDay,
    description,
    onDescriptionChange,
}) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-2.5 bg-[var(--cal-cell-muted)] border border-[var(--cal-border)] flex flex-col gap-2">
            <span className="font-bold text-[var(--cal-text)] inline-flex items-center gap-1.5">
                <Repeat size={12} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                Lặp lại (Recurrence)
            </span>
            <select
                value={recFreq}
                onChange={(e) => onRecFreqChange(e.target.value as RecurrenceFrequency)}
                aria-label="Tần suất lặp lại"
                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
            >
                <option value="none">Không lặp lại</option>
                <option value="daily">Daily (Hàng ngày)</option>
                <option value="weekdays">Weekdays (Thứ 2 – Thứ 6)</option>
                <option value="weekly">Weekly (Hàng tuần)</option>
                <option value="monthly">Monthly (Hàng tháng)</option>
                <option value="custom">Custom Recurrence...</option>
            </select>
            {recFreq !== 'none' && (
                <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--cal-text-muted)]">Chu kỳ:</span>
                        <input
                            type="number"
                            min={1}
                            max={12}
                            value={recInterval}
                            onChange={(e) => onRecIntervalChange(Number(e.target.value) || 1)}
                            aria-label="Chu kỳ lặp lại"
                            className="w-16 h-7 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                        <span className="text-[11px] text-[var(--cal-text-muted)]">Đến ngày:</span>
                        <input
                            type="date"
                            value={recUntil}
                            onChange={(e) => onRecUntilChange(e.target.value)}
                            aria-label="Ngày kết thúc lặp lại"
                            className="flex-1 h-7 px-1.5 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        />
                    </div>
                    {recFreq === 'custom' && (
                        <div className="flex items-center gap-1 flex-wrap">
                            {WEEKDAY_LABELS.map((wd) => {
                                const active = recWeekDays.includes(wd.idx);
                                return (
                                    <button
                                        key={wd.idx}
                                        type="button"
                                        onClick={() => onToggleWeekDay(wd.idx)}
                                        className={`w-7 h-6 text-[10.5px] font-bold border cursor-pointer ${
                                            active
                                                ? 'bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-transparent'
                                                : 'bg-[var(--cal-cell)] text-[var(--cal-text-muted)] border-[var(--cal-border)]'
                                        }`}
                                    >
                                        {wd.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>

        <label className="flex flex-col gap-1">
            <span className="font-semibold text-[var(--cal-text-muted)]">
                Mô tả / Chương trình nghị sự
            </span>
            <textarea
                rows={4}
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                placeholder="Ghi chú nội dung cuộc họp, hướng dẫn điểm cầu..."
                className="flex-1 p-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] resize-none outline-none"
            />
        </label>
    </div>
);
