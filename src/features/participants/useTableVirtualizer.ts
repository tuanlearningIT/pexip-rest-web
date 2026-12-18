import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    VIRTUAL_OVERSCAN,
    VIRTUAL_ROW_HEIGHT,
    VIRTUAL_THRESHOLD,
    type FilterChip,
    type VirtualTableRow,
} from './participantTableTypes';

export function useTableVirtualizer(
    tableRows: VirtualTableRow[],
    isBodyOpen: boolean,
    filterChip: FilterChip,
    searchText: string
) {
    const {
        containerRef: tableWrapRef,
        isVirtualized,
        handleScroll: handleTableScroll,
        visibleItems: visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useListVirtualizer(isBodyOpen ? tableRows : [], {
        rowHeight: VIRTUAL_ROW_HEIGHT,
        threshold: VIRTUAL_THRESHOLD,
        overscan: VIRTUAL_OVERSCAN,
        resetKey: `${filterChip}:${searchText}`,
    });

    return {
        tableWrapRef,
        isVirtualized,
        handleTableScroll,
        visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    };
}
