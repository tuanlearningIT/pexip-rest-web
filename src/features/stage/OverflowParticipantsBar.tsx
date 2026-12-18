import { memo, useMemo, useState, type DragEvent, type FC } from 'react';
import { ChevronDown, ChevronRight, GripVertical, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { OverflowParticipantItem } from '@/types/layout';
import { formatRoleLabel, safeTrim } from '@/utils/formatters';

const CHIP_PAGE_SIZE = 40;
const RIBBON_PREVIEW_COUNT = 28;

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
    const { t } = useTranslation();
    const [expandedDrawer, setExpandedDrawer] = useState(false);
    const [search, setSearch] = useState('');
    const [visibleLimit, setVisibleLimit] = useState(CHIP_PAGE_SIZE);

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
        const q = safeTrim(search).toLowerCase();
        if (!q) return prioritizedItems;
        return prioritizedItems.filter((p) => p.name.toLowerCase().includes(q));
    }, [prioritizedItems, search]);

    if (items.length === 0) return null;

    const displayedItems = expandedDrawer
        ? filteredItems.slice(0, visibleLimit)
        : prioritizedItems.slice(0, RIBBON_PREVIEW_COUNT);
    const remainingCount = Math.max(0, filteredItems.length - displayedItems.length);

    return (
        <div className="px-2 py-[5px] bg-[var(--surface-sub)] border-t border-[var(--border-subtle)] flex flex-col gap-1.5">
            {/* Thanh cuộn ngang 1 dòng gọn gàng giống Vinteo Off-stage strip */}
            <div className="flex items-center gap-[5px] min-w-0">
                <button
                    type="button"
                    onClick={() => setExpandedDrawer((v) => !v)}
                    className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[var(--text-muted)] text-[10.5px] font-bold cursor-pointer shrink-0 whitespace-nowrap"
                    aria-expanded={expandedDrawer}
                    title={
                        expandedDrawer
                            ? t('room.stage.offStageCollapseTitle')
                            : t('room.stage.offStageExpandTitle')
                    }
                >
                    {expandedDrawer ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span>{t('room.stage.offStageLabel', { count: items.length })}</span>
                </button>

                {spotlightQueuedCount > 0 && (
                    <span className="ops-badge ops-badge--orange ops-tabular shrink-0">
                        {t('room.stage.queuedSpotlightCount', { count: spotlightQueuedCount })}
                    </span>
                )}

                {!expandedDrawer ? (
                    <div className="flex-1 min-w-0 flex items-center gap-[5px] overflow-x-auto">
                        {displayedItems.map((p) => (
                            <div
                                key={p.uuid}
                                draggable={canDrag}
                                onDragStart={(e) => onDragStart(e, p.uuid)}
                                onDragEnd={onDragEnd}
                                className={`ops-btn ops-btn--xs max-w-[160px] shrink-0 select-none ${
                                    canDrag ? 'cursor-grab' : 'cursor-default'
                                } ${draggedUuid === p.uuid ? 'opacity-45' : 'opacity-100'}`}
                                title={t('room.stage.offStageOverflowChipTitle', {
                                    name: p.name,
                                    role: formatRoleLabel(p.role),
                                })}
                            >
                                <span className="font-medium max-w-[130px] truncate">{p.name}</span>
                                {p.spotlight_queue_position !== undefined && (
                                    <span className="ops-badge ops-badge--orange">Q#{p.spotlight_queue_position}</span>
                                )}
                            </div>
                        ))}
                        {items.length > RIBBON_PREVIEW_COUNT && (
                            <button
                                type="button"
                                onClick={() => setExpandedDrawer(true)}
                                className="ops-btn ops-btn--xs shrink-0 whitespace-nowrap"
                            >
                                {t('room.stage.offStageMore', { count: items.length - RIBBON_PREVIEW_COUNT })}
                            </button>
                        )}
                    </div>
                ) : (
                    items.length > 12 && (
                        <div className="ops-search-box inline-flex items-center gap-1 px-1.5 h-[22px] w-[195px] ml-auto bg-[var(--surface-input)] border border-[var(--border-default)]">
                            <Search size={11} className="text-[var(--text-dim)] shrink-0" />
                            <input
                                className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[11px] outline-none w-full"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setVisibleLimit(CHIP_PAGE_SIZE);
                                }}
                                placeholder={t('room.stage.offStageFilterPlaceholder')}
                            />
                            {search && (
                                <button
                                    type="button"
                                    className="ops-search-clear"
                                    onClick={() => {
                                        setSearch('');
                                        setVisibleLimit(CHIP_PAGE_SIZE);
                                    }}
                                    aria-label={t('room.stage.offStageClearAria')}
                                >
                                    <X size={11} />
                                </button>
                            )}
                        </div>
                    )
                )}
            </div>

            {expandedDrawer && (
                <div className="flex flex-wrap items-center gap-[5px] max-h-[112px] overflow-y-auto pr-0.5">
                    {displayedItems.length === 0 ? (
                        <span className="text-[11px] text-[var(--text-muted)] py-0.5">
                            {t('room.stage.offStageNoMatch', { query: search })}
                        </span>
                    ) : (
                        <>
                            {displayedItems.map((p) => (
                                <div
                                    key={p.uuid}
                                    draggable={canDrag}
                                    onDragStart={(e) => onDragStart(e, p.uuid)}
                                    onDragEnd={onDragEnd}
                                    className={`inline-flex items-center gap-[5px] px-[7px] py-[3px] bg-[var(--surface-card)] border border-[var(--border-default)] text-[var(--text-primary)] text-[11px] max-w-[220px] ${
                                        canDrag ? 'cursor-grab' : 'cursor-default'
                                    } ${draggedUuid === p.uuid ? 'opacity-45' : 'opacity-100'}`}
                                >
                                    <GripVertical size={11} className="text-[var(--text-dim)]" />
                                    <span className="font-semibold truncate max-w-[120px]" title={p.name}>
                                        {p.name}
                                    </span>
                                    {p.spotlight_queue_position !== undefined ? (
                                        <span
                                            className="ops-badge ops-badge--orange"
                                            title={t('room.stage.offStageQueueTitle')}
                                        >
                                            Q#{p.spotlight_queue_position}
                                        </span>
                                    ) : (
                                        p.is_spotlighted && (
                                            <span
                                                className="ops-badge ops-badge--amber"
                                                title={t('room.stage.offStageSpotlightTitle')}
                                            >
                                                {t('room.stage.spotlightTag')}
                                            </span>
                                        )
                                    )}
                                    {p.pinnedSlot !== undefined && (
                                        <span className="ops-badge ops-badge--indigo">
                                            {t('room.stage.offStagePinBadge', { slot: p.pinnedSlot + 1 })}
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
                                    {t('room.stage.offStageShowMore', {
                                        step: Math.min(CHIP_PAGE_SIZE, remainingCount),
                                        remaining: remainingCount,
                                    })}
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
