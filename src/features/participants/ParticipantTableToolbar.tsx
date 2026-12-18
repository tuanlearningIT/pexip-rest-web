import { memo, useEffect, useRef, useState, type FC, type RefObject } from 'react';
import { ArrowRightLeft, Loader2, RotateCw, Search, X } from 'lucide-react';
import type { OpsParticipant, Role } from '@contracts/cluster';
import type { ParticipantSelectionFlags } from '@/components/context-menu/contextMenuActions';
import { Z_INDEX } from '@/styles/zIndex';
import type {
    BatchParticipantAction,
    BatchProgressState,
    ClusterRoomOverview,
    QuickSelectMode,
} from '@/types/pexip';
import { BatchActionsBar } from './BatchActionsBar';
import { TransferBar } from './TransferBar';
import type {
    FilterChip,
    ParticipantCounts,
    ParticipantQuickStats,
} from './participantTableTypes';

interface ParticipantTableToolbarProps {
    canControl: boolean;
    busy: boolean;
    validSelectedUuids: string[];
    selectionFlags?: ParticipantSelectionFlags;
    hasSelection: boolean;
    quickStats: ParticipantQuickStats;
    counts: ParticipantCounts;
    disconnectedRows: OpsParticipant[];
    otherRooms: ClusterRoomOverview[];
    batchProgress: BatchProgressState | null;
    searchText: string;
    onSearchChange: (value: string) => void;
    searchInputRef: RefObject<HTMLInputElement | null>;
    filterChip: FilterChip;
    onFilterChange: (chip: FilterChip) => void;
    onQuickSelect: (mode: QuickSelectMode) => void;
    onClearSelection: () => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
}

