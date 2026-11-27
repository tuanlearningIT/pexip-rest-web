import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    Edit3,
    Film,
    HardDrive,
    RefreshCw,
    Save,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import type { RecordingInfo } from '@contracts/recording';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';
import { DualVideoPlayer } from './DualVideoPlayer';
import { formatBytes, formatDuration } from './recordingFormatters';

const RECORDING_STATE_LABELS: Record<RecordingInfo['state'], string> = {
    waiting: 'Đang chờ',
    recording: 'Đang ghi',
    finalizing: 'Đang chốt file',
    done: 'Hoàn tất',
    error: 'Lỗi',
};

export const RecordingsView: FC = () => {
    const { hasPerm } = useOpsAuth();
    const canEdit = hasPerm('recordings.edit');
    const canDelete = hasPerm('recordings.delete');

    const [items, setItems] = useState<RecordingInfo[]>([]);
    const [diskFreePct, setDiskFreePct] = useState<number | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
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
            if (health) setDiskFreePct(health.freePercent);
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
                if (health) setDiskFreePct(health.freePercent);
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

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return items;
        return items.filter(
            (r) =>
                r.title.toLowerCase().includes(q) ||
                r.conferenceName.toLowerCase().includes(q) ||
                (r.startedBy || '').toLowerCase().includes(q)
        );
    }, [items, search]);

    const selected = useMemo(
        () => items.find((r) => r.id === selectedId) ?? null,
        [items, selectedId]
    );

    const openRecording = (rec: RecordingInfo) => {
        setSelectedId(rec.id);
        setSegIndex(0);
        setEditing(false);
        setEditTitle(rec.title);
        setEditDesc(rec.description);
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
                        placeholder="Tìm theo tiêu đề, tên phòng, người ghi..."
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
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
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
                        <DualVideoPlayer key={`${selected.id}-${activeSegment.index}`} recId={selected.id} segment={activeSegment} />
                    ) : (
                        <div style={styles.emptyBox}>Bản ghi chưa có đoạn video hoàn chỉnh.</div>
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
                            <th style={styles.th}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.length === 0 ? (
                            <tr>
                                <td colSpan={9} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                                    {loading ? 'Đang tải thư viện bản ghi...' : 'Chưa có bản ghi hình nào.'}
                                </td>
                            </tr>
                        ) : (
                            filtered.map((rec) => (
                                <tr
                                    key={rec.id}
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
                                            {rec.title}
                                        </button>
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
                                        <div style={{ display: 'flex', gap: 5 }}>
                                            <button
                                                type="button"
                                                onClick={() => openRecording(rec)}
                                                className="ops-btn ops-btn--xs ops-btn--primary"
                                            >
                                                Xem
                                            </button>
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
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    toolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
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
