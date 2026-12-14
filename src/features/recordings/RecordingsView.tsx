import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
    Edit3,
    FileText,
    Film,
    HardDrive,
    RefreshCw,
    Save,
    Search,
    Sparkles,
    Trash2,
    X,
} from 'lucide-react';
import type {
    RecordingInfo,
    RecordingSearchHit,
    RecordingSearchMode,
    RecordingTranscript,
} from '@contracts/recording';
import { foldText, matchesAll, queryTerms } from '@contracts/textSearch';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';
import { DualVideoPlayer } from './DualVideoPlayer';
import { Highlight } from './Highlight';
import { TranscriptPanel } from './TranscriptPanel';
import { formatBytes, formatDuration } from './recordingFormatters';

const TH_CLASS = '';
const TD_CLASS = '';

const RECORDING_STATE_LABELS: Record<RecordingInfo['state'], string> = {
    waiting: 'Đang chờ',
    recording: 'Đang ghi',
    finalizing: 'Đang chốt file',
    done: 'Hoàn tất',
    error: 'Lỗi',
};

const SEARCH_MODES: { id: RecordingSearchMode; label: string; hint: string }[] = [
    { id: 'title', label: 'Tiêu đề', hint: 'Tìm theo tiêu đề, mô tả, phòng họp, người ghi' },
    { id: 'content', label: 'Nội dung', hint: 'Tìm trong lời nói (transcript) và bản tóm tắt' },
    { id: 'all', label: 'Tất cả', hint: 'Tìm cả tiêu đề lẫn nội dung' },
];

const isWorking = (r: RecordingInfo) =>
    r.transcript?.state === 'pending' ||
    r.transcript?.state === 'running' ||
    r.summary?.state === 'pending' ||
    r.summary?.state === 'running';

