import { memo, useMemo, useState, type FC } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatusDot } from '@/components/StatusDot';
import type { ClusterRoomOverview } from '@/types/pexip';
import { coerceAliasList, safeTrim } from '@/utils/formatters';

interface TransferBarProps {
    busy: boolean;
    selectedUuids: string[];
    otherRooms: ClusterRoomOverview[];
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onClearSelection: () => void;
}

export const TransferBar: FC<TransferBarProps> = memo(
    ({ busy, selectedUuids, otherRooms, onBatchTransfer, onClearSelection }) => {
        const { t } = useTranslation();
        const [transferTarget, setTransferTarget] = useState('');
        const [transferRole, setTransferRole] = useState<'guest' | 'chair'>('guest');
        const hasSelection = selectedUuids.length > 0;
        const cleanTarget = safeTrim(transferTarget);

        const sortedRooms = useMemo(
            () =>
                [...otherRooms].sort((a, b) => {
                    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
                    if (a.participantCount !== b.participantCount) {
                        return b.participantCount - a.participantCount;
                    }
                    return safeTrim(a.name).localeCompare(safeTrim(b.name));
                }),
            [otherRooms]
        );

        const matchedRoom = useMemo(() => {
            if (!cleanTarget) return undefined;
            const q = cleanTarget.toLowerCase();
            return sortedRooms.find(
                (r) =>
                    safeTrim(r.primaryAlias).toLowerCase() === q ||
                    safeTrim(r.name).toLowerCase() === q ||
                    coerceAliasList(r.aliases).some((a) => a.toLowerCase() === q)
            );
        }, [cleanTarget, sortedRooms]);

        const visibleRooms = useMemo(() => {
            if (!cleanTarget || matchedRoom) return sortedRooms;
            const q = cleanTarget.toLowerCase();
            return sortedRooms.filter(
                (r) =>
                    safeTrim(r.name).toLowerCase().includes(q) ||
                    safeTrim(r.primaryAlias).toLowerCase().includes(q) ||
                    coerceAliasList(r.aliases).some((a) => a.toLowerCase().includes(q))
            );
        }, [cleanTarget, matchedRoom, sortedRooms]);

        const resolvedTarget = safeTrim(matchedRoom?.primaryAlias) || cleanTarget;
        const effectiveRole: 'guest' | 'chair' =
            matchedRoom?.allowGuests === false && transferRole === 'guest' ? 'chair' : transferRole;

        const handlePickRoom = (room: ClusterRoomOverview) => {
            setTransferTarget(room.primaryAlias);
            if (room.allowGuests === false) {
                setTransferRole('chair');
            }
        };

        const handleSubmit = () => {
            if (busy || !hasSelection || !resolvedTarget) return;
            onBatchTransfer(selectedUuids, resolvedTarget, effectiveRole);
            onClearSelection();
        };

        return (
            <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-semibold whitespace-nowrap">
                        <ArrowRightLeft size={12} color="var(--text-accent)" />
                        {t('participants.transferLabel')}
                    </span>
                    <select
                        className="ops-select ops-select--sm min-w-[105px]"
                        value={effectiveRole}
                        disabled={matchedRoom?.allowGuests === false}
                        onChange={(e) => setTransferRole(e.target.value as 'guest' | 'chair')}
                        title={
                            matchedRoom?.allowGuests === false
                                ? t('participants.transferHostOnlyBadge')
                                : undefined
                        }
                    >
                        <option value="guest">{t('participants.transferRoleGuest')}</option>
                        <option value="chair">{t('participants.transferRoleHost')}</option>
                    </select>
                </div>

                {sortedRooms.length > 0 && (
                    <div
                        className="max-h-[168px] overflow-y-auto border border-[var(--border-subtle)] bg-[var(--surface-sub)] flex flex-col divide-y divide-[var(--border-subtle)]"
                        role="listbox"
                        aria-label={t('participants.transferPlaceholder')}
                    >
                        {visibleRooms.length > 0 ? (
                            visibleRooms.map((r) => {
                                const isSelected = matchedRoom?.key === r.key;
                                return (
                                    <button
                                        key={r.key}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => handlePickRoom(r)}
                                        className={`flex items-center justify-between gap-2 px-2 py-1.5 text-left text-[11.5px] transition-colors cursor-pointer border-0 ${
                                            isSelected
                                                ? 'bg-[var(--badge-sky-bg)] text-[var(--text-primary)] font-semibold'
                                                : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--surface-tab-hover)]'
                                        }`}
                                    >
                                        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                                            <StatusDot
                                                state={r.isActive ? 'online' : 'disconnected'}
                                                size={7}
                                                title={
                                                    r.isActive
                                                        ? t('participants.ctx.roomStatusLive')
                                                        : t('participants.ctx.roomStatusStandby')
                                                }
                                            />
                                            <span className="truncate">{r.name}</span>
                                            <span className="ops-mono text-[10.5px] text-[var(--text-muted)] shrink-0">
                                                ({r.primaryAlias})
                                            </span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 shrink-0 text-[10px] ops-tabular">
                                            {r.allowGuests === false && (
                                                <span className="text-[var(--badge-amber-text)] font-medium">
                                                    {t('participants.transferHostOnlyShort')}
                                                </span>
                                            )}
                                            <span
                                                className={
                                                    r.isActive
                                                        ? 'text-[var(--badge-emerald-text)] font-semibold'
                                                        : 'text-[var(--text-dim)]'
                                                }
                                            >
                                                {r.isActive
                                                    ? r.participantCount > 0
                                                        ? `${t('participants.ctx.roomStatusLive')} · ${r.participantCount}`
                                                        : t('participants.ctx.roomStatusLive')
                                                    : t('participants.ctx.roomStatusStandby')}
                                            </span>
                                        </span>
                                    </button>
                                );
                            })
                        ) : (
                            <div className="px-2 py-1.5 text-[11px] text-[var(--text-muted)]">
                                {t('cluster.emptyRooms')}
                            </div>
                        )}
                    </div>
                )}

                <div className="flex items-center gap-1.5 min-w-0">
                    <input
                        className="ops-input ops-input--sm flex-1 min-w-[110px]"
                        value={transferTarget}
                        onChange={(e) => setTransferTarget(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSubmit();
                            }
                        }}
                        placeholder={t('participants.transferAliasPlaceholder')}
                    />
                    <button
                        type="button"
                        disabled={busy || !hasSelection || !resolvedTarget}
                        onClick={handleSubmit}
                        className="ops-btn ops-btn--sm ops-btn--primary shrink-0"
                        title={t('participants.transferSubmitTitle')}
                    >
                        {t('participants.transferConfirmBtn')}
                        {hasSelection ? ` (${selectedUuids.length})` : ''}
                    </button>
                </div>

                {otherRooms.length === 0 && (
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                        {t('participants.transferNoOtherRoomsHint')}
                    </span>
                )}
            </div>
        );
    }
);
