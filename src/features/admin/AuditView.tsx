import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { AuditEntry } from '@contracts/recording';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

const TH_CLASS = '';
const TD_CLASS = '';

function csvCell(val: unknown): string {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
}

export const AuditView: FC = () => {
    const [entries, setEntries] = useState<AuditEntry[]>([]);
    const [total, setTotal] = useState(0);
    const [truncated, setTruncated] = useState(false);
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
            setEntries(Array.isArray(res?.entries) ? res.entries : []);
            setTotal(typeof res?.total === 'number' ? res.total : 0);
            setTruncated(Boolean(res?.truncated));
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
                    setEntries(Array.isArray(res?.entries) ? res.entries : []);
                    setTotal(typeof res?.total === 'number' ? res.total : 0);
                    setTruncated(Boolean(res?.truncated));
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
        <div className="flex flex-col gap-2.5 flex-1 min-h-0">
            <div className="flex items-center gap-2 flex-wrap shrink-0">
                <div className="ops-search-box flex-[1_1_200px] h-[30px]">
                    <Search size={12} className="text-[var(--text-dim)] shrink-0" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[12px] outline-none w-full"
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
                    className="ops-input ops-input--sm w-[130px]"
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

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            {truncated && (
                <div className="px-2.5 py-1.5 bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] text-[12px]">
                    Nhật ký kiểm toán vượt giới hạn đọc nhanh (16 MB/file) — kết quả chỉ bao gồm các bản ghi gần nhất. Hãy thu hẹp bộ lọc hoặc kiểm tra tệp lưu trữ trên máy chủ nếu cần tra cứu sâu hơn.
                </div>
            )}

            <div className="rmx-table-wrap flex-1 min-h-[240px]">
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Thời gian</th>
                            <th className={TH_CLASS}>Tài khoản</th>
                            <th className={TH_CLASS}>Hành động</th>
                            <th className={TH_CLASS}>Đối tượng</th>
                            <th className={TH_CLASS}>Chi tiết</th>
                            <th className={TH_CLASS}>IP</th>
                        </tr>
                    </thead>
                    <tbody>
                        {entries.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)] p-[18px]`}>
                                    {loading ? 'Đang đọc nhật ký...' : 'Không có dòng nhật ký nào khớp bộ lọc.'}
                                </td>
                            </tr>
                        ) : (
                            entries.map((e, i) => (
                                <tr key={`${e.time}-${i}`}>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        {new Date(e.time).toLocaleString('vi-VN', { hour12: false })}
                                    </td>
                                    <td className={TD_CLASS}>
                                        <span className="ops-badge">{e.user}</span>
                                    </td>
                                    <td className={`${TD_CLASS} ops-mono`}>
                                        {e.action}
                                    </td>
                                    <td className={TD_CLASS}>{e.target || '—'}</td>
                                    <td className={`${TD_CLASS} max-w-[320px] break-words text-[var(--text-secondary)]`}>
                                        {e.detail || '—'}
                                    </td>
                                    <td className={`${TD_CLASS} ops-mono`}>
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
