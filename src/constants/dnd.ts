import type { DialTarget } from '@contracts/cluster';

export const SLOT_DRAG_MIME = 'application/x-pexip-slot-uuid';

export type DialDragPayload =
    | DialTarget
    | { kind: 'group'; name: string; targets: DialTarget[] };

let activeDialDrag: DialDragPayload | null = null;
let activeSlotDragUuid: string | null = null;

function clearAllDrags(): void {
    activeDialDrag = null;
    activeSlotDragUuid = null;
}

if (typeof window !== 'undefined') {
    window.addEventListener('dragend', clearAllDrags);
    window.addEventListener('drop', () => {
        queueMicrotask(clearAllDrags);
    });
}

export function setActiveDialDrag(payload: DialDragPayload | null): void {
    activeDialDrag = payload;
    if (payload !== null) activeSlotDragUuid = null;
}

export function getActiveDialDrag(): DialDragPayload | null {
    return activeDialDrag;
}

export function hasActiveDialDrag(): boolean {
    return activeDialDrag !== null;
}

export function isGroupDialDrag(): boolean {
    return Boolean(
        activeDialDrag && 'kind' in activeDialDrag && activeDialDrag.kind === 'group'
    );
}

export function getSingleDialDrag(): DialTarget | null {
    if (!activeDialDrag || 'kind' in activeDialDrag) {
        return null;
    }
    return activeDialDrag;
}

export function setActiveSlotDrag(uuid: string | null): void {
    activeSlotDragUuid = uuid;
    if (uuid !== null) activeDialDrag = null;
}

export function getActiveSlotDrag(): string | null {
    return activeSlotDragUuid;
}

export function hasActiveSlotDrag(): boolean {
    return activeSlotDragUuid !== null;
}
