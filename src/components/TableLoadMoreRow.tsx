import type { FC } from 'react';
import { ChevronDown, ChevronsDown } from 'lucide-react';

interface TableLoadMoreRowProps {
    colSpan: number;
    visibleCount: number;
    totalCount: number;
    remainingCount: number;
    nextBatchSize: number;
    onShowMore: () => void;
    onShowAll?: () => void;
}

export const TableLoadMoreRow: FC<TableLoadMoreRowProps> = ({
    colSpan,
    visibleCount,
    totalCount,
    remainingCount,
    nextBatchSize,
    onShowMore,
    onShowAll,
}) => {
    if (remainingCount <= 0) return null;

    return (
        <tr data-load-more-row="true" className="bg-[var(--surface-sub)]">
            <td colSpan={colSpan} className="py-1.5 px-2.5 text-center">
                <div className="inline-flex items-center justify-center gap-2 flex-wrap text-[11px] text-[var(--text-muted)]">
                    <span className="ops-tabular">
                        Đang hiển thị <strong className="text-[var(--text-primary)]">{visibleCount}</strong> /{' '}
                        {totalCount}
                    </span>
                    <button
                        type="button"
                        onClick={onShowMore}
                        className="ops-btn ops-btn--xs ops-btn--sky-soft"
                    >
                        <ChevronDown size={11} />
                        Xem thêm (+{nextBatchSize})
                    </button>
                    {onShowAll && remainingCount > nextBatchSize && (
                        <button
                            type="button"
                            onClick={onShowAll}
                            className="ops-btn ops-btn--xs"
                        >
                            <ChevronsDown size={11} />
                            Xem tất cả ({totalCount})
                        </button>
                    )}
                </div>
            </td>
        </tr>
    );
};