const ParticipantTableToolbarComponent: FC<ParticipantTableToolbarProps> = ({
    canControl,
    busy,
    validSelectedUuids,
    selectionFlags,
    hasSelection,
    quickStats,
    counts,
    disconnectedRows,
    otherRooms,
    batchProgress,
    searchText,
    onSearchChange,
    searchInputRef,
    filterChip,
    onFilterChange,
    onQuickSelect,
    onClearSelection,
    onBatchAction,
    onBatchTransfer,
    onSetRoleParticipants,
    onReconnectParticipants,
}) => {
    const [transferOpen, setTransferOpen] = useState(false);
    const transferAnchorRef = useRef<HTMLDivElement | null>(null);
    const isTransferOpen = transferOpen && hasSelection;

    useEffect(() => {
        if (!isTransferOpen) return;
        const onPointerDown = (e: MouseEvent) => {
            if (transferAnchorRef.current && !transferAnchorRef.current.contains(e.target as Node)) {
                setTransferOpen(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setTransferOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [isTransferOpen]);

    const progressPct = batchProgress
        ? Math.min(100, Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100))
        : 0;

    // Luôn cố định toàn bộ slot nút lọc kể cả "Đã chọn" để tránh layout shift khi chọn/bỏ chọn dòng
    const filterButtons: Array<[FilterChip, string, boolean]> = [
        ['all', `Tất cả ${counts.all}`, false],
        ['connected', `Kết nối ${counts.connected}`, false],
        ['disconnected', `Ngắt ${counts.disconnected}`, false],
        ['muted', `Tắt mic ${counts.muted}`, false],
        ['poor', `Kém ${counts.poor}`, false],
        ['selected', `Đã chọn ${counts.selected}`, counts.selected === 0 && filterChip !== 'selected'],
    ];

    return (
        <>
            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                {canControl && (
                    <BatchActionsBar
                        busy={busy}
                        selectedUuids={validSelectedUuids}
                        selectionFlags={selectionFlags}
                        filteredCount={quickStats.filteredCount}
                        guestCount={quickStats.guests}
                        hostCount={quickStats.hosts}
                        unmutedCount={quickStats.unmuted}
                        poorCount={quickStats.poor}
                        raisedHandCount={quickStats.raisedHand}
                        onQuickSelect={onQuickSelect}
                        onClearSelection={onClearSelection}
                        onBatchAction={onBatchAction}
                        onSetRoleParticipants={onSetRoleParticipants}
                    />
                )}

                {canControl && (
                    <div ref={transferAnchorRef} className="relative">
                        <button
                            type="button"
                            disabled={busy || !hasSelection}
                            onClick={() => setTransferOpen((v) => !v)}
                            className={`ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0${
                                isTransferOpen ? ' ops-btn--primary' : ''
                            }`}
                            title={
                                hasSelection
                                    ? `Điều chuyển ${validSelectedUuids.length} điểm cầu sang phòng khác`
                                    : 'Chọn điểm cầu để điều chuyển sang phòng khác'
                            }
                            aria-label="Điều chuyển điểm cầu sang phòng khác"
                            aria-haspopup="dialog"
                            aria-expanded={isTransferOpen}
                        >
                            <ArrowRightLeft size={12} aria-hidden="true" />
                        </button>

                        {isTransferOpen && (
                            <div
                                role="dialog"
                                aria-label="Điều chuyển nhóm điểm cầu"
                                style={{ zIndex: Z_INDEX.popover }}
                                className="ops-popover absolute left-0 top-full mt-1 p-2.5 w-[330px] max-w-[90vw]"
                            >
                                <TransferBar
                                    busy={busy}
                                    selectedUuids={validSelectedUuids}
                                    otherRooms={otherRooms}
                                    onBatchTransfer={(uuids, targetAlias, role) => {
                                        onBatchTransfer(uuids, targetAlias, role);
                                        setTransferOpen(false);
                                    }}
                                    onClearSelection={() => {
                                        onClearSelection();
                                        setTransferOpen(false);
                                    }}
                                />
                            </div>
                        )}
                    </div>
                )}

                {disconnectedRows.length > 0 && onReconnectParticipants && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => onReconnectParticipants(disconnectedRows.map((d) => d.id))}
                        className="ops-btn ops-btn--xs ops-btn--emerald-soft w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                        title="Gọi lại tất cả điểm cầu đã ngắt (F5)"
                        aria-label="Gọi lại tất cả đã ngắt"
                    >
                        <RotateCw size={12} aria-hidden="true" />
                    </button>
                )}

                <div className="ops-search-box inline-flex items-center gap-[5px] px-[7px] h-[var(--ctrl-xs)] bg-[var(--surface-input)] border border-[var(--border-default)] flex-[1_1_155px] max-w-[220px]">
                    <Search size={11} className="text-[var(--text-dim)] shrink-0" aria-hidden="true" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[11.5px] outline-none w-full"
                        value={searchText}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder="Tìm tên, alias, node... (Ctrl+F)"
                        aria-label="Tìm điểm cầu theo tên, alias hoặc node"
                    />
                    {searchText && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                onSearchChange('');
                                searchInputRef.current?.focus();
                            }}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa tìm kiếm điểm cầu"
                        >
                            <X size={11} aria-hidden="true" />
                        </button>
                    )}
                </div>

                <div className="ops-segmented ml-auto">
                    {filterButtons.map(([id, label, isDisabled]) => (
                        <button
                            key={id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => onFilterChange(id)}
                            className={`ops-segmented__btn px-1.5 py-0.5 text-[10.5px]${
                                filterChip === id ? ' ops-segmented__btn--active' : ''
                            }${isDisabled ? ' opacity-50 cursor-default' : ''}`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {batchProgress && (
                <div
                    className="flex flex-col gap-1 px-2 py-[5px] bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)]"
                    role="status"
                    aria-live="polite"
                >
                    <div className="flex items-center justify-between text-[11px] text-[var(--badge-sky-text)]">
                        <span className="inline-flex items-center gap-[5px]">
                            <Loader2 size={11} className="ops-spin text-[var(--text-accent)]" aria-hidden="true" />
                            <strong>{batchProgress.label}:</strong>
                            <span className="ops-tabular">
                                {batchProgress.completed}/{batchProgress.total} điểm cầu
                            </span>
                            {batchProgress.failed > 0 && (
                                <span className="text-[var(--badge-red-text)]">
                                    ({batchProgress.failed} lỗi)
                                </span>
                            )}
                        </span>
                        <span className="ops-mono ops-tabular font-bold">{progressPct}%</span>
                    </div>
                    <div className="h-1 w-full bg-[var(--surface-panel)] overflow-hidden">
                        <div
                            className="h-full w-full bg-[var(--accent-primary)] origin-left transition-transform duration-100 ease-linear"
                            style={{ transform: `scaleX(${progressPct / 100})` }}
                        />
                    </div>
                </div>
            )}
        </>
    );
};

export const ParticipantTableToolbar = memo(ParticipantTableToolbarComponent);
