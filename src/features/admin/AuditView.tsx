import { useCallback, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { AuditEntry } from '@contracts/recording';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { useAuditQuery, type AuditQueryParams } from '@/queries';
import { getErrorMessage, safeTrim } from '@/utils/formatters';

const AUDIT_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

const EMPTY_AUDIT_ENTRIES: AuditEntry[] = [];

function csvCell(val: unknown): string {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
}

export const AuditView: FC = () => {
    const [q, setQ] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [userFilter, setUserFilter] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [appliedParams, setAppliedParams] = useState<AuditQueryParams>({ limit: 500 });

    const auditQuery = useAuditQuery(appliedParams);
    const entries = Array.isArray(auditQuery.data?.entries)
        ? auditQuery.data.entries
        : EMPTY_AUDIT_ENTRIES;
    const {
        containerRef: auditScrollRef,
        handleScroll: handleAuditScroll,
        visibleItems: visibleEntries,
        topSpacerHeight: auditTopSpacer,
        bottomSpacerHeight: auditBottomSpacer,
    } = useListVirtualizer(entries, {
        rowHeight: 34,
        threshold: 20,
        overscan: 5,
        resetKey: `${appliedParams.from ?? ''}:${appliedParams.to ?? ''}:${appliedParams.user ?? ''}:${appliedParams.q ?? ''}`,
    });
    const total = typeof auditQuery.data?.total === 'number' ? auditQuery.data.total : 0;
    const truncated = Boolean(auditQuery.data?.truncated);
    const loading = auditQuery.isLoading || auditQuery.isFetching;
    const error = auditQuery.error ? getErrorMessage(auditQuery.error) : null;

    const load = useCallback(async () => {
        const from = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : undefined;
        const to = toDate ? new Date(`${toDate}T23:59:59`).getTime() : undefined;
        const nextParams: AuditQueryParams = {
            from,
            to,
            user: safeTrim(userFilter) || undefined,
            q: safeTrim(q) || undefined,
            limit: 500,
        };
        const same =
            nextParams.from === appliedParams.from &&
            nextParams.to === appliedParams.to &&
            nextParams.user === appliedParams.user &&
            nextParams.q === appliedParams.q;
        if (same) {
            await auditQuery.refetch();
        } else {
            setAppliedParams(nextParams);
        }
    }, [appliedParams, auditQuery, fromDate, q, toDate, userFilter]);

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
                    placeholder="Tài khoản..."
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

            <div
                ref={auditScrollRef}
                onScroll={handleAuditScroll}
                className="rmx-table-wrap flex-1 min-h-[240px]"
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th>Thời gian</th>
                            <th>Tài khoản</th>
                            <th>Hành động</th>
                            <th>Đối tượng</th>
                            <th>Chi tiết</th>
                            <th>IP</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={6} rowHeight={34} count={10} />
                        ) : entries.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="text-center text-[var(--text-muted)] p-[18px]">
                                    Không có dòng nhật ký nào khớp bộ lọc.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={auditTopSpacer} rowHeight={34} />
                            {visibleEntries.map((e, i) => (
                                <tr key={`${e.time}-${e.action}-${i}`} className="ops-virtual-row">
                                    <td className="ops-tabular whitespace-nowrap">
                                        {AUDIT_TIME_FORMATTER.format(new Date(e.time))}
                                    </td>
                                    <td>
                                        <span className="ops-badge">{e.user}</span>
                                    </td>
                                    <td className="ops-mono whitespace-nowrap">
                                        {e.action}
                                    </td>
                                    <td>{e.target || '—'}</td>
                                    <td className="max-w-[320px] break-words text-[var(--text-secondary)]">
                                        {e.detail || '—'}
                                    </td>
                                    <td className="ops-mono whitespace-nowrap">
                                        {e.ip || '—'}
                                    </td>
                                </tr>
                            ))}
                            <VirtualSpacerRow colSpan={6} height={auditBottomSpacer} rowHeight={34} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};
