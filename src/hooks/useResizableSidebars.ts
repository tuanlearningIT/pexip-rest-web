import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const LEFT_WIDTH_KEY = 'pexip_ops_left_rail_w_v1';
const RIGHT_WIDTH_KEY = 'pexip_ops_right_rail_w_v1';

export const DEFAULT_LEFT_RAIL_W = 232;
export const DEFAULT_RIGHT_RAIL_W = 264;

const MIN_LEFT_W = 180;
const MAX_LEFT_W = 360;
const MIN_RIGHT_W = 220;
const MAX_RIGHT_W = 440;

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
        document.documentElement.style.setProperty('--left-rail-w', `${leftWidthRef.current}px`);
        document.documentElement.style.setProperty('--right-rail-w', `${rightWidthRef.current}px`);

        const onReset = () => {
            leftWidthRef.current = DEFAULT_LEFT_RAIL_W;
            rightWidthRef.current = DEFAULT_RIGHT_RAIL_W;
            document.documentElement.style.setProperty('--left-rail-w', `${DEFAULT_LEFT_RAIL_W}px`);
            document.documentElement.style.setProperty('--right-rail-w', `${DEFAULT_RIGHT_RAIL_W}px`);
            try {
                window.localStorage.removeItem(LEFT_WIDTH_KEY);
                window.localStorage.removeItem(RIGHT_WIDTH_KEY);
            } catch {
                // ignore
            }
        };

        window.addEventListener('ops:reset-display-defaults', onReset);
        return () => {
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
                latestW = clamp(startW + rawDelta / zoom, min, max);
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
        (e: ReactPointerEvent<HTMLDivElement>) => beginDrag(e, 'right', MIN_RIGHT_W, MAX_RIGHT_W),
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
