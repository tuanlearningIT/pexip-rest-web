import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const LEFT_WIDTH_KEY = 'pexip_ops_left_rail_w_v1';
const RIGHT_WIDTH_KEY = 'pexip_ops_right_rail_w_v1';

export const DEFAULT_LEFT_RAIL_W = 232;
export const DEFAULT_RIGHT_RAIL_W = 264;

const MIN_LEFT_W = 180;
const MAX_LEFT_W = 360;
const MIN_RIGHT_W = 220;
const MAX_RIGHT_W = 440;
const MAX_RIGHT_W_ULTRAWIDE = 520;
const MIN_CENTER_W = 520;
const RESIZERS_W = 12;

function getEffectiveViewportWidth(): number {
    if (typeof window === 'undefined') return 1440;
    const zoom = getCurrentUiZoom();
    return window.innerWidth / zoom;
}

function getDynamicRightMax(): number {
    return getEffectiveViewportWidth() >= 2048 ? MAX_RIGHT_W_ULTRAWIDE : MAX_RIGHT_W;
}

function clampPairToViewport(leftW: number, rightW: number): [number, number] {
    const vw = getEffectiveViewportWidth();
    if (vw <= 1024) return [leftW, rightW];
    const budget = Math.max(MIN_LEFT_W + MIN_RIGHT_W, vw - MIN_CENTER_W - RESIZERS_W);
    let l = clamp(leftW, MIN_LEFT_W, MAX_LEFT_W);
    let r = clamp(rightW, MIN_RIGHT_W, getDynamicRightMax());
    if (l + r > budget) {
        const overflow = l + r - budget;
        const reduceRight = Math.min(overflow, Math.max(0, r - MIN_RIGHT_W));
        r -= reduceRight;
        const remaining = overflow - reduceRight;
        if (remaining > 0) {
            l = Math.max(MIN_LEFT_W, l - remaining);
        }
    }
    return [Math.round(l), Math.round(r)];
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, Math.round(value)));
}

function loadSavedWidth(key: string, fallback: number, min: number, max: number): number {
    try {
        const raw = window.localStorage.getItem(key);
        if (raw) {
            const parsed = Number.parseInt(raw, 10);
            if (Number.isFinite(parsed)) return clamp(parsed, min, max);
        }
    } catch {
        // ignore storage errors
    }
    return fallback;
}

function getCurrentUiZoom(): number {
    const raw = document.documentElement.style.getPropertyValue('--ui-zoom');
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function useResizableSidebars() {
    const leftWidthRef = useRef<number>(
        loadSavedWidth(LEFT_WIDTH_KEY, DEFAULT_LEFT_RAIL_W, MIN_LEFT_W, MAX_LEFT_W)
    );
    const rightWidthRef = useRef<number>(
        loadSavedWidth(RIGHT_WIDTH_KEY, DEFAULT_RIGHT_RAIL_W, MIN_RIGHT_W, MAX_RIGHT_W)
    );
    const activeCleanupRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        const applyClamped = () => {
            const [l, r] = clampPairToViewport(leftWidthRef.current, rightWidthRef.current);
            document.documentElement.style.setProperty('--left-rail-w', `${l}px`);
            document.documentElement.style.setProperty('--right-rail-w', `${r}px`);
        };
        applyClamped();

        let rafId = 0;
        const onResize = () => {
            if (rafId) return;
            rafId = window.requestAnimationFrame(() => {
                rafId = 0;
                applyClamped();
            });
        };

        const onReset = () => {
            leftWidthRef.current = DEFAULT_LEFT_RAIL_W;
            rightWidthRef.current = DEFAULT_RIGHT_RAIL_W;
            applyClamped();
            try {
                window.localStorage.removeItem(LEFT_WIDTH_KEY);
                window.localStorage.removeItem(RIGHT_WIDTH_KEY);
            } catch {
                // ignore
            }
        };

        window.addEventListener('resize', onResize, { passive: true });
        window.addEventListener('ops:reset-display-defaults', onReset);
        return () => {
            if (rafId) window.cancelAnimationFrame(rafId);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('ops:reset-display-defaults', onReset);
            activeCleanupRef.current?.();
            activeCleanupRef.current = null;
        };
    }, []);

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

            const startX = e.clientX;
            const startW = side === 'left' ? leftWidthRef.current : rightWidthRef.current;
            const cssVar = side === 'left' ? '--left-rail-w' : '--right-rail-w';
            const storageKey = side === 'left' ? LEFT_WIDTH_KEY : RIGHT_WIDTH_KEY;
            const zoom = getCurrentUiZoom();
            let latestW = startW;

            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';

            const onMove = (ev: PointerEvent) => {
                const rawDelta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
                const vw = getEffectiveViewportWidth();
                const otherW = side === 'left' ? rightWidthRef.current : leftWidthRef.current;
                const dynamicMax = Math.min(max, Math.max(min, vw - MIN_CENTER_W - RESIZERS_W - otherW));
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

                if (side === 'left') leftWidthRef.current = latestW;
                else rightWidthRef.current = latestW;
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
        leftWidthRef.current = DEFAULT_LEFT_RAIL_W;
        document.documentElement.style.setProperty('--left-rail-w', `${DEFAULT_LEFT_RAIL_W}px`);
        try {
            window.localStorage.removeItem(LEFT_WIDTH_KEY);
        } catch {
            // ignore
        }
    }, []);

    const startResizeRight = useCallback(
        (e: ReactPointerEvent<HTMLDivElement>) => beginDrag(e, 'right', MIN_RIGHT_W, getDynamicRightMax()),
        [beginDrag]
    );

    const resetRightWidth = useCallback(() => {
        rightWidthRef.current = DEFAULT_RIGHT_RAIL_W;
        document.documentElement.style.setProperty('--right-rail-w', `${DEFAULT_RIGHT_RAIL_W}px`);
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