export const RecordingsView: FC = () => {
    const { hasPerm } = useOpsAuth();
    const canEdit = hasPerm('recordings.edit');
    const canDelete = hasPerm('recordings.delete');

    const [items, setItems] = useState<RecordingInfo[]>([]);
    const [diskFreePct, setDiskFreePct] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [searchMode, setSearchMode] = useState<RecordingSearchMode>('title');
    const [hits, setHits] = useState<Map<string, RecordingSearchHit> | null>(null);
    const [searching, setSearching] = useState(false);
    const [transcript, setTranscript] = useState<RecordingTranscript | null>(null);
    const [seek, setSeek] = useState<{ time: number; nonce: number } | null>(null);
    const [playTime, setPlayTime] = useState(0);
    const [txBusy, setTxBusy] = useState(false);
    const [panelQuery, setPanelQuery] = useState('');
    const [engineInfo, setEngineInfo] = useState<{ engine: string | null; summarizer: string | null } | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [segIndex, setSegIndex] = useState(0);
    const [editing, setEditing] = useState(false);
    const [editTitle, setEditTitle] = useState('');
    const [editDesc, setEditDesc] = useState('');
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [list, health] = await Promise.all([
                opsApi.listRecordings(),
                opsApi.getRecordingHealth().catch(() => null),
            ]);
            setItems(Array.isArray(list) ? list : []);
            if (health) {
                setDiskFreePct(health.freePercent);
                if (health.transcription) setEngineInfo(health.transcription);
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        void Promise.all([
            opsApi.listRecordings(),
            opsApi.getRecordingHealth().catch(() => null),
        ])
            .then(([list, health]) => {
                if (cancelled) return;
                setItems(Array.isArray(list) ? list : []);
                if (health) {
                    setDiskFreePct(health.freePercent);
                    if (health.transcription) setEngineInfo(health.transcription);
                }
                setError(null);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const terms = useMemo(() => queryTerms(search), [search]);

    // Tìm theo nội dung: hỏi recorder (đọc transcript + tóm tắt), chờ người dùng gõ xong 350 ms.
    useEffect(() => {
        let cancelled = false;
        if (searchMode === 'title' || !terms.length) {
            queueMicrotask(() => {
                if (!cancelled) setHits(null);
            });
            return () => {
                cancelled = true;
            };
        }
        const t = setTimeout(() => {
            setSearching(true);
            opsApi
                .searchRecordings(search.trim(), searchMode)
                .then((r) => {
                    if (!cancelled) setHits(new Map(r.items.map((h) => [h.recording.id, h])));
                })
                .catch((err: unknown) => {
                    if (!cancelled) setError(getErrorMessage(err));
                })
                .finally(() => {
                    if (!cancelled) setSearching(false);
                });
        }, 350);
        return () => {
            cancelled = true;
            clearTimeout(t);
        };
    }, [search, searchMode, terms.length]);

    const filtered = useMemo(() => {
        if (!terms.length) return items;
        if (searchMode === 'title') {
            return items.filter((r) =>
                matchesAll(foldText([r.title, r.description, r.conferenceName, r.startedBy ?? ''].join(' ')), terms)
            );
        }
        if (!hits) return [];
        return items.filter((r) => hits.has(r.id));
    }, [items, terms, searchMode, hits]);

    // Đang tạo transcript / tóm tắt → làm mới danh sách định kỳ để thấy tiến độ.
    const anyWorking = items.some(isWorking);
    useEffect(() => {
        if (!anyWorking) return;
        let cancelled = false;
        const t = setInterval(() => {
            void opsApi
                .listRecordings()
                .then((next) => {
                    if (!cancelled) setItems(next);
                })
                .catch(() => undefined);
        }, 4000);
        return () => {
            cancelled = true;
            clearInterval(t);
        };
    }, [anyWorking]);

    const selected = useMemo(
        () => items.find((r) => r.id === selectedId) ?? null,
        [items, selectedId]
    );

    // Nạp transcript của bản ghi đang mở (và nạp lại khi transcript / tóm tắt vừa xong).
    const selectedTranscriptState = selected?.transcript?.state;
    const selectedTranscriptUpdatedAt = selected?.transcript?.updatedAt;
    const selectedSummaryState = selected?.summary?.state;
    useEffect(() => {
        let cancelled = false;
        if (!selectedId || selectedTranscriptState !== 'done') {
            queueMicrotask(() => {
                if (!cancelled) setTranscript(null);
            });
            return () => {
                cancelled = true;
            };
        }
        opsApi
            .getTranscript(selectedId)
            .then((t) => {
                if (!cancelled) setTranscript(t);
            })
            .catch(() => {
                if (!cancelled) setTranscript(null);
            });
        return () => {
            cancelled = true;
        };
    }, [selectedId, selectedSummaryState, selectedTranscriptState, selectedTranscriptUpdatedAt]);

    const seekNonceRef = useRef(0);

    const openRecording = (rec: RecordingInfo, at?: { segment: number; time: number }) => {
        if (rec.id !== selectedId) {
            setTranscript(null);
            setPlayTime(0);
        }
        setSelectedId(rec.id);
        const idx = at ? Math.max(0, rec.segments.findIndex((s) => s.index === at.segment)) : 0;
        setSegIndex(idx);
        setSeek(at ? { time: at.time, nonce: ++seekNonceRef.current } : null);
        setPanelQuery(at && searchMode !== 'title' ? search.trim() : '');
        setEditing(false);
        setEditTitle(rec.title);
        setEditDesc(rec.description);
        window.scrollTo?.({ top: 0, behavior: 'smooth' });
    };

    const seekTo = (segment: number, time: number) => {
        if (!selected) return;
        const idx = selected.segments.findIndex((s) => s.index === segment);
        if (idx >= 0 && idx !== segIndex) setSegIndex(idx);
        setSeek({ time, nonce: ++seekNonceRef.current });
    };

    const [pendingConfirm, setPendingConfirm] = useState<{
        title: string;
        message: string;
        confirmLabel: string;
        danger: boolean;
        action: () => void;
    } | null>(null);

    const executeTranscriptJob = async (kind: 'transcribe' | 'summarize', target: RecordingInfo) => {
        setTxBusy(true);
        setError(null);
        try {
            const updated =
                kind === 'transcribe'
                    ? await opsApi.transcribeRecording(target.id)
                    : await opsApi.summarizeRecording(target.id);
            setItems((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setTxBusy(false);
        }
    };

    const runTranscriptJob = (kind: 'transcribe' | 'summarize', target: RecordingInfo | null = selected) => {
        if (!target) return;
        if (kind === 'transcribe' && target.transcript?.state === 'done') {
            setPendingConfirm({
                title: 'Nhận dạng lại giọng nói',
                message: 'Nhận dạng lại giọng nói sẽ ghi đè transcript, phụ đề SRT và bản tóm tắt hiện có. Tiếp tục?',
                confirmLabel: 'Tiếp tục',
                danger: false,
                action: () => void executeTranscriptJob(kind, target),
            });
            return;
        }
        void executeTranscriptJob(kind, target);
    };

    const handleSaveMeta = async () => {
        if (!selected) return;
        setSaving(true);
        setError(null);
        try {
            const updated = await opsApi.updateRecording(selected.id, {
                title: editTitle,
                description: editDesc,
            });
            setItems((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
            setEditing(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const executeDelete = async (rec: RecordingInfo) => {
        setError(null);
        try {
            await opsApi.deleteRecording(rec.id);
            setItems((prev) => prev.filter((r) => r.id !== rec.id));
            if (selectedId === rec.id) setSelectedId(null);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDelete = (rec: RecordingInfo) => {
        setPendingConfirm({
            title: 'Xóa bản ghi hình',
            message: `Xóa vĩnh viễn bản ghi "${rec.title}" khỏi máy chủ Recording?`,
            confirmLabel: 'Xóa vĩnh viễn',
            danger: true,
            action: () => void executeDelete(rec),
        });
    };

    const activeSegment = selected?.segments[segIndex] ?? selected?.segments[0] ?? null;

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="flex justify-start items-center gap-2.5 flex-wrap shrink-0">
                <div className="ops-search-box flex-[1_1_240px] max-w-[380px] h-[var(--ctrl-md)]">
                    <Search size={13} className="text-[var(--text-dim)] shrink-0" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] outline-none w-full"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={
                            searchMode === 'title'
                                ? 'Tìm theo tiêu đề, mô tả, phòng, người ghi...'
                                : searchMode === 'content'
                                    ? 'Tìm trong nội dung cuộc họp (lời nói, tóm tắt)...'
                                    : 'Tìm theo tiêu đề hoặc nội dung...'
                        }
                    />
                    {search && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                setSearch('');
                                searchInputRef.current?.focus();
                            }}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa tìm kiếm bản ghi"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
                <div className="ops-segmented" role="radiogroup" aria-label="Phạm vi tìm kiếm">
                    {SEARCH_MODES.map((m) => (
                        <button
                            key={m.id}
                            type="button"
                            role="radio"
                            aria-checked={searchMode === m.id}
                            title={m.hint}
                            onClick={() => setSearchMode(m.id)}
                            className={`ops-segmented__btn${searchMode === m.id ? ' ops-segmented__btn--active' : ''}`}
                        >
                            {m.id === 'title' ? <Film size={12} /> : m.id === 'content' ? <FileText size={12} /> : <Search size={12} />}{' '}
                            {m.label}
                        </button>
                    ))}
                </div>
                {terms.length > 0 && (
                    <span className="text-[length:var(--text-sm)] text-[var(--text-muted)]">
                        {searching ? 'Đang tìm…' : `${filtered.length} bản ghi`}
                    </span>
                )}
                <div className="flex items-center gap-2 ml-auto">
                    {engineInfo && (
                        <span
                            className={`ops-badge ${engineInfo.engine ? 'ops-badge--indigo' : ''}`}
                            title={`Nhận dạng giọng nói: ${engineInfo.engine ?? 'chưa cấu hình'}\nTóm tắt: ${engineInfo.summarizer ?? 'chưa cấu hình'}\nXử lý trên máy recorder`}
                        >
                            <Sparkles size={11} /> {engineInfo.engine ? 'Transcript tự động' : 'Chưa bật transcript'}
                        </span>
                    )}
                    {diskFreePct !== null && (
                        <span
                            className={`ops-badge ${diskFreePct < 15 ? 'ops-badge--red' : 'ops-badge--emerald'}`}
                            title="Dung lượng ổ đĩa trống trên máy chủ Recording"
                        >
                            <HardDrive size={11} /> Trống {diskFreePct}% đĩa
                        </span>
                    )}
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => void load()}
                        className="ops-btn ops-btn--sm"
                    >
                        <RefreshCw size={12} /> {loading ? 'Đang tải...' : 'Làm mới'}
                    </button>
                </div>
            </div>

            {error && (
                <div
                    role="alert"
                    aria-live="assertive"
                    className="px-3 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[length:var(--text-sm)]"
                >
                    {error}
                </div>
            )}

            {selected && (
                <div className="ops-subpanel p-3.5 flex flex-col gap-3">
                    <div className="flex justify-between items-start gap-2.5 flex-wrap">
                        <div className="flex-1 min-w-[220px]">
                            {editing ? (
                                <div className="flex flex-col gap-2">
                                    <input
                                        className="ops-input ops-input--sm"
                                        value={editTitle}
                                        onChange={(e) => setEditTitle(e.target.value)}
                                        placeholder="Tiêu đề bản ghi"
                                    />
                                    <textarea
                                        className="ops-input"
                                        rows={2}
                                        value={editDesc}
                                        onChange={(e) => setEditDesc(e.target.value)}
                                        placeholder="Ghi chú nội dung cuộc họp..."
                                    />
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            disabled={saving}
                                            onClick={() => void handleSaveMeta()}
                                            className="ops-btn ops-btn--xs ops-btn--success"
                                        >
                                            <Save size={11} /> Lưu
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setEditing(false)}
                                            className="ops-btn ops-btn--xs"
                                        >
                                            Hủy
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <Film size={15} className="text-[var(--text-accent)]" />
                                        <strong className="text-[14px] text-[var(--text-primary)]">
                                            {selected.title}
                                        </strong>
                                        <span className="ops-badge ops-badge--sky">{selected.conferenceName}</span>
                                        {selected.hasSlides && (
                                            <span className="ops-badge ops-badge--emerald">Dual-Stream (Hình + Slide)</span>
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
                        <div className="flex gap-1.5">
                            {canEdit && !editing && (
                                <button
                                    type="button"
                                    onClick={() => setEditing(true)}
                                    className="ops-btn ops-btn--xs"
                                >
                                    <Edit3 size={11} /> Sửa thông tin
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setSelectedId(null)}
                                className="ops-btn ops-btn--xs"
                            >
                                <X size={12} /> Đóng trình phát
                            </button>
                        </div>
                    </div>

                    {selected.segments.length > 1 && (
                        <div className="ops-segmented self-start">
                            {selected.segments.map((seg, idx) => (
                                <button
                                    key={seg.index}
                                    type="button"
                                    onClick={() => setSegIndex(idx)}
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
                            onTime={setPlayTime}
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
                            onSeek={seekTo}
                            onTranscribe={() => void runTranscriptJob('transcribe')}
                            onSummarize={() => void runTranscriptJob('summarize')}
                        />
                    )}
                </div>
            )}

            <div className={`rmx-table-wrap flex-1 min-h-[260px] ${selected ? 'max-h-[55vh]' : ''}`}>
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tiêu đề bản ghi</th>
                            <th className={TH_CLASS}>Phòng họp</th>
                            <th className={TH_CLASS}>Người ghi</th>
                            <th className={TH_CLASS}>Thời điểm</th>
                            <th className={TH_CLASS}>Thời lượng</th>
                            <th className={TH_CLASS}>Dung lượng</th>
                            <th className={TH_CLASS}>Luồng</th>
                            <th className={TH_CLASS}>Trạng thái</th>
                            <th className={TH_CLASS}>Transcript</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={10} className={`${TD_CLASS} text-center text-[var(--text-muted)] p-5`}>
                                    {loading
                                        ? 'Đang tải thư viện bản ghi...'
                                        : searching
                                            ? 'Đang tìm...'
                                            : terms.length
                                                ? 'Không có bản ghi nào khớp.'
                                                : 'Chưa có bản ghi hình nào.'}
                                </td>
                            </tr>
                        ) : (
                            filtered.map((rec) => {
                                const hit = hits?.get(rec.id);
                                return (
                                <Fragment key={rec.id}>
                                <tr className={selectedId === rec.id ? 'bg-[var(--badge-sky-bg)]' : undefined}>
                                    <td className={TD_CLASS}>
                                        <button
                                            type="button"
                                            onClick={() => openRecording(rec)}
                                            className="bg-transparent border-0 text-[var(--text-accent)] font-semibold cursor-pointer p-0 text-left"
                                        >
                                            {searchMode !== 'content' ? <Highlight text={rec.title} terms={terms} /> : rec.title}
                                        </button>
                                        {rec.description && searchMode !== 'content' && terms.length > 0 && (
                                            <div className="text-[length:var(--text-xs,11px)] text-[var(--text-secondary)] mt-0.5">
                                                <Highlight text={rec.description} terms={terms} />
                                            </div>
                                        )}
                                    </td>
                                    <td className={TD_CLASS}>{rec.conferenceName}</td>
                                    <td className={TD_CLASS}>{rec.startedBy || '—'}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        {new Date(rec.createdAt).toLocaleString('vi-VN', { hour12: false })}
                                    </td>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        {formatDuration(rec.durationSec)}
                                    </td>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        {formatBytes(rec.totalSize)}
                                    </td>
                                    <td className={TD_CLASS}>
                                        {rec.hasSlides ? (
                                            <span className="ops-badge ops-badge--emerald">Hình + Slide</span>
                                        ) : (
                                            <span className="ops-badge">Hình chính</span>
                                        )}
                                    </td>
                                    <td className={TD_CLASS}>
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
                                    <td className={TD_CLASS}>
                                        <TranscriptBadge rec={rec} />
                                    </td>
                                    <td className={TD_CLASS}>
                                        <div className="flex gap-[5px]">
                                            <button
                                                type="button"
                                                onClick={() => openRecording(rec)}
                                                className="ops-btn ops-btn--xs ops-btn--primary"
                                            >
                                                Xem
                                            </button>
                                            {canEdit && rec.state === 'done' && !isWorking(rec) && (
                                                <button
                                                    type="button"
                                                    onClick={() => void runTranscriptJob('transcribe', rec)}
                                                    disabled={txBusy}
                                                    className="ops-btn ops-btn--xs"
                                                    title={
                                                        rec.transcript?.state === 'done'
                                                            ? 'Nhận dạng lại giọng nói và tóm tắt lại'
                                                            : 'Tạo transcript (phụ đề SRT) và tóm tắt cuộc họp'
                                                    }
                                                >
                                                    <FileText size={11} /> {rec.transcript?.state === 'done' ? 'Tạo lại' : 'Transcript'}
                                                </button>
                                            )}
                                            {canDelete && (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleDelete(rec)}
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
                                        <td colSpan={10} className="pt-1 pr-2.5 pb-2 pl-[22px] border-b border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                                            {hit.matches.map((m) => (
                                                <button
                                                    key={`${m.segment}-${m.start}`}
                                                    type="button"
                                                    className="flex gap-2.5 w-full text-left px-1.5 py-[3px] border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] cursor-pointer"
                                                    onClick={() => openRecording(rec, { segment: m.segment, time: m.start })}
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
                                                        <Sparkles size={10} /> Khớp trong bản tóm tắt
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                )}
                                </Fragment>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
            {pendingConfirm && (
                <ConfirmDialog
                    title={pendingConfirm.title}
                    message={pendingConfirm.message}
                    confirmLabel={pendingConfirm.confirmLabel}
                    danger={pendingConfirm.danger}
                    onCancel={() => setPendingConfirm(null)}
                    onConfirm={() => {
                        const act = pendingConfirm.action;
                        setPendingConfirm(null);
                        act();
                    }}
                />
            )}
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
        return (
            <span className="ops-badge ops-badge--red" title={t.error}>
                Lỗi
            </span>
        );
    }
    return (
        <span className="inline-flex gap-1 flex-wrap">
            <span className="ops-badge ops-badge--emerald" title={`${t.cues ?? 0} câu · ${t.engine ?? ''}`}>
                <FileText size={10} /> SRT
            </span>
            {s?.state === 'done' && (
                <span className="ops-badge ops-badge--indigo">
                    <Sparkles size={10} /> Tóm tắt
                </span>
            )}
            {(s?.state === 'pending' || s?.state === 'running') && (
                <span className="ops-badge ops-badge--amber">Đang tóm tắt</span>
            )}
            {s?.state === 'error' && (
                <span className="ops-badge ops-badge--red" title={s.error}>
                    Lỗi tóm tắt
                </span>
            )}
        </span>
    );
};
