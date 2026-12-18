import { useCallback, useMemo, useState } from 'react';

export interface ProgressiveSlice {
    visibleCount: number;
    totalCount: number;
    remainingCount: number;
    nextBatchSize: number;
    hasMore: boolean;
}

export function computeProgressiveSlice(
    totalCount: number,
    requestedCount: number,
    step: number
): ProgressiveSlice {
    const safeTotal = Math.max(0, Math.floor(totalCount));
    const safeStep = Math.max(1, Math.floor(step));
    const clampedVisible = Math.min(safeTotal, Math.max(0, Math.floor(requestedCount)));
    const remainingCount = Math.max(0, safeTotal - clampedVisible);
    return {
        visibleCount: clampedVisible,
        totalCount: safeTotal,
        remainingCount,
        nextBatchSize: Math.min(remainingCount, safeStep),
        hasMore: remainingCount > 0,
    };
}

export interface UseProgressiveListOptions {
    initialCount?: number;
    step?: number;
    resetKey?: string | number;
}

export interface ProgressiveListResult<T> extends ProgressiveSlice {
    visibleItems: readonly T[];
    showMore: () => void;
    showAll: () => void;
    reset: () => void;
}

export function useProgressiveList<T>(
    items: readonly T[],
    options: UseProgressiveListOptions = {}
): ProgressiveListResult<T> {
    const initialCount = Math.max(1, options.initialCount ?? 50);
    const step = Math.max(1, options.step ?? 50);
    const resetKey = options.resetKey;

    const [limitState, setLimitState] = useState<{
        key: string | number | undefined;
        count: number;
    }>(() => ({ key: resetKey, count: initialCount }));

    const limit = limitState.key === resetKey ? limitState.count : initialCount;

    const slice = useMemo(
        () => computeProgressiveSlice(items.length, limit, step),
        [items.length, limit, step]
    );

    const visibleItems = useMemo(
        () => (slice.hasMore ? items.slice(0, slice.visibleCount) : items),
        [items, slice.hasMore, slice.visibleCount]
    );

    const showMore = useCallback(() => {
        setLimitState((prev) => ({
            key: resetKey,
            count: (prev.key === resetKey ? prev.count : initialCount) + step,
        }));
    }, [initialCount, resetKey, step]);

    const showAll = useCallback(() => {
        setLimitState({ key: resetKey, count: Number.MAX_SAFE_INTEGER });
    }, [resetKey]);

    const reset = useCallback(() => {
        setLimitState({ key: resetKey, count: initialCount });
    }, [initialCount, resetKey]);

    return {
        ...slice,
        visibleItems,
        showMore,
        showAll,
        reset,
    };
}
