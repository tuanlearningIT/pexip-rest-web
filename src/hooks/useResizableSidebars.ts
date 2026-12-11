import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { getCurrentUiZoom } from '@/constants/layout';

const LEFT_WIDTH_KEY = 'pexip_ops_left_rail_w_v1';
const RIGHT_WIDTH_KEY = 'pexip_ops_right_rail_w_v1';

export const DEFAULT_LEFT_RAIL_W = 204;
export const DEFAULT_RIGHT_RAIL_W = 228;

/** Left sidebar is hidden completely when collapsed */
const COLLAPSED_LEFT_W = 0;
const MIN_LEFT_W = 50;
const MAX_LEFT_W = 3200;
const MIN_RIGHT_W = 50;
const MAX_RIGHT_W = 3200;
const MIN_CENTER_W = 64;
const SINGLE_RESIZER_W = 6;

export interface ResizableSidebarsOptions {
    leftCollapsed?: boolean;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, Math.round(value)));
}

function getEffectiveViewportWidth(): number {
    if (typeof window === 'undefined') return 1440;
    return window.innerWidth / getCurrentUiZoom();
}

function isSidebarVisible(selector: string): boolean {
    if (typeof document === 'undefined') return false;
    const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
    for (const el of els) {
        if (el.getClientRects().length > 0) {
            return true;
        }
    }
    return false;
}

