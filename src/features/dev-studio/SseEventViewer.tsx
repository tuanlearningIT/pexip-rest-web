import { memo, useMemo, useState, type CSSProperties, type FC } from 'react';
import { Radio, Trash2 } from 'lucide-react';
import type { SseEventRecord } from '../../types/pexip';
import { SseEventRow } from './SseEventRow';

interface SseEventViewerProps {
    events: SseEventRecord[];
    onClear: () => void;
}

type SseFilterKey = 'all' | 'participant' | 'layout' | 'stage' | 'other';

function classifySseEvent(eventName: string): Exclude<SseFilterKey, 'all'> {
    if (eventName.startsWith('participant_')) return 'participant';
    if (eventName === 'layout' || eventName === 'conference_update') return 'layout';
    if (eventName === 'stage') return 'stage';
    return 'other';
}

const FILTER_OPTIONS: ReadonlyArray<{ id: SseFilterKey; label: string }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'participant', label: 'Participant' },
    { id: 'layout', label: 'Layout' },
    { id: 'stage', label: 'Stage' },
    { id: 'other', label: 'Khác' },
];

const SseEventViewerComponent: FC<SseEventViewerProps> = ({ events, onClear }) => {
    const [activeFilter, setActiveFilter] = useState<SseFilterKey>('all');

    const counts = useMemo(() => {
        const c = { all: events.length, participant: 0, layout: 0, stage: 0, other: 0 };
        for (const ev of events) {
            c[classifySseEvent(ev.event)] += 1;
        }
        return c;
    }, [events]);

    const filteredEvents = useMemo(() => {
        if (activeFilter === 'all') return events;
        return events.filter((ev) => classifySseEvent(ev.event) === activeFilter);
    }, [activeFilter, events]);

    return (
        <div className="ops-subpanel" style={styles.panel}>
            <div style={styles.headerRow}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Radio size={13} color="var(--text-accent)" />
                    <h3 style={styles.panelTitle}>Server-Sent Events (/events)</h3>
                </div>
                <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={onClear}>
                    <Trash2 size={11} /> Xóa log
                </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {FILTER_OPTIONS.map((opt) => {
                    const isSelected = activeFilter === opt.id;
                    return (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setActiveFilter(opt.id)}
                            className={`ops-btn ops-btn--xs ${isSelected ? 'ops-btn--sky-soft' : ''}`}
                        >
                            {opt.label} ({counts[opt.id]})
                        </button>
                    );
                })}
            </div>

            <div style={{ maxHeight: 320, overflowY: 'auto', paddingRight: 2 }}>
                {filteredEvents.length === 0 ? (
                    <div style={{ color: 'var(--text-dim)', fontSize: 12, textAlign: 'center', padding: 18 }}>
                        {events.length === 0
                            ? 'Chưa có sự kiện SSE nào. Hãy kết nối để nhận luồng sự kiện realtime.'
                            : 'Không có sự kiện nào khớp bộ lọc đang chọn.'}
                    </div>
                ) : (
                    filteredEvents.map((ev) => <SseEventRow key={ev.id} event={ev} />)
                )}
            </div>
        </div>
    );
};

export const SseEventViewer = memo(SseEventViewerComponent);

const styles: Record<string, CSSProperties> = {
    panel: { padding: 12, display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 },
    headerRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
        paddingBottom: 8,
        borderBottom: '1px solid var(--border-subtle)',
    },
    panelTitle: { fontSize: 13, fontWeight: 700, margin: 0, color: 'var(--text-primary)' },
};
