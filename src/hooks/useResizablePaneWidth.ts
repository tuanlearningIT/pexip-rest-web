import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { getCurrentUiZoom, HIERARCHY_RESIZE_BOUNDS } from '@/constants/layout';

interface ResizablePaneWidthOptions {
    storageKey: string;
    defaultWidth?: number;
    minWidth?: number;
    maxWidth?: number;
    siblingReserve?: number;
}

interface ResizablePaneWidth<T extends HTMLElement> {
    paneRef: RefObject<T | null>;
    width: number;
    startResize: (e: ReactPointerEvent<HTMLElement>) => void;
    resetWidth: () => void;
}

function clampWidth(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, Math.round(value)));
}

function loadSavedWidth(key: string, fallback: number, min: number, max: number): number {
    try {
        const parsed = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
        if (Number.isFinite(parsed)) return clampWidth(parsed, min, max);
    } catch {
        // ignore storage errors
    }
    return fallback;
}

/** Drag-to-resize width for a column pane inside a horizontal split. */
export function useResizablePaneWidth<T extends HTMLElement>({
    storageKey,
    defaultWidth = HIERARCHY_RESIZE_BOUNDS.defaultWidth,
    minWidth = HIERARCHY_RESIZE_BOUNDS.minWidth,
    maxWidth = HIERARCHY_RESIZE_BOUNDS.maxWidth,
    siblingReserve = HIERARCHY_RESIZE_BOUNDS.siblingReserve,
}: ResizablePaneWidthOptions): ResizablePaneWidth<T> {
    const paneRef = useRef<T | null>(null);
    const [width, setWidth] = useState<number>(() => loadSavedWidth(storageKey, defaultWidth, minWidth, maxWidth));

    const startResize = useCallback(
        (e: ReactPointerEvent<HTMLElement>) => {
            const pane = paneRef.current;
            if (!pane) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();

            const zoom = getCurrentUiZoom();
            const startX = e.clientX;
            const startW = pane.getBoundingClientRect().width / zoom;
            const parentW = pane.parentElement ? pane.parentElement.getBoundingClientRect().width / zoom : maxWidth + siblingReserve;
            const dynamicMax = Math.min(maxWidth, Math.max(minWidth, parentW - siblingReserve));
            let latest = startW;

            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';

            const onMove = (ev: PointerEvent) => {
                latest = clampWidth(startW + (ev.clientX - startX) / zoom, minWidth, dynamicMax);
                setWidth(latest);
            };

            const finish = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', finish);
                window.removeEventListener('pointercancel', finish);
                window.removeEventListener('blur', finish);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
                try {
                    window.localStorage.setItem(storageKey, String(latest));
                } catch {
                    // ignore storage errors
                }
            };

            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', finish);
            window.addEventListener('pointercancel', finish);
            window.addEventListener('blur', finish);
        },
        [maxWidth, minWidth, siblingReserve, storageKey]
    );

    const resetWidth = useCallback(() => {
        setWidth(defaultWidth);
        try {
            window.localStorage.removeItem(storageKey);
        } catch {
            // ignore storage errors
        }
    }, [defaultWidth, storageKey]);

    return { paneRef, width, startResize, resetWidth };
}
