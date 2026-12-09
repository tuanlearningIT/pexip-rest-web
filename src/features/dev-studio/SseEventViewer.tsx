import { memo, useMemo, useState, type FC } from 'react';
import { Radio, Trash2 } from 'lucide-react';
import type { SseEventRecord } from '@/types/pexip';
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
        <div className="ops-subpanel p-3 flex flex-col gap-[9px] min-w-0">
            <div className="flex justify-between items-center gap-2 flex-wrap pb-2 border-b border-[var(--border-subtle)]">
                <div className="inline-flex items-center gap-[7px]">
                    <Radio size={13} className="text-[var(--text-accent)]" />
                    <h3 className="text-[13px] font-bold m-0 text-[var(--text-primary)]">
                        Server-Sent Events (/events)
                    </h3>
                </div>
                <button type="button" className="ops-btn ops-btn--xs ops-btn--red-soft" onClick={onClear}>
                    <Trash2 size={11} /> Xóa log
                </button>
            </div>

            <div className="flex flex-wrap gap-[5px]">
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

            <div className="max-h-[320px] overflow-y-auto pr-0.5">
                {filteredEvents.length === 0 ? (
                    <div className="text-[var(--text-dim)] text-[12px] text-center p-[18px]">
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
