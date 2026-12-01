import { useCallback, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { CdrConferenceRecord, CdrParticipantRecord } from '@contracts/cluster';
import { opsApi } from '@/services';
import { formatRoleLabel, getErrorMessage } from '@/utils/formatters';

function formatSec(sec: number): string {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? `${h}g ${m}p` : `${m}p ${r}s`;
}

export const CdrHistoryView: FC = () => {
    const [confs, setConfs] = useState<CdrConferenceRecord[]>([]);
    const [selectedConfName, setSelectedConfName] = useState<string | null>(null);
    const [parts, setParts] = useState<CdrParticipantRecord[]>([]);
    const [q, setQ] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const loadConfs = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const list = await opsApi.queryCdrConferences({
                q: q.trim() || undefined,
                from: fromDate ? `${fromDate}T00:00:00` : undefined,
                to: toDate ? `${toDate}T23:59:59` : undefined,
                limit: 200,
            });
            setConfs(list);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [fromDate, q, toDate]);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .queryCdrConferences({ limit: 200 })
            .then((list) => {
                if (!cancelled) {
                    setConfs(list);
                    setError(null);
                }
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

    const detailReqSeqRef = useRef(0);

    const openDetails = async (confName: string) => {
        const reqSeq = ++detailReqSeqRef.current;
        setSelectedConfName(confName);
        setError(null);
        try {
            const list = await opsApi.queryCdrParticipants({ conferenceName: confName, limit: 200 });
            if (detailReqSeqRef.current === reqSeq) setParts(list);
        } catch (err) {
            if (detailReqSeqRef.current === reqSeq) setError(getErrorMessage(err));
        }
    };

    const handleExportCsv = () => {
        const header = ['Phòng họp', 'Loại', 'Bắt đầu', 'Kết thúc', 'Thời lượng (s)', 'Số điểm cầu'];
        const rows = confs.map((c) => [c.name, c.service_type, c.start_time, c.end_time, c.duration, c.participant_count]);
        const csv = '\uFEFF' + [header, ...rows].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pexip-cdr-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={styles.toolbar}>
                <div className="ops-search-box" style={{ flex: '1 1 200px', height: 30 }}>
                    <Search size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input"
                        style={styles.searchInput}
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Tìm tên phòng họp trong lịch sử CDR..."
                    />
                    {q && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                setQ('');
                                searchInputRef.current?.focus();
                            }}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa tìm kiếm lịch sử CDR"
                        >
                            <X size={11} />
                        </button>
                    )}
                </div>
                <input className="ops-input ops-input--sm" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
                <input className="ops-input ops-input--sm" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
                <button type="button" disabled={loading} onClick={() => void loadConfs()} className="ops-btn ops-btn--sm ops-btn--primary">
                    <RefreshCw size={12} /> Tra cứu ({confs.length})
                </button>
                <button type="button" disabled={confs.length === 0} onClick={handleExportCsv} className="ops-btn ops-btn--sm">
                    <Download size={12} /> Xuất CSV
                </button>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Phòng họp</th>
                            <th style={styles.th}>Bắt đầu (UTC)</th>
                            <th style={styles.th}>Kết thúc (UTC)</th>
                            <th style={styles.th}>Thời lượng</th>
                            <th style={styles.th}>Chi tiết</th>
                        </tr>
                    </thead>
                    <tbody>
                        {confs.length === 0 ? (
                            <tr>
                                <td colSpan={5} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)' }}>
                                    {loading ? 'Đang truy vấn Pexip History API...' : 'Không có bản ghi lịch sử nào.'}
                                </td>
                            </tr>
                        ) : (
                            confs.map((c) => (
                                <tr key={c.id} style={{ backgroundColor: selectedConfName === c.name ? 'var(--badge-sky-bg)' : undefined }}>
                                    <td style={styles.td}><strong>{c.name}</strong></td>
                                    <td style={styles.td} className="ops-tabular">{c.start_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td style={styles.td} className="ops-tabular">{c.end_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td style={styles.td} className="ops-tabular">{formatSec(c.duration)}</td>
                                    <td style={styles.td}>
                                        <button type="button" onClick={() => void openDetails(c.name)} className="ops-btn ops-btn--xs">
                                            Xem điểm cầu
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {selectedConfName && (
                <div className="ops-subpanel" style={{ padding: 12 }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)', display: 'block', marginBottom: 8 }}>
                        Chi tiết điểm cầu tham gia phòng "{selectedConfName}" ({parts.length})
                    </strong>
                    <div style={{ overflowX: 'auto', maxHeight: 240, overflowY: 'auto' }}>
                        <table style={styles.table}>
                            <thead>
                                <tr>
                                    <th style={styles.th}>Tên hiển thị</th>
                                    <th style={styles.th}>Alias</th>
                                    <th style={styles.th}>Giao thức</th>
                                    <th style={styles.th}>Vai trò</th>
                                    <th style={styles.th}>Thời lượng</th>
                                    <th style={styles.th}>Lý do ngắt</th>
                                </tr>
                            </thead>
                            <tbody>
                                {parts.map((p) => (
                                    <tr key={p.id}>
                                        <td style={styles.td}>{p.display_name}</td>
                                        <td style={styles.td} className="ops-mono">{p.remote_alias}</td>
                                        <td style={styles.td}>{p.protocol}</td>
                                        <td style={styles.td}>{formatRoleLabel(p.role)}</td>
                                        <td style={styles.td} className="ops-tabular">{formatSec(p.duration)}</td>
                                        <td style={styles.td}>{p.disconnect_reason || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    toolbar: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    searchInput: { border: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: 12, outline: 'none', width: '100%' },
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', maxHeight: 300, overflowY: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
    th: {
        textAlign: 'left',
        padding: '8px 10px',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border-subtle)',
        position: 'sticky',
        top: 0,
    },
    td: { padding: '7px 10px', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-primary)' },
};
