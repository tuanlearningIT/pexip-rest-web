import { useCallback, useRef, useState, type FC } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import type { CdrConferenceRecord, CdrParticipantRecord } from '@contracts/cluster';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    useCdrConferencesQuery,
    useCdrParticipantsQuery,
    type CdrConferencesParams,
} from '@/queries';
import { formatRoleLabel, getErrorMessage, safeTrim } from '@/utils/formatters';

const TH_CLASS = '';
const TD_CLASS = '';
const EMPTY_CDR_CONFS: CdrConferenceRecord[] = [];
const EMPTY_CDR_PARTS: CdrParticipantRecord[] = [];

function formatSec(sec: number): string {
    const s = Math.max(0, Math.round(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? `${h}g ${m}p` : `${m}p ${r}s`;
}

export const CdrHistoryView: FC = () => {
    const [selectedConfName, setSelectedConfName] = useState<string | null>(null);
    const [q, setQ] = useState('');
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [appliedParams, setAppliedParams] = useState<CdrConferencesParams>({ limit: 200 });

    const confsQuery = useCdrConferencesQuery(appliedParams);
    const partsQuery = useCdrParticipantsQuery(
        { conferenceName: selectedConfName ?? undefined, limit: 200 },
        Boolean(selectedConfName)
    );

    const confs = confsQuery.data ?? EMPTY_CDR_CONFS;
    const parts = partsQuery.data ?? EMPTY_CDR_PARTS;
    const {
        containerRef: confsScrollRef,
        handleScroll: handleConfsScroll,
        visibleItems: visibleConfs,
        topSpacerHeight: confsTopSpacer,
        bottomSpacerHeight: confsBottomSpacer,
    } = useListVirtualizer(confs, {
        rowHeight: 36,
        threshold: 20,
        overscan: 5,
        resetKey: `${appliedParams.q ?? ''}:${appliedParams.from ?? ''}:${appliedParams.to ?? ''}`,
    });
    const {
        containerRef: partsScrollRef,
        handleScroll: handlePartsScroll,
        visibleItems: visibleParts,
        topSpacerHeight: partsTopSpacer,
        bottomSpacerHeight: partsBottomSpacer,
    } = useListVirtualizer(parts, {
        rowHeight: 34,
        threshold: 20,
        overscan: 5,
        resetKey: selectedConfName ?? '',
    });
    const loading = confsQuery.isLoading || confsQuery.isFetching;
    const error =
        (confsQuery.error ? getErrorMessage(confsQuery.error) : null) ??
        (partsQuery.error ? getErrorMessage(partsQuery.error) : null);

    const loadConfs = useCallback(async () => {
        const nextParams: CdrConferencesParams = {
            q: safeTrim(q) || undefined,
            from: fromDate ? `${fromDate}T00:00:00` : undefined,
            to: toDate ? `${toDate}T23:59:59` : undefined,
            limit: 200,
        };
        const same =
            nextParams.q === appliedParams.q &&
            nextParams.from === appliedParams.from &&
            nextParams.to === appliedParams.to;
        if (same) {
            await confsQuery.refetch();
        } else {
            setAppliedParams(nextParams);
        }
    }, [appliedParams, confsQuery, fromDate, q, toDate]);

    const openDetails = (confName: string) => {
        setSelectedConfName(confName);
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
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="flex items-center gap-2 flex-wrap shrink-0">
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

            <div
                ref={confsScrollRef}
                onScroll={handleConfsScroll}
                className={`rmx-table-wrap flex-1 min-h-[220px] ${selectedConfName ? 'max-h-[42vh]' : ''}`}
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Phòng họp</th>
                            <th className={TH_CLASS}>Bắt đầu (UTC)</th>
                            <th className={TH_CLASS}>Kết thúc (UTC)</th>
                            <th className={TH_CLASS}>Thời lượng</th>
                            <th className={TH_CLASS}>Số điểm cầu</th>
                            <th className={TH_CLASS}>Chi tiết</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={6} rowHeight={36} count={8} />
                        ) : confs.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    Không có bản ghi lịch sử nào.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={confsTopSpacer} rowHeight={36} />
                            {visibleConfs.map((c) => (
                                <tr
                                    key={c.id}
                                    className={selectedConfName === c.name ? 'bg-[var(--badge-sky-bg)]' : undefined}
                                >
                                    <td className={TD_CLASS}><strong>{c.name}</strong></td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{c.start_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{c.end_time.replace('T', ' ').slice(0, 19)}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>{formatSec(c.duration)}</td>
                                    <td className={`${TD_CLASS} ops-tabular`}>
                                        <span className="ops-badge ops-badge--sky">
                                            {c.participant_count ?? 0}
                                        </span>
                                    </td>
                                    <td className={TD_CLASS}>
                                        <button type="button" onClick={() => void openDetails(c.name)} className="ops-btn ops-btn--xs">
                                            Xem điểm cầu
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            <VirtualSpacerRow colSpan={6} height={confsBottomSpacer} rowHeight={36} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>

            {selectedConfName && (
                <div className="ops-subpanel p-3 shrink-0">
                    <strong className="text-[12.5px] text-[var(--text-primary)] block mb-2">
                        Chi tiết điểm cầu tham gia phòng "{selectedConfName}" ({parts.length})
                    </strong>
                    <div
                        ref={partsScrollRef}
                        onScroll={handlePartsScroll}
                        className="rmx-table-wrap max-h-[340px]"
                    >
                        <table className="rmx-table">
                            <thead>
                                <tr>
                                    <th className={TH_CLASS}>Tên hiển thị</th>
                                    <th className={TH_CLASS}>Địa chỉ</th>
                                    <th className={TH_CLASS}>Giao thức</th>
                                    <th className={TH_CLASS}>Vai trò</th>
                                    <th className={TH_CLASS}>Thời lượng</th>
                                    <th className={TH_CLASS}>Lý do ngắt</th>
                                </tr>
                            </thead>
                            <tbody>
                                {partsQuery.isLoading || partsQuery.isFetching ? (
                                    <TableSkeletonRows columns={6} rowHeight={34} count={6} />
                                ) : (
                                    <>
                                        <VirtualSpacerRow colSpan={6} height={partsTopSpacer} rowHeight={34} />
                                        {visibleParts.map((p) => (
                                            <tr key={p.id}>
                                                <td className={TD_CLASS}>{p.display_name}</td>
                                                <td className={`${TD_CLASS} ops-mono`}>{p.remote_alias}</td>
                                                <td className={TD_CLASS}>{p.protocol}</td>
                                                <td className={TD_CLASS}>{formatRoleLabel(p.role)}</td>
                                                <td className={`${TD_CLASS} ops-tabular`}>{formatSec(p.duration)}</td>
                                                <td className={TD_CLASS}>{p.disconnect_reason || '—'}</td>
                                            </tr>
                                        ))}
                                        <VirtualSpacerRow colSpan={6} height={partsBottomSpacer} rowHeight={34} />
                                    </>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
};
