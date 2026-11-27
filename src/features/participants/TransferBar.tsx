import { memo, useState, type FC } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { ClusterRoomOverview } from '../../types/pexip';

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

        return (
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    paddingTop: 8,
                    borderTop: '1px solid var(--border-subtle)',
                }}
            >
                <ArrowRightLeft size={13} color="var(--text-accent)" />
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
                    Điều chuyển nhóm sang phòng khác:
                </span>
                {otherRooms.length > 0 && (
                    <select
                        className="ops-select ops-select--sm"
                        value={
                            otherRooms.some((r) => r.primaryAlias === transferTarget)
                                ? transferTarget
                                : ''
                        }
                        onChange={(e) => setTransferTarget(e.target.value)}
                    >
                        <option value="">-- Chọn VMR trên cụm --</option>
                        {otherRooms.map((r) => (
                            <option key={r.key} value={r.primaryAlias}>
                                {r.name} ({r.primaryAlias})
                            </option>
                        ))}
                    </select>
                )}
                <input
                    className="ops-input ops-input--sm"
                    style={{ width: 185 }}
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    placeholder="Hoặc nhập alias phòng đích"
                />
                <select
                    className="ops-select ops-select--sm"
                    value={transferRole}
                    onChange={(e) => setTransferRole(e.target.value as 'guest' | 'chair')}
                >
                    <option value="guest">Vai trò: Guest</option>
                    <option value="chair">Vai trò: Host</option>
                </select>
                <button
                    type="button"
                    disabled={busy || !hasSelection || !transferTarget.trim()}
                    onClick={() => {
                        onBatchTransfer(selectedUuids, transferTarget.trim(), transferRole);
                        onClearSelection();
                    }}
                    className="ops-btn ops-btn--sm ops-btn--primary"
                >
                    Chuyển {hasSelection ? `(${selectedUuids.length})` : ''} sang phòng đích
                </button>
            </div>
        );
    }
);
