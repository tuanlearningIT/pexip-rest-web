import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { getCurrentUiZoom, STAGE_RESIZE_BOUNDS } from '@/constants/layout';

export function useStageHeightResize() {
    const [stageHeight, setStageHeight] = useState<number | null>(null);
    const stageHeightRef = useRef<number | null>(null);
    const heroStageRef = useRef<HTMLElement | null>(null);
    const cleanupRef = useRef<(() => void) | null>(null);

    useEffect(
        () => () => {
            cleanupRef.current?.();
            cleanupRef.current = null;
        },
        []
    );

    const handleStartResizeStage = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        cleanupRef.current?.();
        const startY = e.clientY;
        const zoom = getCurrentUiZoom();
        const measuredH = heroStageRef.current
            ? Math.round(heroStageRef.current.getBoundingClientRect().height / zoom)
            : null;
        const startH =
            measuredH && measuredH > 0
                ? measuredH
                : (stageHeightRef.current ?? STAGE_RESIZE_BOUNDS.defaultHeight);
        stageHeightRef.current = startH;
        document.body.style.cursor = 'row-resize';
        document.body.style.userSelect = 'none';

        const onMove = (ev: PointerEvent) => {
            const deltaY = (ev.clientY - startY) / zoom;
            const nextH = Math.max(
                STAGE_RESIZE_BOUNDS.minHeight,
                Math.min(STAGE_RESIZE_BOUNDS.maxHeight, Math.round(startH + deltaY))
            );
            stageHeightRef.current = nextH;
            setStageHeight(nextH);
        };
        const finish = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', finish);
            window.removeEventListener('pointercancel', finish);
            window.removeEventListener('blur', finish);
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            cleanupRef.current = null;
        };
        cleanupRef.current = finish;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
        window.addEventListener('blur', finish);
    }, []);

    const resetStageHeight = useCallback(() => {
        stageHeightRef.current = null;
        setStageHeight(null);
    }, []);

    return {
        stageHeight,
        heroStageRef,
        handleStartResizeStage,
        resetStageHeight,
    };
}
