import { memo, useMemo, type CSSProperties, type FC } from 'react';
import type { SseEventRecord } from '../../types/pexip';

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

    return (
        <div
            style={{
                ...styles.sseItem,
                borderColor: isSyncBegin
                    ? 'var(--badge-amber-border)'
                    : isSyncEnd
                        ? 'var(--badge-emerald-border)'
                        : 'var(--border-subtle)',
                backgroundColor: isSyncBegin
                    ? 'var(--badge-amber-bg)'
                    : isSyncEnd
                        ? 'var(--badge-emerald-bg)'
                        : 'var(--surface-code)',
            }}
        >
            <div style={styles.eventHeader}>
                <b
                    style={{
                        fontSize: 11.5,
                        color: isSyncBegin
                            ? 'var(--badge-amber-text)'
                            : isSyncEnd
                                ? 'var(--badge-emerald-text)'
                                : 'var(--text-accent)',
                    }}
                >
                    {isSyncBegin ? '▶ ' : isSyncEnd ? '■ ' : ''}
                    {ev.event}
                </b>
                <span className="ops-mono ops-tabular" style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>
                    {ev.time}
                </span>
            </div>
            {formattedData !== null && (
                <pre className="ops-mono" style={styles.eventJson}>
                    {formattedData}
                </pre>
            )}
        </div>
    );
});

const styles: Record<string, CSSProperties> = {
    sseItem: {
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-md)',
        padding: '8px 9px',
        marginBottom: 7,
    },
    eventHeader: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
    },
    eventJson: {
        margin: '6px 0 0 0',
        fontSize: 11,
        color: 'var(--text-secondary)',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
        lineHeight: 1.4,
    },
};
