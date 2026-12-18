import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportHeight, setViewportHeight] = useState(380);
    const tableWrapRef = useRef<HTMLDivElement | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const prevResetKeyRef = useRef(`${filterChip}:${searchText}`);

    const isVirtualized = isBodyOpen && tableRows.length > VIRTUAL_THRESHOLD;

    useEffect(
        () => () => {
            if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
        },
        []
    );

    useLayoutEffect(() => {
        const el = tableWrapRef.current;
        if (!el || !isVirtualized) return;
        const h = Math.round(el.clientHeight);
        if (h > 0) {
            setViewportHeight((prev) => (Math.abs(prev - h) >= 2 ? h : prev));
        }
    }, [isVirtualized]);

    useEffect(() => {
        const el = tableWrapRef.current;
        if (!el || !isVirtualized || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
            const h = entries[0]?.contentRect.height;
            if (typeof h === 'number' && h > 0) {
                const rounded = Math.round(h);
                setViewportHeight((prev) => (Math.abs(prev - rounded) >= 2 ? rounded : prev));
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [isVirtualized]);

    useEffect(() => {
        const nextKey = `${filterChip}:${searchText}`;
        if (prevResetKeyRef.current === nextKey) return;
        prevResetKeyRef.current = nextKey;
        if (tableWrapRef.current && tableWrapRef.current.scrollTop !== 0) {
            tableWrapRef.current.scrollTop = 0;
        }
        queueMicrotask(() => setScrollTop((prev) => (prev === 0 ? prev : 0)));
    }, [filterChip, searchText]);

    const handleTableScroll = useCallback(() => {
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            const nextTop = tableWrapRef.current?.scrollTop ?? 0;
            setScrollTop((prev) => (prev === nextTop ? prev : nextTop));
        });
    }, []);

    const { visibleRows, topSpacerHeight, bottomSpacerHeight } = useMemo(() => {
        if (!isVirtualized) {
            return { visibleRows: tableRows, topSpacerHeight: 0, bottomSpacerHeight: 0 };
        }
        const total = tableRows.length;
        const totalHeight = total * VIRTUAL_ROW_HEIGHT;
        const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
        const effectiveTop = Math.min(scrollTop, maxScrollTop);

        let start = Math.max(0, Math.floor(effectiveTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
        // Giữ nguyên tính chẵn/lẻ cho :nth-child(even) khi chèn 1 dòng đệm phía trên
        if (start > 0 && start % 2 === 0) start -= 1;
        const end = Math.min(
            total,
            Math.ceil((effectiveTop + viewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN
        );
        return {
            visibleRows: tableRows.slice(start, end),
            topSpacerHeight: start * VIRTUAL_ROW_HEIGHT,
            bottomSpacerHeight: Math.max(0, (total - end) * VIRTUAL_ROW_HEIGHT),
        };
    }, [isVirtualized, scrollTop, tableRows, viewportHeight]);

    return {
        tableWrapRef,
        isVirtualized,
        handleTableScroll,
        visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    };
}
