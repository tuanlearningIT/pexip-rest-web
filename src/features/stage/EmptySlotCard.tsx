import { memo, type CSSProperties, type DragEvent, type FC } from 'react';

interface EmptySlotCardProps {
    idx: number;
    isMainSlot: boolean;
    isHovered: boolean;
    hasActiveDrag: boolean;
    onDragOverSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDragLeaveSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
    onDropOnSlot: (e: DragEvent<HTMLDivElement>, slotIndex: number) => void;
}

export const EmptySlotCard: FC<EmptySlotCardProps> = memo(
    ({ idx, isMainSlot, isHovered, hasActiveDrag, onDragOverSlot, onDragLeaveSlot, onDropOnSlot }) => (
        <div
            onDragOver={(e) => onDragOverSlot(e, idx)}
            onDragLeave={(e) => onDragLeaveSlot(e, idx)}
            onDrop={(e) => onDropOnSlot(e, idx)}
            style={{
                ...styles.emptySlotBox,
                borderColor: isHovered
                    ? 'var(--status-info)'
                    : hasActiveDrag
                        ? 'var(--badge-sky-border)'
                        : 'var(--border-default)',
                backgroundColor: isHovered
                    ? 'var(--surface-hover-drop)'
                    : 'var(--surface-card-empty)',
            }}
        >
            <div
                style={{
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    color: isHovered ? 'var(--text-accent)' : 'var(--text-muted)',
                }}
            >
                {isMainSlot ? `MAIN SLOT #${idx + 1}` : `PiP SLOT #${idx + 1}`} · idx {idx}
            </div>
            <div
                style={{
                    fontSize: 12,
                    color: isHovered ? 'var(--text-accent-strong)' : 'var(--text-dim)',
                    marginTop: 6,
                }}
            >
                {isHovered
                    ? 'Thả điểm cầu vào vị trí này'
                    : hasActiveDrag
                        ? 'Kéo thả vào đây để Pin'
                        : 'Ô trống'}
            </div>
        </div>
    )
);

const styles: Record<string, CSSProperties> = {
    emptySlotBox: {
        border: '1px dashed var(--border-default)',
        borderRadius: 9,
        padding: '12px 10px',
        minHeight: 96,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        textAlign: 'center',
        transition: 'background-color 0.14s ease, border-color 0.14s ease',
    },
};
