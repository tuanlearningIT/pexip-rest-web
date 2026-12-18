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

export function setEndpointDragBadge(dataTransfer: DataTransfer, title: string, subtitle?: string): void {
    if (typeof document === 'undefined' || typeof dataTransfer.setDragImage !== 'function') return;
    const badge = document.createElement('div');
    badge.style.position = 'fixed';
    badge.style.top = '-9999px';
    badge.style.left = '-9999px';
    badge.style.pointerEvents = 'none';
    badge.style.display = 'inline-flex';
    badge.style.alignItems = 'center';
    badge.style.gap = '6px';
    badge.style.maxWidth = '280px';
    badge.style.padding = '5px 12px';
    badge.style.borderRadius = '0px';
    badge.style.border = '1px solid var(--accent-primary-end)';
    badge.style.background = 'var(--accent-primary)';
    badge.style.color = '#ffffff';
    badge.style.fontFamily = 'var(--font-sans)';
    badge.style.fontSize = '12px';
    badge.style.fontWeight = '700';
    badge.style.lineHeight = '1.25';
    badge.style.whiteSpace = 'nowrap';
    badge.style.boxShadow = '0 4px 12px rgba(15, 23, 42, 0.22)';

    const titleEl = document.createElement('span');
    titleEl.textContent = title;
    titleEl.style.overflow = 'hidden';
    titleEl.style.textOverflow = 'ellipsis';
    badge.appendChild(titleEl);

    if (subtitle) {
        const subEl = document.createElement('span');
        subEl.textContent = subtitle;
        subEl.style.color = 'rgba(255, 255, 255, 0.84)';
        subEl.style.fontSize = '10.5px';
        subEl.style.fontWeight = '500';
        subEl.style.flexShrink = '0';
        badge.appendChild(subEl);
    }

    document.body.appendChild(badge);
    dataTransfer.setDragImage(badge, 14, 14);
    requestAnimationFrame(() => {
        badge.remove();
    });
}

