import { useCallback, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { AuditEntry } from '@contracts/recording';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

function csvCell(val: unknown): string {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
}

export const AuditView: FC = () => {
    const [entries, setEntries] = useState<AuditEntry[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [q, setQ] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [userFilter, setUserFilter] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const from = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : undefined;
            const to = toDate ? new Date(`${toDate}T23:59:59`).getTime() : undefined;
            const res = await opsApi.queryAudit({
                from,
                to,
                user: userFilter.trim() || undefined,
                q: q.trim() || undefined,
                limit: 500,
            });
            setEntries(res.entries);
            setTotal(res.total);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, [fromDate, q, toDate, userFilter]);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .queryAudit({ limit: 500 })
            .then((res) => {
                if (!cancelled) {
                    setEntries(res.entries);
                    setTotal(res.total);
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

    const handleExportCsv = () => {
        const header = ['Thời gian', 'Người thực hiện', 'Hành động', 'Đối tượng', 'Chi tiết', 'IP'];
        const rows = entries.map((e) => [
            new Date(e.time).toLocaleString('vi-VN', { hour12: false }),
            e.user,
            e.action,
            e.target,
            e.detail ?? '',
            e.ip ?? '',
        ]);
        const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pexip-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={styles.toolbar}>
                <div className="ops-search-box" style={{ flex: '1 1 200px', height: 30 }}>
                    <Search size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input"
                        style={styles.searchInput}
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Lọc hành động, phòng họp, chi tiết..."
                    />
                    {q && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                setQ('');
                                searchInputRef.current?.focus();
                            }}
                            title="Xóa từ khóa lọc"
                            aria-label="Xóa lọc nhật ký kiểm toán"
                        >
                            <X size={11} />
                        </button>
                    )}
                </div>
                <input
                    className="ops-input ops-input--sm"
                    style={{ width: 130 }}
                    value={userFilter}
                    onChange={(e) => setUserFilter(e.target.value)}
                    placeholder="Username..."
                />
                <input
                    className="ops-input ops-input--sm"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    title="Từ ngày"
                />
                <input
                    className="ops-input ops-input--sm"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    title="Đến ngày"
                />
                <button
                    type="button"
                    disabled={loading}
                    onClick={() => void load()}
                    className="ops-btn ops-btn--sm ops-btn--primary"
                >
                    <RefreshCw size={12} /> Lọc ({entries.length}/{total})
                </button>
                <button
                    type="button"
                    disabled={entries.length === 0}
                    onClick={handleExportCsv}
                    className="ops-btn ops-btn--sm"
                >
                    <Download size={12} /> Xuất CSV
                </button>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Thời gian</th>
                            <th style={styles.th}>Tài khoản</th>
                            <th style={styles.th}>Hành động</th>
                            <th style={styles.th}>Đối tượng</th>
                            <th style={styles.th}>Chi tiết</th>
                            <th style={styles.th}>IP</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)', padding: 18 }}>
                                    {loading ? 'Đang đọc nhật ký...' : 'Không có dòng nhật ký nào khớp bộ lọc.'}
                                </td>
                            </tr>
                        ) : (
                            entries.map((e, i) => (
                                <tr key={`${e.time}-${i}`}>
                                    <td style={styles.td} className="ops-tabular">
                                        {new Date(e.time).toLocaleString('vi-VN', { hour12: false })}
                                    </td>
                                    <td style={styles.td}>
                                        <span className="ops-badge">{e.user}</span>
                                    </td>
                                    <td style={styles.td} className="ops-mono">
                                        {e.action}
                                    </td>
                                    <td style={styles.td}>{e.target || '—'}</td>
                                    <td style={{ ...styles.td, maxWidth: 320, wordBreak: 'break-word', color: 'var(--text-secondary)' }}>
                                        {e.detail || '—'}
                                    </td>
                                    <td style={styles.td} className="ops-mono">
                                        {e.ip || '—'}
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
    tableWrap: { overflowX: 'auto', maxHeight: 460, overflowY: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
    th: {
        textAlign: 'left',
        padding: '8px 10px',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border-subtle)',
        position: 'sticky',
        top: 0,
        whiteSpace: 'nowrap',
    },
    td: {
        padding: '7px 10px',
        borderBottom: '1px solid var(--border-subtle)',
        color: 'var(--text-primary)',
    },
};
