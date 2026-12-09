import { useCallback, useEffect, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { CdrConferenceRecord, CdrParticipantRecord } from '@contracts/cluster';
import { opsApi } from '@/services';
import { formatRoleLabel, getErrorMessage } from '@/utils/formatters';

const TH_CLASS =
    'text-left px-2.5 py-2 bg-[var(--surface-sub)] text-[var(--text-muted)] border-b border-[var(--border-subtle)] sticky top-0';
const TD_CLASS = 'px-2.5 py-[7px] border-b border-[var(--border-subtle)] text-[var(--text-primary)]';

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
        <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2 flex-wrap">
                <div className="ops-search-box flex-[1_1_200px] h-[30px]">
                    <Search size={12} className="text-[var(--text-dim)] shrink-0" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[12px] outline-none w-full"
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

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div className="overflow-x-auto max-h-[300px] overflow-y-auto border border-[var(--border-subtle)]">
                <table className="w-full border-collapse text-[12px]">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Phòng họp</th>
                            <th className={TH_CLASS}>Bắt đầu (UTC)</th>
                            <th className={TH_CLASS}>Kết thúc (UTC)</th>
                            <th className={TH_CLASS}>Thời lượng</th>
                            <th className={TH_CLASS}>Chi tiết</th>
                        </tr>
                    </thead>
                    <tbody>
                        {confs.length === 0 ? (
                            <tr>
                                <td colSpan={5} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    {loading ? 'Đang truy vấn Pexip History API...' : 'Không có bản ghi lịch sử nào.'}
                                </td>
                            </tr>
                        ) : (
                            confs.map((c) => (
                                <tr
                                    key={c.id}
                                    className={selectedConfName === c.name ? 'bg-[var(--badge-sky-bg)]' : undefined}
                                >
                                    <td className={TD_CLASS}><strong>{c.name}</strong></td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{c.start_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{c.end_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{formatSec(c.duration)}</td>
                                    <td className={TD_CLASS}>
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
                <div className="ops-subpanel p-3">
                    <strong className="text-[12.5px] text-[var(--text-primary)] block mb-2">
                        Chi tiết điểm cầu tham gia phòng "{selectedConfName}" ({parts.length})
                    </strong>
                    <div className="overflow-x-auto max-h-[240px] overflow-y-auto">
                        <table className="w-full border-collapse text-[12px]">
                            <thead>
                                <tr>
                                    <th className={TH_CLASS}>Tên hiển thị</th>
                                    <th className={TH_CLASS}>Alias</th>
                                    <th className={TH_CLASS}>Giao thức</th>
                                    <th className={TH_CLASS}>Vai trò</th>
                                    <th className={TH_CLASS}>Thời lượng</th>
                                    <th className={TH_CLASS}>Lý do ngắt</th>
                                </tr>
                            </thead>
                            <tbody>
                                {parts.map((p) => (
                                    <tr key={p.id}>
                                        <td className={TD_CLASS}>{p.display_name}</td>
                                        <td className={`${TD_CLASS} ops-mono`}>{p.remote_alias}</td>
                                        <td className={TD_CLASS}>{p.protocol}</td>
                                        <td className={TD_CLASS}>{formatRoleLabel(p.role)}</td>
                                        <td className={`${TD_CLASS} ops-tabular`}>{formatSec(p.duration)}</td>
                                        <td className={TD_CLASS}>{p.disconnect_reason || '—'}</td>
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
