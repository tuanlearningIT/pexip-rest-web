import { memo, useState, type FC } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ClusterRoomOverview } from '@/types/pexip';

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
        const cleanTarget = transferTarget.trim();

        const matchedRoom = cleanTarget
            ? otherRooms.find((r) => {
                  const q = cleanTarget.toLowerCase();
                  return (
                      r.primaryAlias.trim().toLowerCase() === q ||
                      r.name.trim().toLowerCase() === q ||
                      r.aliases.some((a) => a.trim().toLowerCase() === q)
                  );
              })
            : undefined;
        const resolvedTarget = matchedRoom?.primaryAlias.trim() || cleanTarget;

        const handleSubmit = () => {
            if (busy || !hasSelection || !resolvedTarget) return;
            onBatchTransfer(selectedUuids, resolvedTarget, transferRole);
            onClearSelection();
        };

        return (
            <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-semibold whitespace-nowrap">
                        <ArrowRightLeft size={12} color="var(--text-accent)" />
                        {t('participants.transferLabel')}
                    </span>
                    {otherRooms.length > 0 && (
                        <select
                            className="ops-select ops-select--sm min-w-[115px] max-w-[185px]"
                            value={matchedRoom ? matchedRoom.primaryAlias : ''}
                            onChange={(e) => setTransferTarget(e.target.value)}
                        >
                            <option value="">{t('participants.transferPlaceholder')}</option>
                            {otherRooms.map((r) => (
                                <option key={r.key} value={r.primaryAlias}>
                                    {r.name} ({r.primaryAlias})
                                </option>
                            ))}
                        </select>
                    )}
                    <input
                        className="ops-input ops-input--sm flex-[1_1_130px] min-w-[110px] max-w-[185px]"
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
                    <select
                        className="ops-select ops-select--sm min-w-[105px]"
                        value={transferRole}
                        onChange={(e) => setTransferRole(e.target.value as 'guest' | 'chair')}
                    >
                        <option value="guest">{t('participants.transferRoleGuest')}</option>
                        <option value="chair">{t('participants.transferRoleHost')}</option>
                    </select>
                    <button
                        type="button"
                        disabled={busy || !hasSelection || !resolvedTarget}
                        onClick={handleSubmit}
                        className="ops-btn ops-btn--sm ops-btn--primary"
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
