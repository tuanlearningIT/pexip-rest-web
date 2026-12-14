import { memo, type FC, type RefObject } from 'react';
import { Loader2, RotateCw, Search, X } from 'lucide-react';
import type { OpsParticipant, Role } from '@contracts/cluster';
import type { ParticipantSelectionFlags } from '@/components/context-menu/contextMenuActions';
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
    const progressPct = batchProgress
        ? Math.min(100, Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100))
        : 0;

    const filterButtons: Array<[FilterChip, string]> = [
        ['all', `Tất cả ${counts.all}`],
        ['connected', `Kết nối ${counts.connected}`],
        ['disconnected', `Ngắt ${counts.disconnected}`],
        ['muted', `Tắt mic ${counts.muted}`],
        ['poor', `Kém ${counts.poor}`],
    ];
    if (counts.selected > 0 || filterChip === 'selected') {
        filterButtons.push(['selected', `Đã chọn ${counts.selected}`]);
    }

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
                    {filterButtons.map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => onFilterChange(id)}
                            className={`ops-segmented__btn px-1.5 py-0.5 text-[10.5px]${
                                filterChip === id ? ' ops-segmented__btn--active' : ''
                            }`}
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

            {canControl && hasSelection && (
                <div className="ops-subpanel px-2 py-[5px]">
                    <TransferBar
                        busy={busy}
                        selectedUuids={validSelectedUuids}
                        otherRooms={otherRooms}
                        onBatchTransfer={onBatchTransfer}
                        onClearSelection={onClearSelection}
                    />
                </div>
            )}
        </>
    );
};

export const ParticipantTableToolbar = memo(ParticipantTableToolbarComponent);
