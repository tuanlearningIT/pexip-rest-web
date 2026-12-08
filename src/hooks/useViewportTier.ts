import { useSyncExternalStore } from 'react';

export type ViewportTier = 'mobile' | 'tablet' | 'compact' | 'desktop' | 'ultrawide';

export interface ViewportSnapshot {
    tier: ViewportTier;
    /** < 640px */
    isMobile: boolean;
    /** <= 767px (Mobile & Portrait narrow: Right Studio Rail docks at bottom with tabs) */
    isNarrowViewport: boolean;
    /** <= 1024px (Mobile + Tablet: Left Sidebar becomes slide-over drawer) */
    isCompactViewport: boolean;
    /** >= 2048px (2K / 4K / Ultrawide) */
    isUltrawide: boolean;
    /** Touch primary pointer (pointer: coarse) */
    isTouch: boolean;
}

const QUERIES = {
    mobile: '(max-width: 639px)',
    narrowViewport: '(max-width: 767px)',
    compactViewport: '(max-width: 1024px)',
    compactLaptop: '(max-width: 1366px)',
    ultrawide: '(min-width: 2048px)',
    touch: '(pointer: coarse)',
} as const;

function computeSnapshot(): ViewportSnapshot {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return {
            tier: 'desktop',
            isMobile: false,
            isNarrowViewport: false,
            isCompactViewport: false,
            isUltrawide: false,
            isTouch: false,
        };
    }
    const isMobile = window.matchMedia(QUERIES.mobile).matches;
    const isNarrowViewport = window.matchMedia(QUERIES.narrowViewport).matches;
    const isCompactViewport = window.matchMedia(QUERIES.compactViewport).matches;
    const isCompactLaptop = window.matchMedia(QUERIES.compactLaptop).matches;
    const isUltrawide = window.matchMedia(QUERIES.ultrawide).matches;
    const isTouch = window.matchMedia(QUERIES.touch).matches;

    let tier: ViewportTier = 'desktop';
    if (isMobile) tier = 'mobile';
    else if (isCompactViewport) tier = 'tablet';
    else if (isCompactLaptop) tier = 'compact';
    else if (isUltrawide) tier = 'ultrawide';

    return { tier, isMobile, isNarrowViewport, isCompactViewport, isUltrawide, isTouch };
}

let cachedSnapshot: ViewportSnapshot = computeSnapshot();

function snapshotsEqual(a: ViewportSnapshot, b: ViewportSnapshot): boolean {
    return (
        a.tier === b.tier &&
        a.isMobile === b.isMobile &&
        a.isNarrowViewport === b.isNarrowViewport &&
        a.isCompactViewport === b.isCompactViewport &&
        a.isUltrawide === b.isUltrawide &&
        a.isTouch === b.isTouch
    );
}

function getSnapshot(): ViewportSnapshot {
    return cachedSnapshot;
}

const SERVER_SNAPSHOT: ViewportSnapshot = {
    tier: 'desktop',
    isMobile: false,
    isNarrowViewport: false,
    isCompactViewport: false,
    isUltrawide: false,
    isTouch: false,
};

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
