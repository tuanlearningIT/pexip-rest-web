import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { computeVirtualWindow, type VirtualWindowRange } from '@/utils/virtualWindow';

interface UseListVirtualizerOptions {
    rowHeight: number;
    threshold?: number;
    overscan?: number;
    hysteresis?: number;
    resetKey?: string;
}

interface VirtualWindowState {
    resetKey: string;
    scrollTop: number;
    viewportHeight: number;
    range: VirtualWindowRange;
}

/**
 * High-performance fixed-row list virtualizer using rAF + ResizeObserver + range hysteresis.
 * Adapts automatically to container viewport height and only commits React state updates when
 * scrolling nears the overscan boundary — keeping mounted DOM nodes minimal while staying smooth.
 */
export function useListVirtualizer<T>(
    items: readonly T[],
    {
        rowHeight,
        threshold = 20,
        overscan = 5,
        hysteresis,
        resetKey = '',
    }: UseListVirtualizerOptions
) {
    const isVirtualized = items.length > threshold;
    const containerRef = useRef<HTMLDivElement | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const scrollTopRef = useRef(0);
    const viewportHeightRef = useRef(320);
    const totalRef = useRef(items.length);
    const prevResetKeyRef = useRef(resetKey);

    const [windowState, setWindowState] = useState<VirtualWindowState>(() => ({
        resetKey,
        scrollTop: 0,
        viewportHeight: 320,
        range: computeVirtualWindow({
            total: items.length,
            scrollTop: 0,
            viewportHeight: 320,
            rowHeight,
            overscan,
            hysteresis,
        }),
    }));

    const rangeRef = useRef<VirtualWindowRange>(windowState.range);

    useLayoutEffect(() => {
        totalRef.current = items.length;
    }, [items.length]);

    const syncWindow = useCallback(
        (forceRecompute = false) => {
            if (!isVirtualized) return;
            const currentScrollTop = scrollTopRef.current;
            const currentViewportHeight = viewportHeightRef.current;
            const next = computeVirtualWindow({
                total: totalRef.current,
                scrollTop: currentScrollTop,
                viewportHeight: currentViewportHeight,
                rowHeight,
                overscan,
                hysteresis,
                prevRange: forceRecompute ? null : rangeRef.current,
            });
            const prev = rangeRef.current;
            if (!forceRecompute && prev.start === next.start && prev.end === next.end) return;
            rangeRef.current = next;
            setWindowState((cur) => {
                if (
                    cur.resetKey === prevResetKeyRef.current &&
                    cur.range.start === next.start &&
                    cur.range.end === next.end &&
                    cur.viewportHeight === currentViewportHeight &&
                    !forceRecompute
                ) {
                    return cur;
                }
                return {
                    resetKey: prevResetKeyRef.current,
                    scrollTop: currentScrollTop,
                    viewportHeight: currentViewportHeight,
                    range: next,
                };
            });
        },
        [hysteresis, isVirtualized, overscan, rowHeight]
    );

    useEffect(
        () => () => {
            if (scrollRafRef.current !== null) {
                window.cancelAnimationFrame(scrollRafRef.current);
            }
        },
        []
    );

    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el || !isVirtualized) return;
        const h = Math.round(el.clientHeight);
        if (h > 0 && Math.abs(viewportHeightRef.current - h) >= 2) {
            viewportHeightRef.current = h;
            syncWindow(true);
        }
    }, [isVirtualized, syncWindow]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || !isVirtualized || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
            const h = entries[0]?.contentRect.height;
            if (typeof h === 'number' && h > 0) {
                const rounded = Math.round(h);
                if (Math.abs(viewportHeightRef.current - rounded) >= 2) {
                    viewportHeightRef.current = rounded;
                    syncWindow(true);
                }
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [isVirtualized, syncWindow]);

    useEffect(() => {
        if (prevResetKeyRef.current === resetKey) return;
        prevResetKeyRef.current = resetKey;
        scrollTopRef.current = 0;
        if (containerRef.current && containerRef.current.scrollTop !== 0) {
            containerRef.current.scrollTop = 0;
        }
        const currentViewportHeight = viewportHeightRef.current;
        const initial = computeVirtualWindow({
            total: totalRef.current,
            scrollTop: 0,
            viewportHeight: currentViewportHeight,
            rowHeight,
            overscan,
            hysteresis,
        });
        rangeRef.current = initial;
        queueMicrotask(() => {
            setWindowState((prev) =>
                prev.resetKey === resetKey &&
                prev.scrollTop === 0 &&
                prev.viewportHeight === currentViewportHeight &&
                prev.range.start === initial.start &&
                prev.range.end === initial.end
                    ? prev
                    : {
                          resetKey,
                          scrollTop: 0,
                          viewportHeight: currentViewportHeight,
                          range: initial,
                      }
            );
        });
    }, [hysteresis, overscan, resetKey, rowHeight]);

    const handleScroll = useCallback(() => {
        if (!isVirtualized) return;
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            const el = containerRef.current;
            if (!el) return;
            scrollTopRef.current = el.scrollTop;
            syncWindow(false);
        });
    }, [isVirtualized, syncWindow]);

    const activeRange = useMemo<VirtualWindowRange>(() => {
        if (!isVirtualized) {
            return { start: 0, end: items.length };
        }
        if (windowState.resetKey !== resetKey) {
            return computeVirtualWindow({
                total: items.length,
                scrollTop: 0,
                viewportHeight: windowState.viewportHeight,
                rowHeight,
                overscan,
                hysteresis,
            });
        }
        const { start, end } = windowState.range;
        if (end <= items.length && start <= end) {
            const minExpected = Math.ceil(windowState.viewportHeight / rowHeight) + overscan;
            if (end < items.length && end - start < minExpected) {
                return computeVirtualWindow({
                    total: items.length,
                    scrollTop: windowState.scrollTop,
                    viewportHeight: windowState.viewportHeight,
                    rowHeight,
                    overscan,
                    hysteresis,
                });
            }
            return windowState.range;
        }
        return computeVirtualWindow({
            total: items.length,
            scrollTop: windowState.scrollTop,
            viewportHeight: windowState.viewportHeight,
            rowHeight,
            overscan,
            hysteresis,
        });
    }, [hysteresis, isVirtualized, items.length, overscan, resetKey, rowHeight, windowState]);

    useLayoutEffect(() => {
        rangeRef.current = activeRange;
    }, [activeRange]);

    const { visibleItems, topSpacerHeight, bottomSpacerHeight } = useMemo(() => {
        if (!isVirtualized) {
            return { visibleItems: items, topSpacerHeight: 0, bottomSpacerHeight: 0 };
        }
        const { start, end } = activeRange;
        return {
            visibleItems: items.slice(start, end),
            topSpacerHeight: start * rowHeight,
            bottomSpacerHeight: Math.max(0, (items.length - end) * rowHeight),
        };
    }, [activeRange, isVirtualized, items, rowHeight]);

    return {
        containerRef,
        isVirtualized,
        handleScroll,
        visibleItems,
        topSpacerHeight,
        bottomSpacerHeight,
    };
}
