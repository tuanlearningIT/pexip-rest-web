import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { getCurrentUiZoom, PANE_RESIZE_BOUNDS } from '@/constants/layout';

interface ResizablePaneHeightOptions {
    storageKey: string;
    minHeight?: number;
    maxHeight?: number;
}

interface ResizablePaneHeight<T extends HTMLElement> {
    paneRef: RefObject<T | null>;
    /** null = natural height (not customised by the user). */
    height: number | null;
    startResize: (e: ReactPointerEvent<HTMLElement>) => void;
    resetHeight: () => void;
}

function loadSavedHeight(key: string, min: number, max: number): number | null {
    try {
        const parsed = Number.parseInt(window.localStorage.getItem(key) ?? '', 10);
        if (Number.isFinite(parsed)) return Math.min(max, Math.max(min, parsed));
    } catch {
        // ignore storage errors
    }
    return null;
}

/** Drag-to-resize height for a pane inside a vertical sidebar stack. */
export function useResizablePaneHeight<T extends HTMLElement>({
    storageKey,
    minHeight = PANE_RESIZE_BOUNDS.minHeight,
    maxHeight = PANE_RESIZE_BOUNDS.maxHeight,
}: ResizablePaneHeightOptions): ResizablePaneHeight<T> {
    const paneRef = useRef<T | null>(null);
    const [height, setHeight] = useState<number | null>(() => loadSavedHeight(storageKey, minHeight, maxHeight));

    const startResize = useCallback(
        (e: ReactPointerEvent<HTMLElement>) => {
            const pane = paneRef.current;
            if (!pane) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();

            const zoom = getCurrentUiZoom();
            const startY = e.clientY;
            const startH = pane.getBoundingClientRect().height / zoom;
            const maxH = Math.min(
                maxHeight,
                Math.max(minHeight, window.innerHeight / zoom - PANE_RESIZE_BOUNDS.siblingReserve)
            );
            let latest = startH;

            document.body.style.cursor = 'row-resize';
            document.body.style.userSelect = 'none';

            const onMove = (ev: PointerEvent) => {
                latest = Math.min(maxH, Math.max(minHeight, Math.round(startH + (ev.clientY - startY) / zoom)));
                setHeight(latest);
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
        [maxHeight, minHeight, storageKey]
    );

    const resetHeight = useCallback(() => {
        setHeight(null);
        try {
            window.localStorage.removeItem(storageKey);
        } catch {
            // ignore storage errors
        }
    }, [storageKey]);

    return { paneRef, height, startResize, resetHeight };
}