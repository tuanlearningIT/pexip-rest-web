import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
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
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';
import { DualVideoPlayer } from './DualVideoPlayer';
import { Highlight } from './Highlight';
import { TranscriptPanel } from './TranscriptPanel';
import { formatBytes, formatDuration } from './recordingFormatters';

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
            setItems(list);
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
                setItems(list);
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
        const t = setInterval(() => {
            void opsApi
                .listRecordings()
                .then(setItems)
                .catch(() => undefined);
        }, 4000);
        return () => clearInterval(t);
    }, [anyWorking]);

    const selected = useMemo(
        () => items.find((r) => r.id === selectedId) ?? null,
        [items, selectedId]
    );

    // Nạp transcript của bản ghi đang mở (và nạp lại khi transcript / tóm tắt vừa xong).
    const txVersion = selected
        ? `${selected.id}|${selected.transcript?.state}|${selected.transcript?.updatedAt}|${selected.summary?.state}`
        : '';
    useEffect(() => {
        let cancelled = false;
        if (!selected || selected.transcript?.state !== 'done') {
            queueMicrotask(() => {
                if (!cancelled) setTranscript(null);
            });
            return () => {
                cancelled = true;
            };
        }
        opsApi
            .getTranscript(selected.id)
            .then((t) => {
                if (!cancelled) setTranscript(t);
            })
            .catch(() => {
                if (!cancelled) setTranscript(null);
            });
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [txVersion]);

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

    const runTranscriptJob = async (kind: 'transcribe' | 'summarize', target: RecordingInfo | null = selected) => {
        if (!target) return;
        if (
            kind === 'transcribe' &&
            target.transcript?.state === 'done' &&
            !window.confirm('Nhận dạng lại giọng nói sẽ ghi đè transcript, phụ đề SRT và bản tóm tắt hiện có. Tiếp tục?')
        ) {
            return;
        }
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

    const handleDelete = async (rec: RecordingInfo) => {
        if (!window.confirm(`Xóa vĩnh viễn bản ghi "${rec.title}" khỏi máy chủ Recording?`)) return;
        setError(null);
        try {
            await opsApi.deleteRecording(rec.id);
            setItems((prev) => prev.filter((r) => r.id !== rec.id));
            if (selectedId === rec.id) setSelectedId(null);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const activeSegment = selected?.segments[segIndex] ?? selected?.segments[0] ?? null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={styles.toolbar}>
                <div className="ops-search-box" style={{ flex: '1 1 240px', maxWidth: 380, height: 'var(--ctrl-md)' }}>
                    <Search size={13} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input"
                        style={styles.searchInput}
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
                    <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-muted)' }}>
                        {searching ? 'Đang tìm…' : `${filtered.length} bản ghi`}
                    </span>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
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

            {error && <div style={styles.errorBox}>{error}</div>}

            {selected && (
                <div className="ops-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ flex: 1, minWidth: 220 }}>
                            {editing ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
                                    <div style={{ display: 'flex', gap: 6 }}>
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
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                        <Film size={15} color="var(--text-accent)" />
                                        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>
                                            {selected.title}
                                        </strong>
                                        <span className="ops-badge ops-badge--sky">{selected.conferenceName}</span>
                                        {selected.hasSlides && (
                                            <span className="ops-badge ops-badge--emerald">Dual-Stream (Hình + Slide)</span>
                                        )}
                                    </div>
                                    {selected.description && (
                                        <p style={{ margin: '5px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
                                            {selected.description}
                                        </p>
                                    )}
                                </>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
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
                        <div className="ops-segmented" style={{ alignSelf: 'flex-start' }}>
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
                        <div style={styles.emptyBox}>Bản ghi chưa có đoạn video hoàn chỉnh.</div>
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

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Tiêu đề bản ghi</th>
                            <th style={styles.th}>Phòng họp</th>
                            <th style={styles.th}>Người ghi</th>
                            <th style={styles.th}>Thời điểm</th>
                            <th style={styles.th}>Thời lượng</th>
                            <th style={styles.th}>Dung lượng</th>
                            <th style={styles.th}>Luồng</th>
                            <th style={styles.th}>Trạng thái</th>
                            <th style={styles.th}>Transcript</th>
                            <th style={styles.th}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={10} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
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
                                <tr
                                    style={{
                                        backgroundColor: selectedId === rec.id ? 'var(--badge-sky-bg)' : undefined,
                                    }}
                                >
                                    <td style={styles.td}>
                                        <button
                                            type="button"
                                            onClick={() => openRecording(rec)}
                                            style={styles.titleBtn}
                                        >
                                            {searchMode !== 'content' ? <Highlight text={rec.title} terms={terms} /> : rec.title}
                                        </button>
                                        {rec.description && searchMode !== 'content' && terms.length > 0 && (
                                            <div style={styles.descLine}>
                                                <Highlight text={rec.description} terms={terms} />
                                            </div>
                                        )}
                                    </td>
                                    <td style={styles.td}>{rec.conferenceName}</td>
                                    <td style={styles.td}>{rec.startedBy || '—'}</td>
                                    <td style={styles.td} className="ops-tabular">
                                        {new Date(rec.createdAt).toLocaleString('vi-VN', { hour12: false })}
                                    </td>
                                    <td style={styles.td} className="ops-tabular">
                                        {formatDuration(rec.durationSec)}
                                    </td>
                                    <td style={styles.td} className="ops-tabular">
                                        {formatBytes(rec.totalSize)}
                                    </td>
                                    <td style={styles.td}>
                                        {rec.hasSlides ? (
                                            <span className="ops-badge ops-badge--emerald">Hình + Slide</span>
                                        ) : (
                                            <span className="ops-badge">Hình chính</span>
                                        )}
                                    </td>
                                    <td style={styles.td}>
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
                                    <td style={styles.td}>
                                        <TranscriptBadge rec={rec} />
                                    </td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', gap: 5 }}>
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
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                                {hit && (hit.matches.length > 0 || hit.summaryMatch) && (
                                    <tr>
                                        <td colSpan={10} style={styles.snippetCell}>
                                            {hit.matches.map((m) => (
                                                <button
                                                    key={`${m.segment}-${m.start}`}
                                                    type="button"
                                                    style={styles.snippet}
                                                    onClick={() => openRecording(rec, { segment: m.segment, time: m.start })}
                                                    title="Mở bản ghi và phát từ câu này"
                                                >
                                                    <span style={styles.snippetTime}>
                                                        {rec.segments.length > 1 ? `Đoạn ${m.segment} · ` : ''}
                                                        {formatDuration(Math.floor(m.start))}
                                                    </span>
                                                    <span>
                                                        {m.speaker && (
                                                            <strong style={{ color: 'var(--text-accent)', marginRight: 4 }}>
                                                                <Highlight text={m.speaker} terms={terms} />:
                                                            </strong>
                                                        )}
                                                        <Highlight text={m.text} terms={terms} />
                                                    </span>
                                                </button>
                                            ))}
                                            <div style={styles.snippetFoot}>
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
        </div>
    );
};

const TranscriptBadge: FC<{ rec: RecordingInfo }> = ({ rec }) => {
    const t = rec.transcript;
    const s = rec.summary;
    if (!t || t.state === 'disabled') return <span style={{ color: 'var(--text-muted)' }}>—</span>;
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
        <span style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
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

const styles: Record<string, CSSProperties> = {
    descLine: { fontSize: 'var(--text-xs, 11px)', color: 'var(--text-secondary)', marginTop: 2 },
    snippetCell: {
        padding: '4px 10px 8px 22px',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
    },
    snippet: {
        display: 'flex',
        gap: 10,
        width: '100%',
        textAlign: 'left',
        padding: '3px 6px',
        border: 'none',
        borderRadius: 4,
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 'var(--text-sm)',
        cursor: 'pointer',
    },
    snippetTime: {
        color: 'var(--text-accent)',
        fontVariantNumeric: 'tabular-nums',
        flexShrink: 0,
        minWidth: 52,
    },
    snippetFoot: {
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        padding: '2px 6px 0',
        fontSize: 'var(--text-xs, 11px)',
        color: 'var(--text-muted)',
    },
    toolbar: { display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 'var(--text-sm)',
        outline: 'none',
        width: '100%',
    },
    errorBox: {
        padding: 'var(--space-2) var(--space-3)',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 'var(--text-sm)',
    },
    emptyBox: {
        padding: 'var(--space-4)',
        borderRadius: 'var(--radius-lg)',
        textAlign: 'center',
        fontSize: 'var(--text-sm)',
        color: 'var(--text-muted)',
        border: '1px dashed var(--border-default)',
    },
    tableWrap: { overflowX: 'auto', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 'var(--text-sm)' },
    th: {
        textAlign: 'left',
        padding: 'var(--table-cell-pad)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border-subtle)',
        whiteSpace: 'nowrap',
    },
    td: {
        padding: 'var(--table-cell-pad)',
        borderBottom: '1px solid var(--border-subtle)',
        color: 'var(--text-primary)',
    },
    titleBtn: {
        background: 'transparent',
        border: 'none',
        color: 'var(--text-accent)',
        fontWeight: 600,
        cursor: 'pointer',
        padding: 0,
        textAlign: 'left',
    },
};
