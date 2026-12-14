import { useRef, useState, type FC } from 'react';
import { Save, Settings, X } from 'lucide-react';
import { useModalA11y } from '@/hooks/useModalA11y';
import type { CalendarSettings } from '@/types/pexipCalendar';

const TIMEZONES = [
    { value: 'Asia/Ho_Chi_Minh', label: 'Việt Nam (Asia/Ho_Chi_Minh · GMT+7)' },
    { value: 'Asia/Singapore', label: 'Singapore (GMT+8)' },
    { value: 'Asia/Tokyo', label: 'Tokyo (GMT+9)' },
    { value: 'UTC', label: 'UTC (GMT+0)' },
    { value: 'Europe/Oslo', label: 'Oslo / Pexip HQ (CET/CEST)' },
    { value: 'Europe/London', label: 'London (GMT/BST)' },
    { value: 'America/New_York', label: 'New York (EST/EDT)' },
] as const;

interface CalendarSettingsModalProps {
    settings: CalendarSettings;
    onSave: (patch: Partial<CalendarSettings>) => void;
    onClose: () => void;
}

export const CalendarSettingsModal: FC<CalendarSettingsModalProps> = ({
    settings,
    onSave,
    onClose,
}) => {
    const [draft, setDraft] = useState<CalendarSettings>(settings);
    const dialogRef = useRef<HTMLDivElement>(null);
    useModalA11y(dialogRef, onClose, true);

    return (
        <div
            className="fixed inset-0 z-[var(--z-modal)] bg-[var(--surface-overlay)] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Cấu hình Pexip Calendar"
            onClick={onClose}
        >
            <div
                ref={dialogRef}
                tabIndex={-1}
                className="w-full max-w-md bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-4 py-3 border-b border-[var(--cal-border)] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Settings size={15} className="text-[var(--cal-accent-bg)]" aria-hidden="true" />
                        <strong className="text-sm text-[var(--cal-text)]">
                            Cấu hình Pexip Calendar
                        </strong>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Đóng cấu hình lịch"
                        className="w-7 h-7 p-0 inline-flex items-center justify-center border border-[var(--cal-border)] bg-transparent text-[var(--cal-text-muted)] cursor-pointer"
                    >
                        <X size={14} aria-hidden="true" />
                    </button>
                </div>

                <div className="p-4 flex flex-col gap-3 text-xs">
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">
                            Múi giờ chính (Primary Timezone)
                        </span>
                        <select
                            value={draft.timezone}
                            onChange={(e) => setDraft({ ...draft, timezone: e.target.value })}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        >
                            {TIMEZONES.map((tz) => (
                                <option key={tz.value} value={tz.value}>
                                    {tz.label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-secondary)]">
                            Múi giờ phụ (hiển thị song song trên cột giờ)
                        </span>
                        <select
                            value={draft.secondaryTimezone}
                            onChange={(e) => setDraft({ ...draft, secondaryTimezone: e.target.value })}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                        >
                            <option value="">Không hiển thị múi giờ phụ</option>
                            {TIMEZONES.map((tz) => (
                                <option key={tz.value} value={tz.value}>
                                    {tz.label}
                                </option>
                            ))}
                        </select>
                    </label>

                    <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                Ngày bắt đầu tuần
                            </span>
                            <select
                                value={draft.weekStartsOn}
                                onChange={(e) =>
                                    setDraft({ ...draft, weekStartsOn: Number(e.target.value) as 0 | 1 })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                <option value={1}>Thứ 2 (Monday)</option>
                                <option value={0}>Chủ nhật (Sunday)</option>
                            </select>
                        </label>

                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                Định dạng giờ
                            </span>
                            <select
                                value={draft.use24Hour ? '24' : '12'}
                                onChange={(e) => setDraft({ ...draft, use24Hour: e.target.value === '24' })}
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                <option value="24">24 giờ (14:00)</option>
                                <option value="12">12 giờ (2:00 PM)</option>
                            </select>
                        </label>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                Mở phòng trước mặc định (Early Join)
                            </span>
                            <select
                                value={draft.defaultEarlyJoinMinutes}
                                onChange={(e) =>
                                    setDraft({
                                        ...draft,
                                        defaultEarlyJoinMinutes: Number(e.target.value) as CalendarSettings['defaultEarlyJoinMinutes'],
                                    })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                {[0, 5, 10, 15, 30].map((m) => (
                                    <option key={m} value={m}>
                                        {m === 0 ? 'Đúng giờ (0p)' : `Trước ${m} phút`}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="flex flex-col gap-1">
                            <span className="font-semibold text-[var(--cal-text-secondary)]">
                                Khoảng đệm giữa 2 cuộc họp (Buffer)
                            </span>
                            <select
                                value={draft.bufferMinutes}
                                onChange={(e) =>
                                    setDraft({
                                        ...draft,
                                        bufferMinutes: Number(e.target.value) as CalendarSettings['bufferMinutes'],
                                    })
                                }
                                className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                            >
                                {[0, 5, 10, 15, 30].map((m) => (
                                    <option key={m} value={m}>
                                        {m === 0 ? 'Không đệm (0p)' : `${m} phút`}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                </div>

                <div className="px-4 py-3 border-t border-[var(--cal-border)] flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="h-8 px-3 border border-[var(--cal-border)] bg-transparent text-xs text-[var(--cal-text-secondary)] cursor-pointer"
                    >
                        Hủy
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            onSave(draft);
                            onClose();
                        }}
                        className="h-8 px-3 inline-flex items-center gap-1.5 bg-[var(--cal-accent-bg)] text-[var(--cal-accent-fg)] border-0 text-xs font-bold cursor-pointer"
                    >
                        <Save size={12} /> Lưu cấu hình
                    </button>
                </div>
            </div>
        </div>
    );
};
