import { memo, type CSSProperties, type DragEvent, type FC } from 'react';
import { GripVertical } from 'lucide-react';
import type { OverflowParticipantItem } from '../../types/layout';
import { formatRoleLabel } from '../../utils/formatters';

interface OverflowParticipantsBarProps {
    items: OverflowParticipantItem[];
    canDrag: boolean;
    draggedUuid: string | null;
    onDragStart: (e: DragEvent<HTMLDivElement>, uuid: string) => void;
    onDragEnd: () => void;
}

const OverflowParticipantsBarComponent: FC<OverflowParticipantsBarProps> = ({
    items,
    canDrag,
    draggedUuid,
    onDragStart,
    onDragEnd,
}) => {
    if (items.length === 0) return null;

    return (
        <div style={styles.overflowBox}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8, fontWeight: 600 }}>
                Điểm cầu ngoài khung hình ({items.length}) — kéo thả lên các ô phía trên để đưa lên màn hình:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                {items.map((p) => (
                    <div
                        key={p.uuid}
                        draggable={canDrag}
                        onDragStart={(e) => onDragStart(e, p.uuid)}
                        onDragEnd={onDragEnd}
                        style={{
                            ...styles.overflowChip,
                            cursor: canDrag ? 'grab' : 'default',
                            opacity: draggedUuid === p.uuid ? 0.45 : 1,
                        }}
                    >
                        <GripVertical size={12} color="var(--text-dim)" />
                        <span style={{ fontWeight: 600 }}>{p.name}</span>
                        {p.spotlight_queue_position !== undefined ? (
                            <span
                                className="ops-badge ops-badge--orange"
                                title="Đã bật Spotlight — đang ở hàng đợi chờ lên ô chính"
                            >
                                Đang chờ Spotlight #{p.spotlight_queue_position}
                            </span>
                        ) : (
                            p.is_spotlighted && (
                                <span
                                    className="ops-badge ops-badge--amber"
                                    title="Đang bật cờ Spotlight trên Pexip"
                                >
                                    Spotlight
                                </span>
                            )
                        )}
                        {p.pinnedSlot !== undefined && (
                            <span className="ops-badge ops-badge--indigo">Pin #{p.pinnedSlot + 1}</span>
                        )}
                        <span className="ops-badge">{formatRoleLabel(p.role)}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};

export const OverflowParticipantsBar = memo(OverflowParticipantsBarComponent);

const styles: Record<string, CSSProperties> = {
    overflowBox: {
        padding: 12,
        borderRadius: 'var(--radius-lg)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
    },
    overflowChip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--border-default)',
        color: 'var(--text-primary)',
        fontSize: 12,
    },
};
