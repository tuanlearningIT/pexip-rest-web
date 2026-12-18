import { useCallback, useDeferredValue, useEffect, useMemo, useState, type FC } from 'react';
import {
    CalendarDays,
    Clock,
    Copy,
    ExternalLink,
    Play,
    RefreshCw,
    Search,
    Trash2,
    Users,
    Video,
} from 'lucide-react';
import type { ScheduledMeeting } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    useDeleteScheduleMutation,
    useRunScheduleNowMutation,
    useSchedulesQuery,
} from '@/queries';
import { getErrorMessage, safeTrim } from '@/utils/formatters';

const TH_CLASS = '';
const TD_CLASS = 'align-top';
const EMPTY_SCHEDULES: ScheduledMeeting[] = [];

const SCHEDULE_STATUS_LABELS: Record<ScheduledMeeting['status'], string> = {
    scheduled: 'Đã lên lịch',
    active: 'Đang diễn ra',
    completed: 'Hoàn tất',
    cancelled: 'Đã hủy',
    error: 'Lỗi',
};

function formatDurationMinutes(startAt: number, endAt: number): string {
    const mins = Math.max(0, Math.round((endAt - startAt) / 60_000));
    if (mins < 60) return `${mins} phút`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

function formatDateTimeShort(epochMs: number): string {
    return new Date(epochMs).toLocaleString('vi-VN', {
        hour12: false,
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function formatRelativeStart(s: ScheduledMeeting, nowMs: number): string | null {
    if (s.status === 'active' && s.startedAtActual) {
        return `Đã mở phòng lúc ${formatDateTimeShort(s.startedAtActual)}`;
    }
    if (s.status === 'completed' && s.endedAtActual) {
        return `Đã kết thúc lúc ${formatDateTimeShort(s.endedAtActual)}`;
    }
    if (s.status !== 'scheduled') return null;

    const diffMin = Math.round((s.startAt - nowMs) / 60_000);
    if (diffMin > 60) {
        const h = Math.floor(diffMin / 60);
        const m = diffMin % 60;
        return m > 0 ? `Còn ${h} giờ ${m} phút nữa mở` : `Còn ${h} giờ nữa mở`;
    }
    if (diffMin > 0) return `Còn ${diffMin} phút nữa mở`;
    if (diffMin === 0) return 'Đến giờ mở phòng';
    return `Đã quá giờ mở ${Math.abs(diffMin)} phút`;
}

export interface SchedulerViewProps {
    onOpenCalendar?: () => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
}

export const SchedulerView: FC<SchedulerViewProps> = ({ onOpenCalendar, onOpenOpsConsole }) => {
    const { recorderEnabled } = useOpsAuth();
    const schedulesQuery = useSchedulesQuery();
    const runScheduleMutation = useRunScheduleNowMutation();
    const deleteScheduleMutation = useDeleteScheduleMutation();

    const items = schedulesQuery.data ?? EMPTY_SCHEDULES;
    const loading = schedulesQuery.isLoading || schedulesQuery.isFetching;
    const [actionError, setActionError] = useState<string | null>(null);
    const error = actionError ?? (schedulesQuery.error ? getErrorMessage(schedulesQuery.error) : null);
    const [searchText, setSearchText] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | ScheduledMeeting['status']>('all');
    const [nowMs, setNowMs] = useState(() => Date.now());
    const [deleteTarget, setDeleteTarget] = useState<ScheduledMeeting | null>(null);
    const {
        menu: scheduleMenu,
        menuDomRef: scheduleMenuRef,
        openMenu: openScheduleMenu,
        closeMenu: closeScheduleMenu,
    } = useContextMenu<ScheduledMeeting | null>();

    const load = useCallback(async () => {
        setActionError(null);
        await schedulesQuery.refetch();
        setNowMs(Date.now());
    }, [schedulesQuery]);

    useEffect(() => {
        const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
        return () => window.clearInterval(timer);
    }, []);

    const deferredSearch = useDeferredValue(searchText);

    const filteredItems = useMemo(() => {
        const q = safeTrim(deferredSearch).toLowerCase();
        return items
            .filter((s) => {
                if (statusFilter !== 'all' && s.status !== statusFilter) return false;
                if (!q) return true;
                return (
                    s.title.toLowerCase().includes(q) ||
                    s.vmrAlias.toLowerCase().includes(q) ||
                    s.description.toLowerCase().includes(q) ||
                    s.createdBy.toLowerCase().includes(q)
                );
            })
            .sort((a, b) => b.startAt - a.startAt);
    }, [deferredSearch, items, statusFilter]);

    const {
        containerRef: schedScrollRef,
        handleScroll: handleSchedScroll,
        visibleItems: visibleSchedules,
        topSpacerHeight: schedTopSpacer,
        bottomSpacerHeight: schedBottomSpacer,
    } = useListVirtualizer(filteredItems, {
        rowHeight: 84,
        threshold: 20,
        overscan: 4,
        resetKey: `${statusFilter}:${deferredSearch}`,
    });

    const handleRunNow = useCallback(
        async (s: ScheduledMeeting) => {
            setActionError(null);
            try {
                await runScheduleMutation.mutateAsync(s.id);
                setNowMs(Date.now());
            } catch (err) {
                setActionError(getErrorMessage(err));
            }
        },
        [runScheduleMutation]
    );

    const handleDelete = useCallback(
        async (s: ScheduledMeeting) => {
            setActionError(null);
            try {
                await deleteScheduleMutation.mutateAsync(s.id);
            } catch (err) {
                setActionError(getErrorMessage(err));
            }
        },
        [deleteScheduleMutation]
    );

    const scheduleMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!scheduleMenu) return [];
        const s = scheduleMenu.target;
        if (!s) {
            return [
                ...(onOpenCalendar
                    ? [
                          {
                              id: 'open-cal-empty',
                              label: 'Mở Lịch họp để đặt lịch mới',
                              icon: <CalendarDays size={13} />,
                              onSelect: onOpenCalendar,
                          } satisfies ContextMenuEntry,
                      ]
                    : []),
                {
                    id: 'refresh-schedules',
                    label: 'Làm mới danh sách lịch họp',
                    icon: <RefreshCw size={13} />,
                    onSelect: () => void load(),
                },
            ];
        }

        return [
            { kind: 'header', id: 'hdr-sched', label: `${s.title} (${s.vmrAlias})` },
            {
                id: 'run-sched',
                label: 'Chạy mở phòng ngay bây giờ',
                icon: <Play size={13} className="text-[var(--badge-emerald-text)]" />,
                disabled: s.status === 'active',
                onSelect: () => void handleRunNow(s),
            },
            ...(onOpenOpsConsole
                ? [
                      {
                          id: 'open-ops-sched',
                          label: 'Mở trên bảng điều hành',
                          icon: <ExternalLink size={13} className="text-[var(--text-accent)]" />,
                          onSelect: () => onOpenOpsConsole(s.vmrAlias),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            ...(onOpenCalendar
                ? [
                      {
                          id: 'open-cal-sched',
                          label: 'Xem hoặc chỉnh sửa trên lịch họp',
                          icon: <CalendarDays size={13} className="text-[var(--text-accent)]" />,
                          onSelect: onOpenCalendar,
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            {
                id: 'copy-vmr-sched',
                label: 'Sao chép VMR Alias',
                icon: <Copy size={13} className="text-[var(--text-secondary)]" />,
                hint: s.vmrAlias,
                onSelect: () => void navigator.clipboard?.writeText(s.vmrAlias),
            },
            { kind: 'divider', id: 'div-sched-del' },
            {
                id: 'del-sched',
                label: 'Xóa lịch họp',
                icon: <Trash2 size={13} />,
                danger: true,
                onSelect: () => setDeleteTarget(s),
            },
        ];
    }, [handleRunNow, load, onOpenCalendar, onOpenOpsConsole, scheduleMenu]);

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            {/* Header Toolbar */}
            <div className="flex items-center justify-between gap-2.5 flex-wrap pb-2 border-b border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 min-w-0">
                    <strong className="text-[13px] text-[var(--text-primary)]">
                        Danh sách lịch họp tự động (kiểm tra mỗi 15 giây)
                    </strong>
                    <span className="ops-badge ops-tabular">{items.length} lịch</span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="ops-search-box h-7 w-[210px] px-2">
                        <Search size={12} className="text-[var(--text-dim)] shrink-0" />
                        <input
                            className="ops-bare-input text-xs"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            placeholder="Tìm cuộc họp, VMR..."
                        />
                    </div>
                    <select
                        className="ops-select ops-select--sm h-7 text-xs"
                        value={statusFilter}
                        onChange={(e) =>
                            setStatusFilter(e.target.value as 'all' | ScheduledMeeting['status'])
                        }
                        aria-label="Lọc theo trạng thái"
                    >
                        <option value="all">Tất cả trạng thái</option>
                        <option value="scheduled">Đã lên lịch</option>
                        <option value="active">Đang diễn ra</option>
                        <option value="completed">Hoàn tất</option>
                        <option value="cancelled">Đã hủy</option>
                        <option value="error">Lỗi</option>
                    </select>
                    <button
                        type="button"
                        onClick={() => void load()}
                        className="ops-btn ops-btn--sm h-7"
                        disabled={loading}
                    >
                        <RefreshCw size={12} className={loading ? 'ops-spin' : undefined} /> Làm mới
                    </button>
                    {onOpenCalendar && (
                        <button
                            type="button"
                            onClick={onOpenCalendar}
                            className="ops-btn ops-btn--sm ops-btn--primary h-7"
                            title="Mở Lịch họp để xem lưới lịch và đặt lịch mới"
                        >
                            <CalendarDays size={13} /> Mở Lịch họp
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-xs">
                    {error}
                </div>
            )}

            {/* Schedules Table */}
            <div
                ref={schedScrollRef}
                onScroll={handleSchedScroll}
                className="rmx-table-wrap flex-1 min-h-[260px]"
                onContextMenu={(e) => openScheduleMenu(e, null)}
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tên cuộc họp</th>
                            <th className={TH_CLASS}>Phòng họp (VMR)</th>
                            <th className={TH_CLASS}>Thời gian họp</th>
                            <th className={TH_CLASS}>Bố cục &amp; Điểm cầu</th>
                            <th className={TH_CLASS}>Chế độ tự động</th>
                            <th className={TH_CLASS}>Người tạo</th>
                            <th className={TH_CLASS}>Trạng thái</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={8} rowHeight={68} count={5} />
                        ) : filteredItems.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={8}
                                    className={`${TD_CLASS} py-8 text-center text-[var(--text-muted)]`}
                                >
                                    Chưa có lịch họp nào. Bấm "Mở Lịch họp" để đặt lịch mới.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={8} height={schedTopSpacer} rowHeight={68} />
                            {visibleSchedules.map((s) => {
                                const relLabel = formatRelativeStart(s, nowMs);
                                return (
                                    <tr
                                        key={s.id}
                                        className="hover:bg-[var(--surface-sub)]/60"
                                        onContextMenu={(e) => openScheduleMenu(e, s)}
                                    >
                                        {/* Tên cuộc họp */}
                                        <td className={`${TD_CLASS} max-w-[230px]`}>
                                            <div
                                                className="font-semibold text-[var(--text-primary)] truncate"
                                                title={s.title}
                                            >
                                                {s.title}
                                            </div>
                                            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">
                                                {s.description || 'Không có mô tả'}
                                            </div>
                                            {s.bannerText && (
                                                <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                                                    Banner: {s.bannerText}
                                                </div>
                                            )}
                                        </td>

                                        {/* Phòng họp (VMR) */}
                                        <td className={TD_CLASS}>
                                            <div className="inline-flex items-center gap-1.5">
                                                <Video size={12} className="text-[var(--text-accent)] shrink-0" />
                                                <span className="ops-mono font-semibold">{s.vmrAlias}</span>
                                            </div>
                                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                                {s.autoCreateVmr ? 'Tự tạo VMR mới nếu chưa có' : 'Dùng VMR sẵn có'}
                                            </div>
                                            <div className="ops-mono ops-tabular text-[11px] text-[var(--text-secondary)] mt-0.5">
                                                {s.hostPin || s.guestPin ? (
                                                    <>
                                                        {s.hostPin ? `PIN chủ trì: ${s.hostPin}` : ''}
                                                        {s.hostPin && s.guestPin ? ' · ' : ''}
                                                        {s.guestPin ? `PIN khách: ${s.guestPin}` : ''}
                                                    </>
                                                ) : (
                                                    <span className="font-sans text-[var(--text-dim)]">Không đặt PIN</span>
                                                )}
                                            </div>
                                        </td>

                                        {/* Thời gian họp */}
                                        <td className={`${TD_CLASS} ops-tabular whitespace-nowrap`}>
                                            <div className="text-[var(--text-primary)]">
                                                Bắt đầu: {formatDateTimeShort(s.startAt)}
                                            </div>
                                            <div className="text-[var(--text-secondary)] mt-0.5">
                                                Kết thúc: {formatDateTimeShort(s.endAt)}
                                            </div>
                                            <div className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] mt-0.5">
                                                <Clock size={11} />
                                                <span>Thời lượng: {formatDurationMinutes(s.startAt, s.endAt)}</span>
                                            </div>
                                            {relLabel && (
                                                <div className="text-[11px] text-[var(--text-accent)] mt-0.5">
                                                    {relLabel}
                                                </div>
                                            )}
                                        </td>

                                        {/* Bố cục & Điểm cầu */}
                                        <td className={TD_CLASS}>
                                            <div className="flex items-center gap-1.5">
                                                <span className="ops-badge ops-mono">Bố cục {s.layout || '1:7'}</span>
                                                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] ops-tabular">
                                                    <Users size={11} /> {s.inviteTargets.length} điểm cầu
                                                </span>
                                            </div>
                                            {s.inviteTargets.length > 0 ? (
                                                <div className="flex flex-wrap gap-1 mt-1 max-w-[230px]">
                                                    {s.inviteTargets.map((t, idx) => (
                                                        <span
                                                            key={`${t.alias}-${idx}`}
                                                            className="px-1.5 py-[1px] text-[10.5px] bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                                                            title={`${t.displayName || t.alias} · ${t.protocol.toUpperCase()} (${t.alias})`}
                                                        >
                                                            {t.displayName || t.alias}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-[11px] text-[var(--text-dim)] mt-1">
                                                    Không gọi điểm cầu tự động
                                                </div>
                                            )}
                                        </td>

                                        {/* Chế độ tự động */}
                                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                                            <div className="flex flex-col gap-1 text-[11px]">
                                                {recorderEnabled && (
                                                    <span
                                                        className={
                                                            s.autoRecord
                                                                ? 'text-[var(--badge-red-text)] font-semibold'
                                                                : 'text-[var(--text-muted)]'
                                                        }
                                                    >
                                                        Ghi hình tự động: {s.autoRecord ? 'Bật' : 'Tắt'}
                                                    </span>
                                                )}
                                                <span
                                                    className={
                                                        s.autoEnd
                                                            ? 'text-[var(--badge-amber-text)] font-semibold'
                                                            : 'text-[var(--text-muted)]'
                                                    }
                                                >
                                                    Tự đóng khi hết giờ: {s.autoEnd ? 'Bật' : 'Tắt'}
                                                </span>
                                            </div>
                                        </td>

                                        {/* Người tạo */}
                                        <td className={TD_CLASS}>
                                            <div className="font-medium text-[var(--text-primary)] whitespace-nowrap">
                                                {s.createdBy || 'Quản trị hệ thống'}
                                            </div>
                                            <div className="ops-tabular text-[11px] text-[var(--text-muted)] whitespace-nowrap mt-0.5">
                                                Tạo lúc: {formatDateTimeShort(s.createdAt)}
                                            </div>
                                        </td>

                                        {/* Trạng thái */}
                                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                                            <span
                                                className={`ops-badge ${
                                                    s.status === 'active'
                                                        ? 'ops-badge--emerald'
                                                        : s.status === 'error'
                                                          ? 'ops-badge--red'
                                                          : s.status === 'completed'
                                                            ? ''
                                                            : 'ops-badge--sky'
                                                }`}
                                                title={s.lastError}
                                            >
                                                {SCHEDULE_STATUS_LABELS[s.status] ?? s.status}
                                            </span>
                                            {s.lastError && (
                                                <div
                                                    className="text-[10.5px] text-[var(--badge-red-text)] mt-1 max-w-[150px] truncate"
                                                    title={s.lastError}
                                                >
                                                    {s.lastError}
                                                </div>
                                            )}
                                        </td>

                                        {/* Thao tác */}
                                        <td className={`${TD_CLASS} whitespace-nowrap`}>
                                            <div className="flex items-center gap-1">
                                                {s.status !== 'active' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleRunNow(s)}
                                                        className="ops-btn ops-btn--xs ops-btn--primary"
                                                        title="Chạy mở phòng ngay bây giờ"
                                                    >
                                                        <Play size={11} /> Chạy ngay
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => void handleDelete(s)}
                                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                    title="Xóa lịch họp"
                                                    aria-label={`Xóa lịch ${s.title}`}
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            <VirtualSpacerRow colSpan={8} height={schedBottomSpacer} rowHeight={68} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>
            {scheduleMenu && (
                <ContextMenu
                    x={scheduleMenu.x}
                    y={scheduleMenu.y}
                    items={scheduleMenuItems}
                    menuRef={scheduleMenuRef}
                    onClose={closeScheduleMenu}
                    ariaLabel="Menu ngữ cảnh lịch họp tự động"
                />
            )}
            {deleteTarget && (
                <ConfirmDialog
                    title="Xóa lịch họp tự động"
                    message={`Xác nhận xóa lịch họp "${deleteTarget.title}" (${deleteTarget.vmrAlias})?`}
                    confirmLabel="Xóa lịch"
                    danger
                    onCancel={() => setDeleteTarget(null)}
                    onConfirm={() => {
                        const target = deleteTarget;
                        setDeleteTarget(null);
                        void handleDelete(target);
                    }}
                />
            )}
        </div>
    );
};
