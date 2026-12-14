import { useCallback, useEffect, useState, type DragEvent } from 'react';
import type { DialTarget } from '@contracts/cluster';
import { DIAL_DRAG_MIME } from '@contracts/constants';
import { getActiveDialDrag, hasActiveDialDrag, setActiveDialDrag } from '@/constants/dnd';
import { getErrorMessage } from '@/utils/formatters';
import { parseDialDropPayload } from './dialingHelpers';

interface UseCenterDialDropParams {
    canControlSlots: boolean;
    onInviteTargets: (targets: DialTarget[], saveToGuests: boolean) => Promise<void>;
    onDialSingle: (target: DialTarget) => void;
    onError: (message: string) => void;
}

export function useCenterDialDrop({
    canControlSlots,
    onInviteTargets,
    onDialSingle,
    onError,
}: UseCenterDialDropParams) {
    const [isDragDialOver, setIsDragDialOver] = useState(false);

    useEffect(() => {
        const clearDragState = () => setIsDragDialOver(false);
        window.addEventListener('dragend', clearDragState);
        return () => window.removeEventListener('dragend', clearDragState);
    }, []);

    const handleCenterDragEnter = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            const isDial =
                hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            setIsDragDialOver(true);
        },
        [canControlSlots]
    );

    const handleCenterDragOver = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            const isDial =
                hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            setIsDragDialOver((prev) => (prev ? prev : true));
        },
        [canControlSlots]
    );

    const handleCenterDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
        const isDial =
            hasActiveDialDrag() || Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
        if (!isDial) return;
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
            return;
        }
        setIsDragDialOver(false);
    }, []);

    const handleCenterDrop = useCallback(
        (e: DragEvent<HTMLDivElement>) => {
            setIsDragDialOver(false);
            const fallbackPayload = getActiveDialDrag();
            const isDial =
                Boolean(fallbackPayload) ||
                Array.from(e.dataTransfer.types).includes(DIAL_DRAG_MIME);
            setActiveDialDrag(null);
            if (!canControlSlots || !isDial) return;
            e.preventDefault();
            let parsed: unknown = fallbackPayload;
            const raw = e.dataTransfer.getData(DIAL_DRAG_MIME);
            if (raw) {
                try {
                    parsed = JSON.parse(raw);
                } catch {
                    // fallback to in-memory payload
                }
            }
            const dropped = parseDialDropPayload(parsed);
            if (!dropped) return;
            if (dropped.kind === 'group') {
                void onInviteTargets(dropped.targets, false).catch((err) => {
                    onError(`Lỗi gọi nhóm: ${getErrorMessage(err)}`);
                });
            } else {
                onDialSingle(dropped.target);
            }
        },
        [canControlSlots, onDialSingle, onError, onInviteTargets]
    );

    return {
        isDragDialOver,
        setIsDragDialOver,
        handleCenterDragEnter,
        handleCenterDragOver,
        handleCenterDragLeave,
        handleCenterDrop,
    };
}
