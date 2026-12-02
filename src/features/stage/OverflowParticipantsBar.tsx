import { memo, useMemo, useState, type CSSProperties, type DragEvent, type FC } from 'react';
import { ChevronDown, ChevronRight, GripVertical, Search, X } from 'lucide-react';
import type { OverflowParticipantItem } from '../../types/layout';
import { formatRoleLabel } from '../../utils/formatters';

const AUTO_COLLAPSE_THRESHOLD = 24;
const CHIP_PAGE_SIZE = 40;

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
    const [manualExpanded, setManualExpanded] = useState<boolean | null>(null);
    const [search, setSearch] = useState('');
    const [visibleLimit, setVisibleLimit] = useState(CHIP_PAGE_SIZE);

    const isExpanded = manualExpanded ?? items.length <= AUTO_COLLAPSE_THRESHOLD;

    // Ưu tiên đẩy các điểm cầu đang chờ Spotlight / Spotlight / đã Pin lên đầu
    const { prioritizedItems, spotlightQueuedCount } = useMemo(() => {
        const priority: OverflowParticipantItem[] = [];
        const regular: OverflowParticipantItem[] = [];
        let queued = 0;
        for (const p of items) {
            if (p.spotlight_queue_position !== undefined) queued += 1;
            if (
                p.spotlight_queue_position !== undefined ||
                p.is_spotlighted ||
                p.pinnedSlot !== undefined
            ) {
                priority.push(p);
            } else {
                regular.push(p);
            }
        }
        return {
            prioritizedItems: priority.length > 0 ? [...priority, ...regular] : items,
            spotlightQueuedCount: queued,
        };
    }, [items]);

    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return prioritizedItems;
        return prioritizedItems.filter((p) => p.name.toLowerCase().includes(q));
    }, [prioritizedItems, search]);

    if (items.length === 0) return null;

    const displayedItems = filteredItems.slice(0, visibleLimit);
    const remainingCount = Math.max(0, filteredItems.length - displayedItems.length);

    return (
        <div style={styles.overflowBox}>
            <div style={styles.headerRow}>
                <button
                    type="button"
                    onClick={() => setManualExpanded(!isExpanded)}
                    style={styles.toggleBtn}
                    aria-expanded={isExpanded}
                >
                    {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <span>
                        Ngoài khung hình (<span className="ops-tabular">{items.length}</span>)
                    </span>
                    {spotlightQueuedCount > 0 && (
                        <span className="ops-badge ops-badge--orange ops-tabular">
                            Chờ Spotlight: {spotlightQueuedCount}
                        </span>
                    )}
                    {!isExpanded && (
                        <span style={styles.collapsedHint}>
                            — bấm mở hoặc tìm ở bảng Điểm cầu bên dưới
                        </span>
                    )}
                </button>

                {isExpanded && items.length > 12 && (
                    <div className="ops-search-box" style={styles.searchWrap}>
                        <Search size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                        <input
                            className="ops-bare-input"
                            style={styles.searchInput}
                            value={search}
                            onChange={(e) => {
                                setSearch(e.target.value);
                                setVisibleLimit(CHIP_PAGE_SIZE);
                            }}
                            placeholder="Lọc nhanh để kéo thả..."
                        />
                        {search && (
                            <button
                                type="button"
                                className="ops-search-clear"
                                onClick={() => {
                                    setSearch('');
                                    setVisibleLimit(CHIP_PAGE_SIZE);
                                }}
                                aria-label="Xóa lọc ngoài khung hình"
                            >
                                <X size={11} />
                            </button>
                        )}
                    </div>
                )}
            </div>

            {isExpanded && (
                <div style={styles.chipViewport}>
                    {displayedItems.length === 0 ? (
                        <span style={styles.emptyText}>Không tìm thấy điểm cầu khớp "{search}".</span>
                    ) : (
                        <>
                            {displayedItems.map((p) => (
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
                                    <GripVertical size={11} color="var(--text-dim)" />
                                    <span style={styles.chipName} title={p.name}>
                                        {p.name}
                                    </span>
                                    {p.spotlight_queue_position !== undefined ? (
                                        <span
                                            className="ops-badge ops-badge--orange"
                                            title="Đã bật Spotlight — đang ở hàng đợi chờ lên ô chính"
                                        >
                                            Q#{p.spotlight_queue_position}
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
                                        <span className="ops-badge ops-badge--indigo">
                                            Pin #{p.pinnedSlot + 1}
                                        </span>
                                    )}
                                    <span className="ops-badge">{formatRoleLabel(p.role)}</span>
                                </div>
                            ))}
                            {remainingCount > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setVisibleLimit((v) => v + CHIP_PAGE_SIZE)}
                                    className="ops-btn ops-btn--xs"
                                >
                                    +{Math.min(CHIP_PAGE_SIZE, remainingCount)} / còn {remainingCount} điểm cầu
                                </button>
                            )}
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export const OverflowParticipantsBar = memo(OverflowParticipantsBarComponent);

const styles: Record<string, CSSProperties> = {
    overflowBox: {
        padding: '6px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    headerRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
    },
    toggleBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        border: 'none',
        background: 'transparent',
        padding: 0,
        color: 'var(--text-secondary)',
        fontSize: 11.5,
        fontWeight: 600,
        cursor: 'pointer',
    },
    collapsedHint: {
        fontSize: 11,
        fontWeight: 400,
        color: 'var(--text-dim)',
    },
    searchWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        padding: '0 6px',
        height: 22,
        width: 185,
        backgroundColor: 'var(--surface-input)',
        border: '1px solid var(--border-default)',
    },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11,
        outline: 'none',
        width: '100%',
    },
    chipViewport: {
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 5,
        maxHeight: 112,
        overflowY: 'auto',
        paddingRight: 2,
    },
    overflowChip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 7px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--border-default)',
        color: 'var(--text-primary)',
        fontSize: 11,
        maxWidth: 220,
    },
    chipName: {
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        maxWidth: 120,
    },
    emptyText: {
        fontSize: 11,
        color: 'var(--text-muted)',
        padding: '2px 0',
    },
};
