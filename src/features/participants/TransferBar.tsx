import { memo, useState, type FC } from 'react';
import { ArrowRightLeft } from 'lucide-react';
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
        const [transferTarget, setTransferTarget] = useState('');
        const [transferRole, setTransferRole] = useState<'guest' | 'chair'>('guest');
        const hasSelection = selectedUuids.length > 0;
        const cleanTarget = transferTarget.trim();

        const handleSubmit = () => {
            if (!hasSelection || !cleanTarget) return;
            if (
                selectedUuids.length >= LARGE_TRANSFER_CONFIRM_THRESHOLD &&
                !window.confirm(
                    `Xác nhận điều chuyển ${selectedUuids.length} điểm cầu sang phòng "${cleanTarget}"?`
                )
            ) {
                return;
            }
            onBatchTransfer(selectedUuids, cleanTarget, transferRole);
            onClearSelection();
        };

        return (
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    flexWrap: 'wrap',
                    minWidth: 0,
                }}
            >
                <span
                    style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11,
                        color: 'var(--text-muted)',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                    }}
                >
                    <ArrowRightLeft size={12} color="var(--text-accent)" />
                    Điều chuyển nhóm sang phòng khác:
                </span>
                {otherRooms.length > 0 && (
                    <select
                        className="ops-select ops-select--sm"
                        style={{ minWidth: 115, maxWidth: 185 }}
                        value={
                            otherRooms.some((r) => r.primaryAlias === transferTarget)
                                ? transferTarget
                                : ''
                        }
                        onChange={(e) => setTransferTarget(e.target.value)}
                    >
                        <option value="">-- Chọn phòng họp VMR --</option>
                        {otherRooms.map((r) => (
                            <option key={r.key} value={r.primaryAlias}>
                                {r.name} ({r.primaryAlias})
                            </option>
                        ))}
                    </select>
                )}
                <input
                    className="ops-input ops-input--sm"
                    style={{ flex: '1 1 130px', minWidth: 110, maxWidth: 185 }}
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    placeholder="Hoặc nhập alias phòng đích"
                />
                <select
                    className="ops-select ops-select--sm"
                    style={{ minWidth: 105 }}
                    value={transferRole}
                    onChange={(e) => setTransferRole(e.target.value as 'guest' | 'chair')}
                >
                    <option value="guest">Vai trò: Guest</option>
                    <option value="chair">Vai trò: Host</option>
                </select>
                <button
                    type="button"
                    disabled={busy || !hasSelection || !cleanTarget}
                    onClick={handleSubmit}
                    className="ops-btn ops-btn--sm ops-btn--primary"
                    title="Chuyển nhóm điểm cầu đã chọn sang phòng đích"
                >
                    Chuyển{hasSelection ? ` (${selectedUuids.length})` : ''}
                </button>
            </div>
        );
    }
);
