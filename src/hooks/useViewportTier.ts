import { useSyncExternalStore } from 'react';
import { BREAKPOINTS } from '@/constants/layout';

export interface ViewportSnapshot {
    /** <= 767px (Mobile & Narrow split: Right Studio Rail docks at bottom with tabs) */
    isNarrowViewport: boolean;
    /** <= 1024px (Mobile + Tablet: Left Sidebar becomes slide-over drawer) */
    isCompactViewport: boolean;
}

const QUERIES = {
    narrowViewport: `(max-width: ${BREAKPOINTS.narrowMax}px)`,
    compactViewport: `(max-width: ${BREAKPOINTS.compactMax}px)`,
} as const;

const SERVER_SNAPSHOT: ViewportSnapshot = {
    isNarrowViewport: false,
    isCompactViewport: false,
};

function computeSnapshot(): ViewportSnapshot {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return SERVER_SNAPSHOT;
    }
    return {
        isNarrowViewport: window.matchMedia(QUERIES.narrowViewport).matches,
        isCompactViewport: window.matchMedia(QUERIES.compactViewport).matches,
    };
}

let cachedSnapshot: ViewportSnapshot = computeSnapshot();

function snapshotsEqual(a: ViewportSnapshot, b: ViewportSnapshot): boolean {
    return (
        a.isNarrowViewport === b.isNarrowViewport &&
        a.isCompactViewport === b.isCompactViewport
    );
}

function getSnapshot(): ViewportSnapshot {
    return cachedSnapshot;
}

function getServerSnapshot(): ViewportSnapshot {
    return SERVER_SNAPSHOT;
}

function subscribe(onStoreChange: () => void): () => void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return () => undefined;
    }
    const mqls = Object.values(QUERIES).map((q) => window.matchMedia(q));
    const handleChange = () => {
        const next = computeSnapshot();
        if (!snapshotsEqual(cachedSnapshot, next)) {
            cachedSnapshot = next;
            onStoreChange();
        }
    };
    for (const mql of mqls) {
        mql.addEventListener('change', handleChange);
    }
    handleChange();
    return () => {
        for (const mql of mqls) {
            mql.removeEventListener('change', handleChange);
        }
    };
}

/**
 * Theo dõi nhóm màn hình hiện tại bằng matchMedia + useSyncExternalStore.
 * Chỉ re-render khi vượt ngưỡng breakpoint (không gây thrashing theo từng pixel resize).
 */
export function useViewportTier(): ViewportSnapshot {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
