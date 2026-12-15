import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface UseListVirtualizerOptions {
    rowHeight: number;
    threshold?: number;
    overscan?: number;
    resetKey?: string;
}

/**
 * Ảo hóa danh sách dạng bảng/list cố định chiều cao dòng bằng rAF + ResizeObserver,
 * giữ nguyên DOM nhẹ mượt khi danh bạ hoặc danh sách vượt hàng trăm mục.
 */
export function useListVirtualizer<T>(
    items: readonly T[],
    { rowHeight, threshold = 80, overscan = 10, resetKey = '' }: UseListVirtualizerOptions
) {
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportHeight, setViewportHeight] = useState(320);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const scrollRafRef = useRef<number | null>(null);

    const isVirtualized = items.length > threshold;

    useEffect(
        () => () => {
            if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
        },
        []
    );

    useEffect(() => {
        const el = containerRef.current;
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
        if (containerRef.current) {
            containerRef.current.scrollTop = 0;
        }
        queueMicrotask(() => setScrollTop(0));
    }, [resetKey]);

    const handleScroll = useCallback(() => {
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            setScrollTop(containerRef.current?.scrollTop ?? 0);
        });
    }, []);

    const { visibleItems, topSpacerHeight, bottomSpacerHeight } = useMemo(() => {
        if (!isVirtualized) {
            return { visibleItems: items, topSpacerHeight: 0, bottomSpacerHeight: 0 };
        }
        const total = items.length;
        const totalHeight = total * rowHeight;
        const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
        const effectiveTop = Math.min(scrollTop, maxScrollTop);

        let start = Math.max(0, Math.floor(effectiveTop / rowHeight) - overscan);
        if (start > 0 && start % 2 === 0) start -= 1;
        const end = Math.min(total, Math.ceil((effectiveTop + viewportHeight) / rowHeight) + overscan);
        return {
            visibleItems: items.slice(start, end),
            topSpacerHeight: start * rowHeight,
            bottomSpacerHeight: Math.max(0, (total - end) * rowHeight),
        };
    }, [isVirtualized, items, overscan, rowHeight, scrollTop, viewportHeight]);

    return {
        containerRef,
        isVirtualized,
        handleScroll,
        visibleItems,
        topSpacerHeight,
        bottomSpacerHeight,
    };
}
