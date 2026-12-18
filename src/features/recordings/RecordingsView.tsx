import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { FileText, Film, HardDrive, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type {
    RecordingInfo,
    RecordingSearchHit,
    RecordingSearchMode,
} from '@contracts/recording';
import { foldText, matchesAll, queryTerms } from '@contracts/textSearch';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useOpsAuth } from '@/context/OpsBackendContext';
import {
    useDeleteRecordingMutation,
    useRecordingHealthQuery,
    useRecordingSearchQuery,
    useRecordingsListQuery,
    useRecordingTranscriptQuery,
    useSummarizeRecordingMutation,
    useTranscribeRecordingMutation,
    useUpdateRecordingMutation,
} from '@/queries';
import { getErrorMessage, safeTrim } from '@/utils/formatters';
import { RecordingPlayerDrawer } from './RecordingPlayerDrawer';
import { isRecordingWorking } from './recordingFormatters';
import { RecordingsTable } from './RecordingsTable';

const SEARCH_MODES: { id: RecordingSearchMode; label: string; hint: string }[] = [
    { id: 'title', label: 'Tiêu đề', hint: 'Tìm theo tiêu đề, mô tả, phòng họp, người ghi' },
    { id: 'content', label: 'Nội dung', hint: 'Tìm trong lời nói (transcript) và bản tóm tắt' },
    { id: 'all', label: 'Tất cả', hint: 'Tìm cả tiêu đề lẫn nội dung' },
];

const EMPTY_RECORDINGS: RecordingInfo[] = [];

export const RecordingsView: FC = () => {
    const { hasPerm } = useOpsAuth();
    const canEdit = hasPerm('recordings.edit');
    const canDelete = hasPerm('recordings.delete');

    const [actionError, setActionError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [searchMode, setSearchMode] = useState<RecordingSearchMode>('title');
    const [seek, setSeek] = useState<{ time: number; nonce: number } | null>(null);
    const [playTime, setPlayTime] = useState(0);
    const [panelQuery, setPanelQuery] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [segIndex, setSegIndex] = useState(0);
    const [editing, setEditing] = useState(false);
    const [editTitle, setEditTitle] = useState('');
    const [editDesc, setEditDesc] = useState('');
    const seekNonceRef = useRef(0);
    const [pendingConfirm, setPendingConfirm] = useState<{
        title: string;
        message: string;
        confirmLabel: string;
        danger: boolean;
        action: () => void;
    } | null>(null);

    const recordingsQuery = useRecordingsListQuery({
        refetchInterval: (list) => (list?.some(isRecordingWorking) ? 4000 : false),
    });
    const healthQuery = useRecordingHealthQuery();

    const items = recordingsQuery.data ?? EMPTY_RECORDINGS;
    const loading = recordingsQuery.isLoading || recordingsQuery.isFetching;
    const diskFreePct = healthQuery.data?.freePercent ?? null;
    const engineInfo = healthQuery.data?.transcription ?? null;

    const terms = useMemo(() => queryTerms(search), [search]);

    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedSearch(search), 350);
        return () => window.clearTimeout(timer);
    }, [search]);

    const searchQuery = useRecordingSearchQuery(
        debouncedSearch,
        searchMode,
        searchMode !== 'title' && terms.length > 0
    );

    const hits = useMemo<Map<string, RecordingSearchHit> | null>(() => {
        if (searchMode === 'title' || !terms.length) return null;
        const resultItems = searchQuery.data?.items;
        if (!resultItems) return null;
        return new Map(resultItems.map((h) => [h.recording.id, h]));
    }, [searchMode, searchQuery.data, terms.length]);

    const searching =
        searchMode !== 'title' &&
        terms.length > 0 &&
        (debouncedSearch !== search || searchQuery.isFetching);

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

    const selected = useMemo(() => items.find((r) => r.id === selectedId) ?? null, [items, selectedId]);
    const selectedTranscriptState = selected?.transcript?.state;
    const selectedTranscriptRevision = `${selected?.transcript?.updatedAt ?? ''}-${selected?.summary?.state ?? ''}`;

    const transcriptQuery = useRecordingTranscriptQuery(
        selectedId,
        selectedTranscriptState === 'done',
        selectedTranscriptRevision
    );
    const transcript =
        selectedId && selectedTranscriptState === 'done'
            ? (transcriptQuery.data ?? null)
            : null;

    const updateMutation = useUpdateRecordingMutation();
    const deleteMutation = useDeleteRecordingMutation();
    const transcribeMutation = useTranscribeRecordingMutation();
    const summarizeMutation = useSummarizeRecordingMutation();

    const txBusy = transcribeMutation.isPending || summarizeMutation.isPending;
    const saving = updateMutation.isPending;

    const error =
        actionError ??
        (recordingsQuery.error ? getErrorMessage(recordingsQuery.error) : null) ??
        (searchQuery.error ? getErrorMessage(searchQuery.error) : null);

    const handleRefresh = useCallback(() => {
        setActionError(null);
        void Promise.all([recordingsQuery.refetch(), healthQuery.refetch()]);
    }, [healthQuery, recordingsQuery]);

    const openRecording = (rec: RecordingInfo, at?: { segment: number; time: number }) => {
        if (rec.id !== selectedId) {
            setPlayTime(0);
        }
        setSelectedId(rec.id);
        const idx = at ? Math.max(0, rec.segments.findIndex((s) => s.index === at.segment)) : 0;
        setSegIndex(idx);
        setSeek(at ? { time: at.time, nonce: ++seekNonceRef.current } : null);
        setPanelQuery(at && searchMode !== 'title' ? safeTrim(search) : '');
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
        setActionError(null);
        try {
            if (kind === 'transcribe') {
                await transcribeMutation.mutateAsync(target.id);
            } else {
                await summarizeMutation.mutateAsync(target.id);
            }
        } catch (err) {
            setActionError(getErrorMessage(err));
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
        setActionError(null);
        try {
            await updateMutation.mutateAsync({
                id: selected.id,
                patch: { title: editTitle, description: editDesc },
            });
            setEditing(false);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const handleDelete = (rec: RecordingInfo) => {
        setPendingConfirm({
            title: 'Xóa bản ghi hình',
            message: `Xóa vĩnh viễn bản ghi "${rec.title}" khỏi máy chủ Recording?`,
            confirmLabel: 'Xóa vĩnh viễn',
            danger: true,
            action: () => {
                setActionError(null);
                void deleteMutation
                    .mutateAsync(rec.id)
                    .then(() => {
                        if (selectedId === rec.id) setSelectedId(null);
                    })
                    .catch((err) => setActionError(getErrorMessage(err)));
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
                    <button type="button" disabled={loading} onClick={handleRefresh} className="ops-btn ops-btn--sm">
                        <RefreshCw size={12} className={loading ? 'ops-spin' : undefined} aria-hidden="true" /> {loading ? 'Đang tải...' : 'Làm mới'}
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
                loading={recordingsQuery.isLoading}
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
