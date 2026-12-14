import type { FC } from 'react';
import { Download, Edit3, Film, Save, X } from 'lucide-react';
import type { RecordingInfo, RecordingTranscript } from '@contracts/recording';
import { opsApi } from '@/services';
import { DualVideoPlayer } from './DualVideoPlayer';
import { TranscriptPanel } from './TranscriptPanel';
import { formatBytes, formatDuration } from './recordingFormatters';

interface RecordingPlayerDrawerProps {
    selected: RecordingInfo;
    segIndex: number;
    onSelectSegment: (idx: number) => void;
    transcript: RecordingTranscript | null;
    seek: { time: number; nonce: number } | null;
    playTime: number;
    onPlayTime: (time: number) => void;
    panelQuery: string;
    canEdit: boolean;
    txBusy: boolean;
    editing: boolean;
    editTitle: string;
    editDesc: string;
    saving: boolean;
    onStartEdit: () => void;
    onCancelEdit: () => void;
    onEditTitleChange: (val: string) => void;
    onEditDescChange: (val: string) => void;
    onSaveMeta: () => void;
    onClose: () => void;
    onSeek: (segment: number, time: number) => void;
    onTranscribe: () => void;
    onSummarize: () => void;
}

export const RecordingPlayerDrawer: FC<RecordingPlayerDrawerProps> = ({
    selected,
    segIndex,
    onSelectSegment,
    transcript,
    seek,
    playTime,
    onPlayTime,
    panelQuery,
    canEdit,
    txBusy,
    editing,
    editTitle,
    editDesc,
    saving,
    onStartEdit,
    onCancelEdit,
    onEditTitleChange,
    onEditDescChange,
    onSaveMeta,
    onClose,
    onSeek,
    onTranscribe,
    onSummarize,
}) => {
    const activeSegment = selected.segments[segIndex] ?? selected.segments[0] ?? null;

    return (
        <div className="ops-subpanel p-3.5 flex flex-col gap-3">
            <div className="flex justify-between items-start gap-2.5 flex-wrap">
                <div className="flex-1 min-w-[220px]">
                    {editing ? (
                        <div className="flex flex-col gap-2">
                            <label className="flex flex-col gap-1">
                                <span className="text-[11px] text-[var(--text-muted)]">Tiêu đề bản ghi</span>
                                <input
                                    className="ops-input ops-input--sm"
                                    value={editTitle}
                                    onChange={(e) => onEditTitleChange(e.target.value)}
                                    placeholder="Tiêu đề bản ghi"
                                />
                            </label>
                            <label className="flex flex-col gap-1">
                                <span className="text-[11px] text-[var(--text-muted)]">Ghi chú cuộc họp</span>
                                <textarea
                                    className="ops-input"
                                    rows={2}
                                    value={editDesc}
                                    onChange={(e) => onEditDescChange(e.target.value)}
                                    placeholder="Ghi chú nội dung cuộc họp..."
                                />
                            </label>
                            <div className="flex gap-1.5">
                                <button
                                    type="button"
                                    disabled={saving}
                                    onClick={onSaveMeta}
                                    className="ops-btn ops-btn--xs ops-btn--success"
                                >
                                    <Save size={11} aria-hidden="true" /> Lưu
                                </button>
                                <button
                                    type="button"
                                    onClick={onCancelEdit}
                                    className="ops-btn ops-btn--xs"
                                >
                                    Hủy
                                </button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex items-center gap-2 flex-wrap">
                                <Film size={15} className="text-[var(--text-accent)]" aria-hidden="true" />
                                <strong className="text-[14px] text-[var(--text-primary)]">
                                    {selected.title}
                                </strong>
                                <span className="ops-badge ops-badge--sky">{selected.conferenceName}</span>
                                {selected.hasSlides && (
                                    <span className="ops-badge ops-badge--emerald">Dual-Stream (Hình + Slide)</span>
                                )}
                                {selected.combinedFile && (
                                    <span className="ops-badge ops-badge--sky">
                                        01 File kết hợp ({formatBytes(selected.combinedFile.size)})
                                    </span>
                                )}
                            </div>
                            {selected.description && (
                                <p className="mt-[5px] mb-0 text-[12px] text-[var(--text-secondary)]">
                                    {selected.description}
                                </p>
                            )}
                        </>
                    )}
                </div>
                <div className="flex gap-1.5 flex-wrap items-center">
                    {selected.combinedFile && (
                        <a
                            href={opsApi.recordingFileUrl(selected.id, selected.combinedFile.name, true)}
                            className="ops-btn ops-btn--xs ops-btn--primary no-underline"
                            title="Tải 01 file MP4 kết hợp toàn bộ cuộc họp (hình người nói + nội dung trình chiếu)"
                        >
                            <Download size={11} aria-hidden="true" /> Tải 01 File MP4 kết hợp
                        </a>
                    )}
                    {canEdit && !editing && (
                        <button
                            type="button"
                            onClick={onStartEdit}
                            className="ops-btn ops-btn--xs"
                        >
                            <Edit3 size={11} aria-hidden="true" /> Sửa thông tin
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={onClose}
                        className="ops-btn ops-btn--xs"
                    >
                        <X size={12} aria-hidden="true" /> Đóng trình phát
                    </button>
                </div>
            </div>

            {selected.segments.length > 1 && (
                <div className="ops-segmented self-start">
                    {selected.segments.map((seg, idx) => (
                        <button
                            key={seg.index}
                            type="button"
                            onClick={() => onSelectSegment(idx)}
                            className={`ops-segmented__btn${segIndex === idx ? ' ops-segmented__btn--active' : ''}`}
                        >
                            Đoạn {seg.index} ({formatDuration(seg.main?.durationSec ?? 0)})
                        </button>
                    ))}
                </div>
            )}

            {activeSegment ? (
                <DualVideoPlayer
                    key={`${selected.id}-${activeSegment.index}`}
                    recId={selected.id}
                    segment={activeSegment}
                    cues={transcript?.segments.find((s) => s.index === activeSegment.index)?.cues}
                    seek={seek}
                    onTime={onPlayTime}
                />
            ) : (
                <div className="p-4 text-center text-[length:var(--text-sm)] text-[var(--text-muted)] border border-dashed border-[var(--border-default)]">
                    Bản ghi chưa có đoạn video hoàn chỉnh.
                </div>
            )}

            {selected.state === 'done' && (
                <TranscriptPanel
                    key={`${selected.id}|${panelQuery}`}
                    rec={selected}
                    transcript={transcript}
                    segmentIndex={activeSegment?.index ?? 1}
                    currentTime={playTime}
                    canEdit={canEdit}
                    busy={txBusy}
                    initialQuery={panelQuery}
                    onSeek={onSeek}
                    onTranscribe={onTranscribe}
                    onSummarize={onSummarize}
                />
            )}
        </div>
    );
};
