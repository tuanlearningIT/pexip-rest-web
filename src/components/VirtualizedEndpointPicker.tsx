import { memo, useDeferredValue, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { Check, Search, X } from 'lucide-react';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { safeTrim } from '@/utils/formatters';

export interface EndpointPickerOption {
    id: string;
    name: string;
    alias?: string;
}

interface VirtualizedEndpointPickerProps {
    items: readonly EndpointPickerOption[];
    selectedIds: ReadonlySet<string> | readonly string[];
    onToggle: (id: string) => void;
    onSelectMany?: (ids: string[]) => void;
    onClearAll?: () => void;
    label?: string;
    columns?: 2 | 3;
    maxHeight?: number;
    placeholder?: string;
    emptyText?: string;
    compact?: boolean;
}

const ROW_HEIGHT_DEFAULT = 34;
const ROW_HEIGHT_COMPACT = 30;

const VirtualizedEndpointPickerComponent: FC<VirtualizedEndpointPickerProps> = ({
    items,
    selectedIds,
    onToggle,
    onSelectMany,
    onClearAll,
    label,
    columns = 3,
    maxHeight = 216,
    placeholder,
    emptyText = 'Không tìm thấy điểm cầu phù hợp.',
    compact = false,
}) => {
    const [tab, setTab] = useState<'all' | 'selected'>('all');
    const [query, setQuery] = useState('');
    const deferredQuery = useDeferredValue(query);
    const inputRef = useRef<HTMLInputElement | null>(null);

    const selectedSet = useMemo<ReadonlySet<string>>(
        () => (selectedIds instanceof Set ? selectedIds : new Set(selectedIds)),
        [selectedIds]
    );

    const selectedCount = useMemo(() => {
        if (selectedSet.size === 0) return 0;
        let count = 0;
        for (let i = 0; i < items.length; i++) {
            if (selectedSet.has(items[i].id)) count += 1;
        }
        return count;
    }, [items, selectedSet]);

    const filteredItems = useMemo(() => {
        const q = safeTrim(deferredQuery).toLowerCase();
        const result: EndpointPickerOption[] = [];
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (tab === 'selected' && !selectedSet.has(item.id)) continue;
            if (q) {
                const nameMatch = safeTrim(item.name).toLowerCase().includes(q);
                const aliasMatch = safeTrim(item.alias).toLowerCase().includes(q);
                if (!nameMatch && !aliasMatch) continue;
            }
            result.push(item);
        }
        return result;
    }, [deferredQuery, items, selectedSet, tab]);

    const filteredUnselectedIds = useMemo(() => {
        const ids: string[] = [];
        for (let i = 0; i < filteredItems.length; i++) {
            if (!selectedSet.has(filteredItems[i].id)) ids.push(filteredItems[i].id);
        }
        return ids;
    }, [filteredItems, selectedSet]);

    const handleSelectAllFiltered = () => {
        if (filteredUnselectedIds.length === 0) return;
        if (onSelectMany) {
            onSelectMany(filteredUnselectedIds);
            return;
        }
        for (let i = 0; i < filteredUnselectedIds.length; i++) {
            onToggle(filteredUnselectedIds[i]);
        }
    };

    const handleClearAll = () => {
        if (selectedCount === 0) return;
        if (onClearAll) {
            onClearAll();
            return;
        }
        for (let i = 0; i < items.length; i++) {
            if (selectedSet.has(items[i].id)) onToggle(items[i].id);
        }
    };

    // Chunk into fixed-column rows so virtual scrolling works smoothly on 2D grids
    const rows = useMemo(() => {
        const chunked: EndpointPickerOption[][] = [];
        for (let i = 0; i < filteredItems.length; i += columns) {
            chunked.push(filteredItems.slice(i, i + columns));
        }
        return chunked;
    }, [columns, filteredItems]);

    const rowHeight = compact ? ROW_HEIGHT_COMPACT : ROW_HEIGHT_DEFAULT;
    const {
        containerRef,
        handleScroll,
        visibleItems: visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useListVirtualizer(rows, {
        rowHeight,
        threshold: 8,
        overscan: 3,
        resetKey: `${tab}:${deferredQuery}:${columns}`,
    });

    const resolvedPlaceholder =
        placeholder ?? `Tìm nhanh trong ${items.length} điểm cầu theo tên hoặc số...`;

    const gridColsClass = columns === 2 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-3';

    return (
        <div className="flex flex-col gap-1.5 w-full min-w-0">
            {label && (
                <span className="text-[11px] font-semibold text-[var(--cal-text-muted,var(--text-secondary))]">
                    {label}
                </span>
            )}
            <div className="flex items-center justify-start gap-1.5 flex-wrap">
                <div className="inline-flex border border-[var(--cal-border,var(--border-default))] bg-[var(--cal-cell,var(--surface-panel))]">
                    <button
                        type="button"
                        onClick={() => setTab('all')}
                        className={`h-[22px] px-2 text-[10.5px] font-semibold border-0 cursor-pointer transition-colors ${
                            tab === 'all'
                                ? 'bg-[var(--cal-accent-bg,var(--accent-primary))] text-[var(--cal-accent-fg,#ffffff)]'
                                : 'bg-transparent text-[var(--cal-text-muted,var(--text-secondary))] hover:bg-[var(--cal-hover,var(--surface-tab-hover))]'
                        }`}
                    >
                        Tất cả ({items.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('selected')}
                        className={`h-[22px] px-2 text-[10.5px] font-semibold border-0 border-l border-[var(--cal-border,var(--border-default))] cursor-pointer transition-colors ${
                            tab === 'selected'
                                ? 'bg-[var(--cal-accent-bg,var(--accent-primary))] text-[var(--cal-accent-fg,#ffffff)]'
                                : 'bg-transparent text-[var(--cal-text-muted,var(--text-secondary))] hover:bg-[var(--cal-hover,var(--surface-tab-hover))]'
                        }`}
                    >
                        Đã chọn ({selectedCount})
                    </button>
                </div>
                <div className="inline-flex border border-[var(--cal-border,var(--border-default))] bg-[var(--cal-cell,var(--surface-panel))]">
                    <button
                        type="button"
                        onClick={handleSelectAllFiltered}
                        disabled={filteredUnselectedIds.length === 0}
                        className="h-[22px] px-2 text-[10.5px] font-medium border-0 bg-transparent text-[var(--cal-text-secondary,var(--text-secondary))] hover:bg-[var(--cal-hover,var(--surface-tab-hover))] hover:text-[var(--cal-text,var(--text-primary))] cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
                        title={
                            safeTrim(deferredQuery)
                                ? `Chọn tất cả ${filteredUnselectedIds.length} điểm cầu đang lọc`
                                : 'Chọn tất cả điểm cầu'
                        }
                    >
                        Chọn tất cả
                    </button>
                    <button
                        type="button"
                        onClick={handleClearAll}
                        disabled={selectedCount === 0}
                        className="h-[22px] px-2 text-[10.5px] font-medium border-0 border-l border-[var(--cal-border,var(--border-default))] bg-transparent text-[var(--cal-text-muted,var(--text-muted))] hover:bg-[var(--cal-hover,var(--surface-tab-hover))] hover:text-[var(--badge-red-text)] cursor-pointer disabled:opacity-40 disabled:cursor-default transition-colors"
                        title="Bỏ chọn toàn bộ điểm cầu đã chọn"
                    >
                        Bỏ chọn hết
                    </button>
                </div>
            </div>

            <div className="relative flex items-center bg-[var(--cal-cell,var(--surface-input))] border border-[var(--cal-border,var(--border-default))] h-[28px] px-2 gap-1.5">
                <Search
                    size={12}
                    className="text-[var(--text-dim)] shrink-0"
                    aria-hidden="true"
                />
                <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={resolvedPlaceholder}
                    aria-label={resolvedPlaceholder}
                    className="flex-1 min-w-0 border-0 bg-transparent text-[11.5px] text-[var(--cal-text,var(--text-primary))] outline-none"
                />
                {query && (
                    <button
                        type="button"
                        onClick={() => {
                            setQuery('');
                            inputRef.current?.focus();
                        }}
                        className="border-0 bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0 inline-flex items-center cursor-pointer"
                        title="Xóa từ khóa tìm kiếm"
                        aria-label="Xóa từ khóa tìm kiếm"
                    >
                        <X size={11} />
                    </button>
                )}
            </div>

            <div
                ref={containerRef}
                onScroll={handleScroll}
                style={{ maxHeight, willChange: 'scroll-position', overscrollBehavior: 'contain' }}
                className="overflow-y-auto border border-[var(--cal-border,var(--border-default))] bg-[var(--cal-cell,var(--surface-panel))] p-1.5"
            >
                {filteredItems.length === 0 ? (
                    <div className="py-5 text-center text-[11.5px] text-[var(--cal-text-muted,var(--text-muted))]">
                        {tab === 'selected' && selectedCount === 0
                            ? 'Chưa chọn điểm cầu nào.'
                            : emptyText}
                    </div>
                ) : (
                    <div className="flex flex-col">
                        {topSpacerHeight > 0 && (
                            <div
                                aria-hidden="true"
                                className="ops-virtual-spacer-skeleton"
                                style={{ height: topSpacerHeight, flexShrink: 0, '--vrow-h': `${rowHeight}px` } as CSSProperties}
                            />
                        )}
                        {visibleRows.map((row, rowIdx) => (
                            <div
                                key={row[0]?.id ?? rowIdx}
                                style={{ height: rowHeight }}
                                className={`grid ${gridColsClass} gap-1.5 pb-1.5 box-border`}
                            >
                                {row.map((item) => {
                                    const picked = selectedSet.has(item.id);
                                    const normalizedAlias = safeTrim(item.alias);
                                    const showAlias =
                                        Boolean(normalizedAlias) &&
                                        normalizedAlias.toLowerCase() !== safeTrim(item.name).toLowerCase();
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => onToggle(item.id)}
                                            title={showAlias ? `${item.name} (${normalizedAlias})` : item.name}
                                            className={`h-full px-2 border text-left cursor-pointer flex items-center justify-between gap-1.5 min-w-0 ${
                                                picked
                                                    ? 'bg-[var(--cal-selection-bg,var(--badge-sky-bg))] border-[var(--cal-selection-border,var(--accent-primary))] text-[var(--cal-text,var(--text-primary))] font-semibold'
                                                    : 'bg-[var(--cal-cell,var(--surface-panel))] border-[var(--cal-border,var(--border-default))] text-[var(--cal-text-secondary,var(--text-primary))] hover:bg-[var(--cal-hover,var(--surface-tab-hover))]'
                                            }`}
                                        >
                                            <span className="inline-flex items-center gap-1 min-w-0 flex-1">
                                                {picked && (
                                                    <Check
                                                        size={11}
                                                        className="text-[var(--cal-accent-bg,var(--text-accent))] shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <span className="truncate text-[11px] leading-tight">
                                                    {item.name}
                                                </span>
                                            </span>
                                            {showAlias && (
                                                <span className="ops-mono ops-tabular text-[10px] text-[var(--cal-text-muted,var(--text-muted))] shrink-0 max-w-[84px] truncate">
                                                    {normalizedAlias}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                        {bottomSpacerHeight > 0 && (
                            <div
                                aria-hidden="true"
                                className="ops-virtual-spacer-skeleton"
                                style={{ height: bottomSpacerHeight, flexShrink: 0, '--vrow-h': `${rowHeight}px` } as CSSProperties}
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export const VirtualizedEndpointPicker = memo(VirtualizedEndpointPickerComponent);