function getComputedCssPx(cssVar: string, fallback: number): number {
    if (typeof window === 'undefined') return fallback;
    const raw = window.getComputedStyle(document.documentElement).getPropertyValue(cssVar);
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function loadSavedWidth(key: string, min: number, max: number): number | null {
    try {
        const raw = window.localStorage.getItem(key);
        if (raw) {
            const parsed = Number.parseInt(raw, 10);
            if (Number.isFinite(parsed)) return clamp(parsed, min, max);
        }
    } catch {
        // ignore storage errors
    }
    return null;
}

export function useResizableSidebars(options: ResizableSidebarsOptions = {}) {
    const leftCustomRef = useRef<number | null>(loadSavedWidth(LEFT_WIDTH_KEY, MIN_LEFT_W, MAX_LEFT_W));
    const rightCustomRef = useRef<number | null>(loadSavedWidth(RIGHT_WIDTH_KEY, MIN_RIGHT_W, MAX_RIGHT_W));
    const optionsRef = useRef(options);
    const activeCleanupRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        optionsRef.current = options;
    }, [options]);

    const applyCustomWidths = useCallback(() => {
        const vw = getEffectiveViewportWidth();
        const rootStyle = document.documentElement.style;

        const customLeft = leftCustomRef.current;
        const customRight = rightCustomRef.current;

        if (customLeft === null && customRight === null) {
            // Preserve responsive @media rail widths from tokens.css when no custom drag exists
            rootStyle.removeProperty('--left-rail-w');
            rootStyle.removeProperty('--right-rail-w');
            return;
        }

        const leftVisible = !optionsRef.current.leftCollapsed;
        const rightVisible = isSidebarVisible('.cockpit-right');
        const resizersW = (leftVisible ? SINGLE_RESIZER_W : 0) + (rightVisible ? SINGLE_RESIZER_W : 0);

        const effectiveLeft = leftVisible
            ? (customLeft ?? getComputedCssPx('--left-rail-w', DEFAULT_LEFT_RAIL_W))
            : COLLAPSED_LEFT_W;
        const effectiveRight = rightVisible
            ? (customRight ?? getComputedCssPx('--right-rail-w', DEFAULT_RIGHT_RAIL_W))
            : 0;

        const budget = Math.max(
            (leftVisible ? MIN_LEFT_W : 0) + (rightVisible ? MIN_RIGHT_W : 0),
            vw - MIN_CENTER_W - resizersW
        );
        let l = customLeft !== null ? clamp(customLeft, MIN_LEFT_W, MAX_LEFT_W) : null;
        let r = customRight !== null ? clamp(customRight, MIN_RIGHT_W, MAX_RIGHT_W) : null;

        if (effectiveLeft + effectiveRight > budget) {
            const overflow = effectiveLeft + effectiveRight - budget;
            if (rightVisible && r !== null) {
                const reduceRight = Math.min(overflow, Math.max(0, r - MIN_RIGHT_W));
                r -= reduceRight;
                const remaining = overflow - reduceRight;
                if (remaining > 0 && leftVisible && l !== null) {
                    l = Math.max(MIN_LEFT_W, l - remaining);
                }
            } else if (leftVisible && l !== null) {
                l = Math.max(MIN_LEFT_W, l - overflow);
            }
        }

        if (l !== null) rootStyle.setProperty('--left-rail-w', `${Math.round(l)}px`);
        else rootStyle.removeProperty('--left-rail-w');

        if (r !== null) rootStyle.setProperty('--right-rail-w', `${Math.round(r)}px`);
        else rootStyle.removeProperty('--right-rail-w');
    }, []);

    useEffect(() => {
        applyCustomWidths();

        let rafId = 0;
        const scheduleApply = () => {
            if (rafId) return;
            rafId = window.requestAnimationFrame(() => {
                rafId = 0;
                applyCustomWidths();
            });
        };

        const onReset = () => {
            leftCustomRef.current = null;
            rightCustomRef.current = null;
            document.documentElement.style.removeProperty('--left-rail-w');
            document.documentElement.style.removeProperty('--right-rail-w');
            try {
                window.localStorage.removeItem(LEFT_WIDTH_KEY);
                window.localStorage.removeItem(RIGHT_WIDTH_KEY);
            } catch {
                // ignore
            }
        };

        window.addEventListener('resize', scheduleApply, { passive: true });
        window.addEventListener('ops:layout-rails-changed', scheduleApply);
        window.addEventListener('ops:reset-display-defaults', onReset);
        return () => {
            if (rafId) window.cancelAnimationFrame(rafId);
            window.removeEventListener('resize', scheduleApply);
            window.removeEventListener('ops:layout-rails-changed', scheduleApply);
            window.removeEventListener('ops:reset-display-defaults', onReset);
            activeCleanupRef.current?.();
            activeCleanupRef.current = null;
        };
    }, [applyCustomWidths]);

    useEffect(() => {
        const rafId = window.requestAnimationFrame(() => {
            applyCustomWidths();
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [options.leftCollapsed, applyCustomWidths]);

    const beginDrag = useCallback(
        (
            e: ReactPointerEvent<HTMLDivElement>,
            side: 'left' | 'right',
            min: number,
            max: number
        ) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            activeCleanupRef.current?.();

            const cssVar = side === 'left' ? '--left-rail-w' : '--right-rail-w';
            const fallbackW = side === 'left' ? DEFAULT_LEFT_RAIL_W : DEFAULT_RIGHT_RAIL_W;
            const startX = e.clientX;
            const startW =
                (side === 'left' ? leftCustomRef.current : rightCustomRef.current) ??
                getComputedCssPx(cssVar, fallbackW);
            const storageKey = side === 'left' ? LEFT_WIDTH_KEY : RIGHT_WIDTH_KEY;
            const zoom = getCurrentUiZoom();
            let latestW = startW;

            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';

            const onMove = (ev: PointerEvent) => {
                const rawDelta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
                const vw = getEffectiveViewportWidth();
                const leftVisible = !optionsRef.current.leftCollapsed;
                const rightVisible = isSidebarVisible('.cockpit-right');
                const resizersW =
                    (leftVisible ? SINGLE_RESIZER_W : 0) + (rightVisible ? SINGLE_RESIZER_W : 0);
                const otherW =
                    side === 'left'
                        ? (rightVisible
                            ? (rightCustomRef.current ?? getComputedCssPx('--right-rail-w', DEFAULT_RIGHT_RAIL_W))
                            : 0)
                        : (leftVisible
                            ? (leftCustomRef.current ?? getComputedCssPx('--left-rail-w', DEFAULT_LEFT_RAIL_W))
                            : COLLAPSED_LEFT_W);
                const dynamicMax = Math.min(max, Math.max(min, vw - MIN_CENTER_W - resizersW - otherW));
                latestW = clamp(startW + rawDelta / zoom, min, dynamicMax);
                document.documentElement.style.setProperty(cssVar, `${latestW}px`);
            };

            const finish = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', finish);
                window.removeEventListener('pointercancel', finish);
                window.removeEventListener('blur', finish);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                activeCleanupRef.current = null;

                if (side === 'left') leftCustomRef.current = latestW;
                else rightCustomRef.current = latestW;
                try {
                    window.localStorage.setItem(storageKey, String(latestW));
                } catch {
                    // ignore
                }
            };

            activeCleanupRef.current = finish;
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', finish);
            window.addEventListener('pointercancel', finish);
            window.addEventListener('blur', finish);
        },
        []
    );

    const startResizeLeft = useCallback(
        (e: ReactPointerEvent<HTMLDivElement>) => beginDrag(e, 'left', MIN_LEFT_W, MAX_LEFT_W),
        [beginDrag]
    );

    const resetLeftWidth = useCallback(() => {
        leftCustomRef.current = null;
        document.documentElement.style.removeProperty('--left-rail-w');
        try {
            window.localStorage.removeItem(LEFT_WIDTH_KEY);
        } catch {
            // ignore
        }
    }, []);

    const startResizeRight = useCallback(
        (e: ReactPointerEvent<HTMLDivElement>) => beginDrag(e, 'right', MIN_RIGHT_W, MAX_RIGHT_W),
        [beginDrag]
    );

    const resetRightWidth = useCallback(() => {
        rightCustomRef.current = null;
        document.documentElement.style.removeProperty('--right-rail-w');
        try {
            window.localStorage.removeItem(RIGHT_WIDTH_KEY);
        } catch {
            // ignore
        }
    }, []);

    return {
        startResizeLeft,
        resetLeftWidth,
        startResizeRight,
        resetRightWidth,
    };
}
