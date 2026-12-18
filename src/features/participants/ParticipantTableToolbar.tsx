import { memo, useEffect, useRef, useState, type FC, type RefObject } from 'react';
import { ArrowRightLeft, Loader2, RotateCw, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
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

    const filterButtons: Array<{
        id: FilterChip;
        label: string;
        disabled?: boolean;
        toneClass?: string;
    }> = [
        { id: 'all', label: t('participants.filterAll', { count: counts.all }) },
        { id: 'connected', label: t('participants.filterConnected', { count: counts.connected }) },
        ...(counts.onstage > 0 || filterChip === 'onstage'
            ? [{ id: 'onstage' as const, label: t('participants.filterOnstage', { count: counts.onstage }) }]
            : []),
        ...(counts.speaking > 0 || filterChip === 'speaking'
            ? [{ id: 'speaking' as const, label: t('participants.filterSpeaking', { count: counts.speaking }) }]
            : []),
        ...(counts.unmuted > 0 || filterChip === 'unmuted'
            ? [{ id: 'unmuted' as const, label: t('participants.filterUnmuted', { count: counts.unmuted }) }]
            : []),
        ...(counts.poor > 0 || filterChip === 'poor'
            ? [
                  {
                      id: 'poor' as const,
                      label: t('participants.filterPoor', { count: counts.poor }),
                      toneClass: 'text-[var(--badge-amber-text)]',
                  },
              ]
            : []),
        { id: 'muted', label: t('participants.filterMuted', { count: counts.muted }) },
        { id: 'disconnected', label: t('participants.filterDisconnected', { count: counts.disconnected }) },
        {
            id: 'selected',
            label: t('participants.filterSelected', { count: counts.selected }),
            disabled: counts.selected === 0 && filterChip !== 'selected',
        },
    ];

    return (
        <>
            <div className="flex items-center gap-1.5 flex-wrap px-2 py-1.5 border-b border-[var(--border-subtle)] shrink-0">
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
                            className={`ops-icon-btn w-[21px] h-[21px] p-0${
                                isTransferOpen ? ' ops-icon-btn--active' : ''
                            }`}
                            title={
                                hasSelection
                                    ? t('participants.transferTitleCount', { count: validSelectedUuids.length })
                                    : t('participants.transferTitleNone')
                            }
                            aria-label={t('participants.transferAria')}
                            aria-haspopup="dialog"
                            aria-expanded={isTransferOpen}
                        >
                            <ArrowRightLeft size={12} aria-hidden="true" />
                        </button>

                        {isTransferOpen && (
                            <div
                                role="dialog"
                                aria-label={t('participants.transferDialogAria')}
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

                {onReconnectParticipants && (
                    <button
                        type="button"
                        disabled={busy || disconnectedRows.length === 0}
                        onClick={() => onReconnectParticipants(disconnectedRows.map((d) => d.id))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.redialAllTitle')}
                        aria-label={t('participants.redialAllAria')}
                    >
                        <RotateCw size={12} aria-hidden="true" />
                    </button>
                )}

                <div className="ops-search-box inline-flex items-center gap-[5px] px-[7px] h-6 bg-[var(--surface-input)] border border-[var(--border-default)] flex-[1_1_155px] max-w-[240px]">
                    <Search size={11} className="text-[var(--text-dim)] shrink-0" aria-hidden="true" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[11.5px] outline-none w-full"
                        value={searchText}
                        onChange={(e) => onSearchChange(e.target.value)}
                        placeholder={t('participants.searchPlaceholder')}
                        aria-label={t('participants.searchAria')}
                    />
                    {searchText && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                onSearchChange('');
                                searchInputRef.current?.focus();
                            }}
                            title={t('common.clearSearch')}
                            aria-label={t('participants.searchClearAria')}
                        >
                            <X size={11} aria-hidden="true" />
                        </button>
                    )}
                </div>

                <div className="ops-segmented ops-part-filters">
                    {filterButtons.map(({ id, label, disabled, toneClass }) => (
                        <button
                            key={id}
                            type="button"
                            disabled={disabled}
                            onClick={() => onFilterChange(id)}
                            className={`ops-segmented__btn ops-tabular px-1.5 py-0.5 text-[10.5px]${
                                filterChip === id ? ' ops-segmented__btn--active' : ''
                            }${toneClass ? ` ${toneClass}` : ''}${
                                disabled ? ' opacity-45 cursor-default' : ''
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
                                {t('participants.batchProgressCount', {
                                    completed: batchProgress.completed,
                                    total: batchProgress.total,
                                })}
                            </span>
                            {batchProgress.failed > 0 && (
                                <span className="text-[var(--badge-red-text)]">
                                    {t('participants.batchProgressFailed', { failed: batchProgress.failed })}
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
