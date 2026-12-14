import type { FC } from 'react';

interface MeetingBasicInfoSectionProps {
    title: string;
    onTitleChange: (val: string) => void;
    dateKey: string;
    onDateKeyChange: (val: string) => void;
    endDateKey: string;
    onEndDateKeyChange: (val: string) => void;
    startTime: string;
    onStartTimeChange: (val: string) => void;
    endTime: string;
    onEndTimeChange: (val: string) => void;
    allDay: boolean;
    onAllDayChange: (val: boolean) => void;
    host: string;
    onHostChange: (val: string) => void;
    participantsText: string;
    onParticipantsTextChange: (val: string) => void;
    timezone: string;
    onTimezoneChange: (val: string) => void;
}

export const MeetingBasicInfoSection: FC<MeetingBasicInfoSectionProps> = ({
    title,
    onTitleChange,
    dateKey,
    onDateKeyChange,
    endDateKey,
    onEndDateKeyChange,
    startTime,
    onStartTimeChange,
    endTime,
    onEndTimeChange,
    allDay,
    onAllDayChange,
    host,
    onHostChange,
    participantsText,
    onParticipantsTextChange,
    timezone,
    onTimezoneChange,
}) => (
    <div className="flex flex-col gap-2.5">
        <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="Thêm tiêu đề cuộc họp Pexip..."
            aria-label="Tiêu đề cuộc họp"
            autoFocus
            className="h-10 px-3 text-sm font-bold bg-[var(--cal-cell)] border border-[var(--cal-border)] focus:border-[var(--cal-accent-bg)] text-[var(--cal-text)] outline-none"
        />

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--cal-text-muted)]">
                    {allDay ? 'Từ ngày' : 'Ngày họp'}
                </span>
                <input
                    type="date"
                    value={dateKey}
                    onChange={(e) => onDateKeyChange(e.target.value)}
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                />
            </label>
            {allDay && (
                <label className="flex flex-col gap-1">
                    <span className="font-semibold text-[var(--cal-text-muted)]">Đến ngày</span>
                    <input
                        type="date"
                        value={endDateKey < dateKey ? dateKey : endDateKey}
                        min={dateKey}
                        onChange={(e) => onEndDateKeyChange(e.target.value)}
                        className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                    />
                </label>
            )}
            {!allDay && (
                <>
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-muted)]">Bắt đầu</span>
                        <input
                            type="time"
                            value={startTime}
                            onChange={(e) => onStartTimeChange(e.target.value)}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] tabular-nums"
                        />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="font-semibold text-[var(--cal-text-muted)]">Kết thúc</span>
                        <input
                            type="time"
                            value={endTime}
                            onChange={(e) => onEndTimeChange(e.target.value)}
                            className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)] tabular-nums"
                        />
                    </label>
                </>
            )}
            <label className="flex items-center gap-2 h-8 text-[var(--cal-text-secondary)] cursor-pointer">
                <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => onAllDayChange(e.target.checked)}
                />
                <span>Cả ngày (All day)</span>
            </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--cal-text-muted)]">Chủ trì (Host)</span>
                <input
                    value={host}
                    onChange={(e) => onHostChange(e.target.value)}
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                />
            </label>
            <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--cal-text-muted)]">Thành phần tham dự</span>
                <input
                    value={participantsText}
                    onChange={(e) => onParticipantsTextChange(e.target.value)}
                    placeholder="Ngăn cách bằng dấu phẩy..."
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                />
            </label>
            <label className="flex flex-col gap-1">
                <span className="font-semibold text-[var(--cal-text-muted)]">Múi giờ</span>
                <select
                    value={timezone}
                    onChange={(e) => onTimezoneChange(e.target.value)}
                    className="h-8 px-2 bg-[var(--cal-cell)] border border-[var(--cal-border)] text-[var(--cal-text)]"
                >
                    <option value="Asia/Ho_Chi_Minh">Asia/Ho_Chi_Minh (GMT+7)</option>
                    <option value="Asia/Singapore">Asia/Singapore (GMT+8)</option>
                    <option value="UTC">UTC (GMT+0)</option>
                    <option value="Europe/Oslo">Europe/Oslo</option>
                </select>
            </label>
        </div>
    </div>
);
