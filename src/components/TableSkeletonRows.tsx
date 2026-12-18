import { memo, type FC } from 'react';

const DEFAULT_WIDTHS = ['72%', '58%', '64%', '48%', '54%', '42%', '60%', '46%', '52%', '40%'] as const;

export interface TableSkeletonRowsProps {
    columns: number;
    rowHeight: number;
    count?: number;
    widths?: readonly string[];
}

export const TableSkeletonRows: FC<TableSkeletonRowsProps> = memo(
    ({ columns, rowHeight, count = 8, widths = DEFAULT_WIDTHS }) => {
        const barHeight = Math.max(8, Math.min(12, Math.round(rowHeight * 0.34)));
        return (
            <>
                {Array.from({ length: count }, (_, rowIdx) => (
                    <tr
                        key={rowIdx}
                        aria-hidden="true"
                        className="ops-skeleton-row"
                        style={{ height: rowHeight }}
                    >
                        {Array.from({ length: columns }, (_, colIdx) => {
                            const width = widths[(colIdx + rowIdx) % widths.length] ?? '56%';
                            return (
                                <td key={colIdx} className="ops-skeleton-cell">
                                    <span
                                        className="ops-skeleton-bar"
                                        style={{ width, height: barHeight }}
                                    />
                                </td>
                            );
                        })}
                    </tr>
                ))}
            </>
        );
    }
);
