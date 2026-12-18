import { Fragment, type FC } from 'react';
import { FileText, Sparkles, Trash2 } from 'lucide-react';
import type {
    RecordingInfo,
    RecordingSearchHit,
    RecordingSearchMode,
} from '@contracts/recording';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { Highlight } from './Highlight';
import { formatBytes, formatDuration, isRecordingWorking } from './recordingFormatters';

const RECORDING_STATE_LABELS: Record<RecordingInfo['state'], string> = {
    waiting: 'Đang chờ',
    recording: 'Đang ghi',
    finalizing: 'Đang chốt file',
    done: 'Hoàn tất',
    error: 'Lỗi',
};

const RECORDING_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

interface RecordingsTableProps {
    filtered: RecordingInfo[];
    hits: Map<string, RecordingSearchHit> | null;
    selectedId: string | null;
    searchMode: RecordingSearchMode;
    terms: string[];
    loading: boolean;
    searching: boolean;
    canEdit: boolean;
    canDelete: boolean;
    txBusy: boolean;
    hasSelected: boolean;
    onOpenRecording: (rec: RecordingInfo, at?: { segment: number; time: number }) => void;
    onTranscribe: (rec: RecordingInfo) => void;
    onDelete: (rec: RecordingInfo) => void;
}

export const RecordingsTable: FC<RecordingsTableProps> = ({
    filtered,
    hits,
    selectedId,
    searchMode,
    terms,
    loading,
    searching,
    canEdit,
    canDelete,
    txBusy,
    hasSelected,
    onOpenRecording,
    onTranscribe,
    onDelete,
}) => {
    const hasExpandedHits = Boolean(hits && hits.size > 0);
    const {
        containerRef: recScrollRef,
        handleScroll: handleRecScroll,
        visibleItems: visibleRecordings,
        topSpacerHeight: recTopSpacer,
        bottomSpacerHeight: recBottomSpacer,
    } = useListVirtualizer(filtered, {
        rowHeight: 38,
        threshold: hasExpandedHits ? Number.MAX_SAFE_INTEGER : 20,
        overscan: 5,
        resetKey: `${searchMode}:${terms.join('|')}`,
    });
    return (
    <div
        ref={recScrollRef}
        onScroll={handleRecScroll}
        className={`rmx-table-wrap flex-1 min-h-[260px] ${hasSelected ? 'max-h-[55vh]' : ''}`}
    >
        <table className="rmx-table">
            <thead>
                <tr>
                    <th>Tiêu đề bản ghi</th>
                    <th>Phòng họp</th>
                    <th>Người ghi</th>
                    <th>Thời điểm</th>
                    <th>Thời lượng</th>
                    <th>Dung lượng</th>
                    <th>Luồng</th>
                    <th>Trạng thái</th>
                    <th>Transcript</th>
                    <th>Thao tác</th>
                </tr>
            </thead>
            <tbody>
                {loading || searching ? (
                    <TableSkeletonRows columns={10} rowHeight={38} count={8} />
                ) : filtered.length === 0 ? (
                    <tr>
                        <td colSpan={10} className="text-center text-[var(--text-muted)] p-5">
                            {terms.length
                                ? 'Không có bản ghi nào khớp.'
                                : 'Chưa có bản ghi hình nào.'}
                        </td>
                    </tr>
                ) : (
                    <>
                    <VirtualSpacerRow colSpan={10} height={recTopSpacer} rowHeight={38} />
                    {visibleRecordings.map((rec) => {
                        const hit = hits?.get(rec.id);
                        return (
                            <Fragment key={rec.id}>
                                <tr
                                    className={`ops-virtual-row${selectedId === rec.id ? ' bg-[var(--badge-sky-bg)]' : ''}`}
                                >
                                    <td>
                                        <button
                                            type="button"
                                            onClick={() => onOpenRecording(rec)}
                                            className="bg-transparent border-0 text-[var(--text-accent)] font-semibold cursor-pointer p-0 text-left"
                                        >
                                            {searchMode !== 'content' ? (
                                                <Highlight text={rec.title} terms={terms} />
                                            ) : (
                                                rec.title
                                            )}
                                        </button>
                                        {rec.description && searchMode !== 'content' && terms.length > 0 && (
                                            <div className="text-[length:var(--text-xs,11px)] text-[var(--text-secondary)] mt-0.5">
                                                <Highlight text={rec.description} terms={terms} />
                                            </div>
                                        )}
                                    </td>
                                    <td>{rec.conferenceName}</td>
                                    <td>{rec.startedBy || '—'}</td>
                                    <td className="ops-tabular">
                                        {RECORDING_TIME_FORMATTER.format(new Date(rec.createdAt))}
                                    </td>
                                    <td className="ops-tabular">{formatDuration(rec.durationSec)}</td>
                                    <td className="ops-tabular">{formatBytes(rec.totalSize)}</td>
                                    <td>
                                        {rec.hasSlides ? (
                                            <span className="ops-badge ops-badge--emerald">Hình + Slide</span>
                                        ) : (
                                            <span className="ops-badge">Hình chính</span>
                                        )}
                                    </td>
                                    <td>
                                        <span
                                            className={`ops-badge ${
                                                rec.state === 'done'
                                                    ? 'ops-badge--emerald'
                                                    : rec.state === 'error'
                                                        ? 'ops-badge--red'
                                                        : 'ops-badge--amber'
                                            }`}
                                            title={rec.error}
                                        >
                                            {RECORDING_STATE_LABELS[rec.state] ?? rec.state}
                                        </span>
                                    </td>
                                    <td>
                                        <TranscriptBadge rec={rec} />
                                    </td>
                                    <td>
                                        <div className="flex gap-[5px]">
                                            <button
                                                type="button"
                                                onClick={() => onOpenRecording(rec)}
                                                className="ops-btn ops-btn--xs ops-btn--primary"
                                            >
                                                Xem
                                            </button>
                                            {canEdit && rec.state === 'done' && !isRecordingWorking(rec) && (
                                                <button
                                                    type="button"
                                                    onClick={() => onTranscribe(rec)}
                                                    disabled={txBusy}
                                                    className="ops-btn ops-btn--xs"
                                                    title={
                                                        rec.transcript?.state === 'done'
                                                            ? 'Nhận dạng lại giọng nói và tóm tắt lại'
                                                            : 'Tạo transcript (phụ đề SRT) và tóm tắt cuộc họp'
                                                    }
                                                >
                                                    <FileText size={11} aria-hidden="true" />{' '}
                                                    {rec.transcript?.state === 'done' ? 'Tạo lại' : 'Transcript'}
                                                </button>
                                            )}
                                            {canDelete && (
                                                <button
                                                    type="button"
                                                    onClick={() => onDelete(rec)}
                                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                    title="Xóa bản ghi"
                                                    aria-label={`Xóa bản ghi ${rec.title || rec.conferenceName || rec.id}`}
                                                >
                                                    <Trash2 size={11} aria-hidden="true" />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                                {hit && (hit.matches.length > 0 || hit.summaryMatch) && (
                                    <tr>
                                        <td
                                            colSpan={10}
                                            className="pt-1 pr-2.5 pb-2 pl-[22px] border-b border-[var(--border-subtle)] bg-[var(--surface-sub)]"
                                        >
                                            {hit.matches.map((m) => (
                                                <button
                                                    key={`${m.segment}-${m.start}`}
                                                    type="button"
                                                    className="flex gap-2.5 w-full text-left px-1.5 py-[3px] border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] cursor-pointer"
                                                    onClick={() => onOpenRecording(rec, { segment: m.segment, time: m.start })}
                                                    title="Mở bản ghi và phát từ câu này"
                                                >
                                                    <span className="text-[var(--text-accent)] tabular-nums shrink-0 min-w-[52px]">
                                                        {rec.segments.length > 1 ? `Đoạn ${m.segment} · ` : ''}
                                                        {formatDuration(Math.floor(m.start))}
                                                    </span>
                                                    <span>
                                                        {m.speaker && (
                                                            <strong className="text-[var(--text-accent)] mr-1">
                                                                <Highlight text={m.speaker} terms={terms} />:
                                                            </strong>
                                                        )}
                                                        <Highlight text={m.text} terms={terms} />
                                                    </span>
                                                </button>
                                            ))}
                                            <div className="flex gap-2 items-center pt-0.5 px-1.5 text-[length:var(--text-xs,11px)] text-[var(--text-muted)]">
                                                {hit.totalMatches > hit.matches.length && (
                                                    <span>+{hit.totalMatches - hit.matches.length} câu khớp khác</span>
                                                )}
                                                {hit.summaryMatch && (
                                                    <span className="ops-badge ops-badge--indigo">
                                                        <Sparkles size={10} aria-hidden="true" /> Khớp trong bản tóm tắt
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                )}
                            </Fragment>
                        );
                    })}
                    <VirtualSpacerRow colSpan={10} height={recBottomSpacer} rowHeight={38} />
                    </>
                )}
            </tbody>
        </table>
    </div>
    );
};

const TranscriptBadge: FC<{ rec: RecordingInfo }> = ({ rec }) => {
    const t = rec.transcript;
    const s = rec.summary;
    if (!t || t.state === 'disabled') return <span className="text-[var(--text-muted)]">—</span>;
    if (t.state === 'pending') return <span className="ops-badge ops-badge--amber">Chờ xử lý</span>;
    if (t.state === 'running') {
        const label =
            t.stage === 'extracting'
                ? 'Đang tách âm thanh…'
                : t.stage === 'loading'
                    ? 'Đang nạp model…'
                    : `Đang nhận dạng ${t.progress ?? 0}%`;
        return <span className="ops-badge ops-badge--amber">{label}</span>;
    }
    if (t.state === 'error') {
        return <span className="ops-badge ops-badge--red" title={t.error}>Lỗi</span>;
    }
    return (
        <span className="inline-flex gap-1 flex-wrap">
            <span className="ops-badge ops-badge--emerald" title={`${t.cues ?? 0} câu · ${t.engine ?? ''}`}>
                <FileText size={10} aria-hidden="true" /> SRT
            </span>
            {s?.state === 'done' && (
                <span className="ops-badge ops-badge--indigo">
                    <Sparkles size={10} aria-hidden="true" /> Tóm tắt
                </span>
            )}
            {(s?.state === 'pending' || s?.state === 'running') && (
                <span className="ops-badge ops-badge--amber">Đang tóm tắt</span>
            )}
            {s?.state === 'error' && (
                <span className="ops-badge ops-badge--red" title={s.error}>Lỗi tóm tắt</span>
            )}
        </span>
    );
};
