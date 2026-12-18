import { memo, type FC, type MouseEvent as ReactMouseEvent } from 'react';
import { Loader2, RotateCw, Trash2, X } from 'lucide-react';
import type { OpsParticipant } from '@contracts/cluster';
import { StatusDot } from '@/components/StatusDot';
import { VIRTUAL_ROW_HEIGHT } from './participantTableTypes';

interface ConnectingRowProps {
    row: OpsParticipant;
    canControl: boolean;
    onCancelDialing?: (alias: string) => void;
    onRowContextMenu?: (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => void;
}

export const ConnectingParticipantRow: FC<ConnectingRowProps> = memo(
    ({ row: c, canControl, onCancelDialing, onRowContextMenu }) => (
        <tr
            style={{ height: VIRTUAL_ROW_HEIGHT }}
            onContextMenu={onRowContextMenu ? (e) => onRowContextMenu(e, c) : undefined}
        >
            {canControl && <td />}
            <td>
                <strong className="text-[var(--text-primary)]">{c.displayName}</strong>
            </td>
            <td className="ops-mono ops-col-hide-sm text-[var(--text-dim)]">—</td>
            <td>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-accent)]">
                    <Loader2 size={10} className="ops-spin" aria-hidden="true" /> Đang gọi...
                </span>
            </td>
            <td className="ops-col-hide-sm text-[var(--text-muted)] text-[11px]">
                {c.role === 'chair' ? 'Host' : 'Guest'}
            </td>
            <td className="ops-col-hide-md">
                <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">{c.alias}</span>
            </td>
            <td className="ops-col-hide-md">
                <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                    {c.protocol.toUpperCase()}
                </span>
            </td>
            <td className="ops-col-hide-md">{c.node || '—'}</td>
            <td className="text-center text-[var(--text-dim)]">—</td>
            {canControl && (
                <td className="text-right whitespace-nowrap">
                    {onCancelDialing && (
                        <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--red-soft h-[22px] px-[7px]"
                            title="Hủy cuộc gọi đang thực hiện"
                            onClick={() => onCancelDialing(c.alias)}
                        >
                            <X size={10} aria-hidden="true" /> Hủy
                        </button>
                    )}
                </td>
            )}
        </tr>
    )
);

interface DisconnectedRowProps {
    row: OpsParticipant;
    canControl: boolean;
    busy: boolean;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onRowContextMenu?: (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => void;
}

export const DisconnectedParticipantRow: FC<DisconnectedRowProps> = memo(
    ({ row: d, canControl, busy, onReconnectParticipants, onRemoveKeptParticipants, onRowContextMenu }) => (
        <tr
            className="rmx-row--disconnected"
            style={{ height: VIRTUAL_ROW_HEIGHT }}
            onContextMenu={onRowContextMenu ? (e) => onRowContextMenu(e, d) : undefined}
        >
            {canControl && <td />}
            <td>
                <div className="flex items-center gap-[5px] min-w-0 max-w-[220px]">
                    <strong className="text-[var(--text-primary)]">{d.displayName}</strong>
                    {d.failReason && (
                        <span
                            className="text-[10.5px] text-[var(--badge-red-text)] truncate min-w-0"
                            title={d.failReason}
                        >
                            ({d.failReason})
                        </span>
                    )}
                </div>
            </td>
            <td className="ops-mono ops-col-hide-sm text-[var(--text-dim)]">—</td>
            <td>
                <span className="inline-flex items-center gap-[5px] text-[11px] font-semibold text-[var(--badge-red-text)] whitespace-nowrap">
                    <StatusDot
                        state={d.state === 'failed' ? 'error' : 'disconnected'}
                        size={6}
                        title={d.state === 'failed' ? 'Gọi lỗi' : 'Đã ngắt'}
                    />
                    {d.state === 'failed' ? 'Gọi lỗi' : 'Đã ngắt'}
                </span>
            </td>
            <td className="ops-col-hide-sm text-[var(--text-muted)] text-[11px]">
                {d.role === 'chair' ? 'Host' : 'Guest'}
            </td>
            <td className="ops-col-hide-md">
                <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">{d.alias}</span>
            </td>
            <td className="ops-col-hide-md">
                <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                    {d.protocol.toUpperCase()}
                </span>
            </td>
            <td className="ops-col-hide-md text-[var(--text-secondary)]">{d.node || '—'}</td>
            <td className="text-center text-[var(--text-dim)]">—</td>
            {canControl && (
                <td>
                    <div className="flex justify-end gap-1">
                        {onReconnectParticipants && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onReconnectParticipants([d.id])}
                                className="ops-btn ops-btn--xs"
                                title="Gọi lại điểm cầu này"
                            >
                                <RotateCw size={11} aria-hidden="true" /> Gọi lại
                            </button>
                        )}
                        {onRemoveKeptParticipants && (
                            <button
                                type="button"
                                onClick={() => onRemoveKeptParticipants([d.id])}
                                className="ops-btn ops-btn--xs"
                                title="Xóa khỏi danh sách giữ lại"
                                aria-label={`Xóa ${d.displayName} khỏi danh sách giữ lại`}
                            >
                                <Trash2 size={11} aria-hidden="true" />
                            </button>
                        )}
                    </div>
                </td>
            )}
        </tr>
    )
);
