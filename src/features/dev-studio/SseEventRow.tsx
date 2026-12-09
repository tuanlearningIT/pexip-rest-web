import { memo, useMemo, type FC } from 'react';
import type { SseEventRecord } from '@/types/pexip';

interface SseEventRowProps {
    event: SseEventRecord;
}

/**
 * Memoized SSE event row: tránh gọi lại JSON.stringify(ev.data, null, 2)
 * cho toàn bộ 80 sự kiện cũ mỗi khi có 1 gói SSE mới đến.
 */
export const SseEventRow: FC<SseEventRowProps> = memo(({ event: ev }) => {
    const isSyncBegin = ev.event === 'participant_sync_begin';
    const isSyncEnd = ev.event === 'participant_sync_end';
    const formattedData = useMemo(
        () => (ev.data !== null ? JSON.stringify(ev.data, null, 2) : null),
        [ev.data]
    );

    const cardToneClass = isSyncBegin
        ? 'border-[var(--badge-amber-border)] bg-[var(--badge-amber-bg)]'
        : isSyncEnd
            ? 'border-[var(--badge-emerald-border)] bg-[var(--badge-emerald-bg)]'
            : 'border-[var(--border-subtle)] bg-[var(--surface-code)]';

    const titleToneClass = isSyncBegin
        ? 'text-[var(--badge-amber-text)]'
        : isSyncEnd
            ? 'text-[var(--badge-emerald-text)]'
            : 'text-[var(--text-accent)]';

    return (
        <div className={`border px-[9px] py-2 mb-[7px] ${cardToneClass}`}>
            <div className="flex justify-between items-center gap-2">
                <b className={`text-[11.5px] ${titleToneClass}`}>
                    {isSyncBegin ? '▶ ' : isSyncEnd ? '■ ' : ''}
                    {ev.event}
                </b>
                <span className="ops-mono ops-tabular text-[10.5px] text-[var(--text-dim)]">
                    {ev.time}
                </span>
            </div>
            {formattedData !== null && (
                <pre className="ops-mono mt-1.5 mb-0 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap break-all leading-[1.4]">
                    {formattedData}
                </pre>
            )}
        </div>
    );
});
