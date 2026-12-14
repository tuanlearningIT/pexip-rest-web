import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { FileText, Film, HardDrive, RefreshCw, Search, Sparkles, X } from 'lucide-react';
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
import { RecordingPlayerDrawer } from './RecordingPlayerDrawer';
import { isRecordingWorking } from './recordingFormatters';
import { RecordingsTable } from './RecordingsTable';

const SEARCH_MODES: { id: RecordingSearchMode; label: string; hint: string }[] = [
    { id: 'title', label: 'Tiêu đề', hint: 'Tìm theo tiêu đề, mô tả, phòng họp, người ghi' },
    { id: 'content', label: 'Nội dung', hint: 'Tìm trong lời nói (transcript) và bản tóm tắt' },
    { id: 'all', label: 'Tất cả', hint: 'Tìm cả tiêu đề lẫn nội dung' },
];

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
    const seekNonceRef = useRef(0);
    const [pendingConfirm, setPendingConfirm] = useState<{
        title: string;
        message: string;
        confirmLabel: string;
        danger: boolean;
        action: () => void;
    } | null>(null);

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
        void Promise.all([opsApi.listRecordings(), opsApi.getRecordingHealth().catch(() => null)])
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
        return () => { cancelled = true; };
    }, []);

    const terms = useMemo(() => queryTerms(search), [search]);

    useEffect(() => {
        let cancelled = false;
        if (searchMode === 'title' || !terms.length) {
            queueMicrotask(() => { if (!cancelled) setHits(null); });
            return () => { cancelled = true; };
        }
        const t = setTimeout(() => {
            setSearching(true);
            opsApi
                .searchRecordings(search.trim(), searchMode)
                .then((r) => { if (!cancelled) setHits(new Map(r.items.map((h) => [h.recording.id, h]))); })
                .catch((err: unknown) => { if (!cancelled) setError(getErrorMessage(err)); })
                .finally(() => { if (!cancelled) setSearching(false); });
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

    const anyWorking = items.some(isRecordingWorking);
    useEffect(() => {
        if (!anyWorking) return;
        let cancelled = false;
        const t = setInterval(() => {
            void opsApi.listRecordings().then((next) => { if (!cancelled) setItems(next); }).catch(() => undefined);
        }, 4000);
        return () => {
            cancelled = true;
            clearInterval(t);
        };
    }, [anyWorking]);

    const selected = useMemo(() => items.find((r) => r.id === selectedId) ?? null, [items, selectedId]);
    const selectedTranscriptState = selected?.transcript?.state;
    const selectedTranscriptUpdatedAt = selected?.transcript?.updatedAt;
    const selectedSummaryState = selected?.summary?.state;

    useEffect(() => {
        let cancelled = false;
        if (!selectedId || selectedTranscriptState !== 'done') {
            queueMicrotask(() => { if (!cancelled) setTranscript(null); });
            return () => { cancelled = true; };
        }
        opsApi
            .getTranscript(selectedId)
            .then((t) => { if (!cancelled) setTranscript(t); })
            .catch(() => { if (!cancelled) setTranscript(null); });
        return () => { cancelled = true; };
    }, [selectedId, selectedSummaryState, selectedTranscriptState, selectedTranscriptUpdatedAt]);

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
            const updated = await opsApi.updateRecording(selected.id, { title: editTitle, description: editDesc });
            setItems((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
            setEditing(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = (rec: RecordingInfo) => {
        setPendingConfirm({
            title: 'Xóa bản ghi hình',
            message: `Xóa vĩnh viễn bản ghi "${rec.title}" khỏi máy chủ Recording?`,
            confirmLabel: 'Xóa vĩnh viễn',
            danger: true,
            action: () => {
                setError(null);
                void opsApi
                    .deleteRecording(rec.id)
                    .then(() => {
                        setItems((prev) => prev.filter((r) => r.id !== rec.id));
                        if (selectedId === rec.id) setSelectedId(null);
                    })
                    .catch((err) => setError(getErrorMessage(err)));
            },
        });
    };

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="flex justify-start items-center gap-2.5 flex-wrap shrink-0">
                <div className="ops-search-box flex-[1_1_240px] max-w-[380px] h-[var(--ctrl-md)]">
                    <Search size={13} className="text-[var(--text-dim)] shrink-0" aria-hidden="true" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] outline-none w-full"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Tìm kiếm bản ghi hình"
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
                            onClick={() => { setSearch(''); searchInputRef.current?.focus(); }}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa tìm kiếm bản ghi"
                        >
                            <X size={12} aria-hidden="true" />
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
                            {m.id === 'title' ? <Film size={12} aria-hidden="true" /> : m.id === 'content' ? <FileText size={12} aria-hidden="true" /> : <Search size={12} aria-hidden="true" />}{' '}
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
                            <Sparkles size={11} aria-hidden="true" /> {engineInfo.engine ? 'Transcript tự động' : 'Chưa bật transcript'}
                        </span>
                    )}
                    {diskFreePct !== null && (
                        <span
                            className={`ops-badge ${diskFreePct < 15 ? 'ops-badge--red' : 'ops-badge--emerald'}`}
                            title="Dung lượng ổ đĩa trống trên máy chủ Recording"
                        >
                            <HardDrive size={11} aria-hidden="true" /> Trống {diskFreePct}% đĩa
                        </span>
                    )}
                    <button type="button" disabled={loading} onClick={() => void load()} className="ops-btn ops-btn--sm">
                        <RefreshCw size={12} aria-hidden="true" /> {loading ? 'Đang tải...' : 'Làm mới'}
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
                <RecordingPlayerDrawer
                    selected={selected}
                    segIndex={segIndex}
                    onSelectSegment={setSegIndex}
                    transcript={transcript}
                    seek={seek}
                    playTime={playTime}
                    onPlayTime={setPlayTime}
                    panelQuery={panelQuery}
                    canEdit={canEdit}
                    txBusy={txBusy}
                    editing={editing}
                    editTitle={editTitle}
                    editDesc={editDesc}
                    saving={saving}
                    onStartEdit={() => setEditing(true)}
                    onCancelEdit={() => setEditing(false)}
                    onEditTitleChange={setEditTitle}
                    onEditDescChange={setEditDesc}
                    onSaveMeta={() => void handleSaveMeta()}
                    onClose={() => setSelectedId(null)}
                    onSeek={seekTo}
                    onTranscribe={() => runTranscriptJob('transcribe')}
                    onSummarize={() => runTranscriptJob('summarize')}
                />
            )}

            <RecordingsTable
                filtered={filtered}
                hits={hits}
                selectedId={selectedId}
                searchMode={searchMode}
                terms={terms}
                loading={loading}
                searching={searching}
                canEdit={canEdit}
                canDelete={canDelete}
                txBusy={txBusy}
                hasSelected={Boolean(selected)}
                onOpenRecording={openRecording}
                onTranscribe={(rec) => runTranscriptJob('transcribe', rec)}
                onDelete={handleDelete}
            />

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
