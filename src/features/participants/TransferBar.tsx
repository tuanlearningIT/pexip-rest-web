import { memo, useState, type FC } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ClusterRoomOverview } from '@/types/pexip';

const LARGE_TRANSFER_CONFIRM_THRESHOLD = 20;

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

        const [confirmOpen, setConfirmOpen] = useState(false);

        const executeTransfer = () => {
            if (!hasSelection || !cleanTarget) return;
            onBatchTransfer(selectedUuids, cleanTarget, transferRole);
            onClearSelection();
        };

        const handleSubmit = () => {
            if (!hasSelection || !cleanTarget) return;
            if (selectedUuids.length >= LARGE_TRANSFER_CONFIRM_THRESHOLD) {
                setConfirmOpen(true);
                return;
            }
            executeTransfer();
        };

        return (
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] font-semibold whitespace-nowrap">
                    <ArrowRightLeft size={12} color="var(--text-accent)" />
                    {t('participants.transferLabel')}
                </span>
                {otherRooms.length > 0 && (
                    <select
                        className="ops-select ops-select--sm min-w-[115px] max-w-[185px]"
                        value={
                            otherRooms.some((r) => r.primaryAlias === transferTarget)
                                ? transferTarget
                                : ''
                        }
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
                    disabled={busy || !hasSelection || !cleanTarget}
                    onClick={handleSubmit}
                    className="ops-btn ops-btn--sm ops-btn--primary"
                    title={t('participants.transferSubmitTitle')}
                >
                    {t('participants.transferConfirmBtn')}
                    {hasSelection ? ` (${selectedUuids.length})` : ''}
                </button>
                {confirmOpen && (
                    <ConfirmDialog
                        title={t('participants.transferConfirmTitle')}
                        message={t('participants.transferConfirmMsg', {
                            count: selectedUuids.length,
                            target: cleanTarget,
                        })}
                        confirmLabel={t('participants.transferBtn')}
                        danger={false}
                        onCancel={() => setConfirmOpen(false)}
                        onConfirm={() => {
                            setConfirmOpen(false);
                            executeTransfer();
                        }}
                    />
                )}
            </div>
        );
    }
);
