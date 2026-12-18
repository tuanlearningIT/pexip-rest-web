import { getCurrentUiZoom } from '@/constants/layout';

const EDGE_THRESHOLD = 9;
const DRAG_START_PX = 3;
const MIN_MODAL_W = 300;
const MIN_MODAL_H = 160;
const MIN_VISIBLE_HEADER_X = 220;
const MIN_VISIBLE_HEADER_Y = 72;
const INTERACTIVE_HEADER_SELECTOR =
    'button, input, select, textarea, a, label, [role="tab"], [role="button"]';
const MODAL_OVERLAY_SELECTOR =
    '.ops-modal-overlay:not([data-no-window-drag="true"]), [role="dialog"][aria-modal="true"]:not([data-no-window-drag="true"])';

type ResizeDir = '' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const CURSOR_BY_DIR: Record<Exclude<ResizeDir, ''>, string> = {
    n: 'ns-resize',
    s: 'ns-resize',
    e: 'ew-resize',
    w: 'ew-resize',
    ne: 'nesw-resize',
    sw: 'nesw-resize',
    nw: 'nwse-resize',
    se: 'nwse-resize',
};

const MODAL_Z_BASE = 900;
const MODAL_Z_MAX = 999;

function bringToFront(overlay: HTMLElement) {
    const openOverlays = Array.from(document.querySelectorAll<HTMLElement>(MODAL_OVERLAY_SELECTOR));
    const ordered = openOverlays
        .filter((el) => el !== overlay)
        .sort((a, b) => (Number(a.style.zIndex) || MODAL_Z_BASE) - (Number(b.style.zIndex) || MODAL_Z_BASE));
    ordered.push(overlay);
    ordered.forEach((el, idx) => {
        el.style.zIndex = String(Math.min(MODAL_Z_BASE + idx, MODAL_Z_MAX));
    });
}

function setActivePane(pane: HTMLElement | null) {
    const current = document.querySelector<HTMLElement>('[data-rmx-pane][data-rmx-active="true"]');
    if (current === pane) return;
    current?.removeAttribute('data-rmx-active');
    pane?.setAttribute('data-rmx-active', 'true');
}

function getResizeDirection(el: HTMLElement, clientX: number, clientY: number): ResizeDir {
    const rect = el.getBoundingClientRect();
    const nearLeft = clientX >= rect.left && clientX <= rect.left + EDGE_THRESHOLD;
    const nearRight = clientX <= rect.right && clientX >= rect.right - EDGE_THRESHOLD;
    const nearTop = clientY >= rect.top && clientY <= rect.top + EDGE_THRESHOLD;
    const nearBottom = clientY <= rect.bottom && clientY >= rect.bottom - EDGE_THRESHOLD;

    if (nearTop && nearLeft) return 'nw';
    if (nearTop && nearRight) return 'ne';
    if (nearBottom && nearLeft) return 'sw';
    if (nearBottom && nearRight) return 'se';
    if (nearTop) return 'n';
    if (nearBottom) return 's';
    if (nearLeft) return 'w';
    if (nearRight) return 'e';
    return '';
}

function resetModalWindowGeometry(win: HTMLElement) {
    win.style.position = '';
    win.style.left = '';
    win.style.top = '';
    win.style.width = '';
    win.style.height = '';
    win.style.maxWidth = '';
    win.style.maxHeight = '';
    win.style.margin = '';
    win.removeAttribute('data-rmx-floating');
}

function enhanceModalWindow(overlay: HTMLElement, win: HTMLElement, autoFocus: boolean) {
    if (
        overlay.hasAttribute('data-no-window-drag') ||
        win.hasAttribute('data-no-window-drag') ||
        win.closest('[data-no-window-drag="true"]')
    ) {
        return;
    }

    if (!overlay.hasAttribute('data-blocking-modal')) {
        overlay.setAttribute('data-rmx-modeless', 'true');
    }

    const alreadyEnhanced = win.getAttribute('data-rmx-modal-window') === 'true';
    if (!alreadyEnhanced) {
        win.setAttribute('data-rmx-modal-window', 'true');
        win.setAttribute('data-rmx-pane', 'modal');
        const header =
            win.querySelector<HTMLElement>(':scope > .rmx-pane-header') ??
            win.querySelector<HTMLElement>(':scope > [data-modal-drag-handle="true"]') ??
            win.querySelector<HTMLElement>(':scope > div:first-child');
        if (header) {
            header.setAttribute('data-rmx-modal-header', 'true');
            if (!header.title) {
                header.title = 'Kéo để di chuyển · Nháy đúp để khôi phục vị trí & kích thước ban đầu';
            }
        }
        if (!win.querySelector(':scope > [data-rmx-resize-se="true"]')) {
            const grip = document.createElement('div');
            grip.setAttribute('data-rmx-resize-se', 'true');
            grip.title = 'Kéo để thay đổi kích thước cửa sổ';
            win.appendChild(grip);
        }
    }
    if (autoFocus) {
        bringToFront(overlay);
        setActivePane(win);
    }
}

function scanModalWindows(root: ParentNode, autoFocusNew: boolean) {
    const overlays = root.querySelectorAll<HTMLElement>(MODAL_OVERLAY_SELECTOR);
    overlays.forEach((overlay) => {
        const win =
            overlay.querySelector<HTMLElement>(':scope > .ops-panel') ??
            overlay.querySelector<HTMLElement>(':scope > form, :scope > div');
        if (win) enhanceModalWindow(overlay, win, autoFocusNew);
    });
}

function pinWindowToViewport(win: HTMLElement, zoom: number) {
    const rect = win.getBoundingClientRect();
    const left = rect.left / zoom;
    const top = rect.top / zoom;
    const width = win.offsetWidth || rect.width / zoom;
    const height = win.offsetHeight || rect.height / zoom;

    win.style.position = 'fixed';
    win.style.left = `${Math.round(left)}px`;
    win.style.top = `${Math.round(top)}px`;
    win.style.width = `${Math.round(width)}px`;
    win.style.height = `${Math.round(height)}px`;
    win.style.maxWidth = 'none';
    win.style.maxHeight = 'none';
    win.style.margin = '0';
    win.style.display = 'flex';
    win.style.flexDirection = 'column';
    win.setAttribute('data-rmx-floating', 'true');

    return { left, top, width, height };
}

/**
 * Cài đặt quản lý focus vùng làm việc & cửa sổ modal nổi chuẩn RMX Manager:
 * - Click vùng/pane hoặc modal nào thì thanh tiêu đề sáng theo màu thương hiệu, vùng khác xám lại.
 * - Mọi modal nổi (trừ ConfirmDialog & QuickSchedulePopover) cho phép kéo di chuyển, kéo đổi kích thước,
 *   nháy đúp thanh tiêu đề để khôi phục kích thước & vị trí ban đầu, và vẫn thao tác được vùng nền bên dưới.
 */
export function installRmxWindowManager(): () => void {
    let activeOp:
        | {
              kind: 'drag';
              win: HTMLElement;
              zoom: number;
              startX: number;
              startY: number;
              started: boolean;
              initLeft: number;
              initTop: number;
              width: number;
              height: number;
          }
        | {
              kind: 'resize';
              win: HTMLElement;
              dir: Exclude<ResizeDir, ''>;
              zoom: number;
              startX: number;
              startY: number;
              initLeft: number;
              initTop: number;
              initW: number;
              initH: number;
          }
        | null = null;

    let hoveredModal: HTMLElement | null = null;

    scanModalWindows(document, false);

    const observer = new MutationObserver((mutations) => {
        for (const m of mutations) {
            for (const node of m.addedNodes) {
                if (!(node instanceof HTMLElement)) continue;
                if (node.matches(MODAL_OVERLAY_SELECTOR)) {
                    const win =
                        node.querySelector<HTMLElement>(':scope > .ops-panel') ??
                        node.querySelector<HTMLElement>(':scope > form, :scope > div');
                    if (win) enhanceModalWindow(node, win, true);
                } else {
                    scanModalWindows(node, true);
                }
            }
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onPointerMove = (e: PointerEvent) => {
        if (activeOp) {
            const rawDx = e.clientX - activeOp.startX;
            const rawDy = e.clientY - activeOp.startY;
            const dx = rawDx / activeOp.zoom;
            const dy = rawDy / activeOp.zoom;
            const vw = window.innerWidth / activeOp.zoom;
            const vh = window.innerHeight / activeOp.zoom;

            if (activeOp.kind === 'drag') {
                if (!activeOp.started) {
                    if (Math.hypot(rawDx, rawDy) < DRAG_START_PX) return;
                    const box = pinWindowToViewport(activeOp.win, activeOp.zoom);
                    activeOp.initLeft = box.left;
                    activeOp.initTop = box.top;
                    activeOp.width = box.width;
                    activeOp.height = box.height;
                    activeOp.started = true;
                    activeOp.win.setAttribute('data-rmx-dragging', 'true');
                    document.body.style.userSelect = 'none';
                }
                const minLeft = -(activeOp.width - Math.min(MIN_VISIBLE_HEADER_X, activeOp.width));
                const maxLeft = vw - Math.min(MIN_VISIBLE_HEADER_X, activeOp.width);
                const maxTop = Math.max(4, vh - MIN_VISIBLE_HEADER_Y);
                const nextLeft = Math.min(Math.max(activeOp.initLeft + dx, minLeft), maxLeft);
                const nextTop = Math.min(Math.max(activeOp.initTop + dy, 4), maxTop);
                activeOp.win.style.left = `${Math.round(nextLeft)}px`;
                activeOp.win.style.top = `${Math.round(nextTop)}px`;
                return;
            }

            const { dir, initLeft, initTop, initW, initH } = activeOp;
            const maxW = Math.max(MIN_MODAL_W, vw - 8);
            const maxH = Math.max(MIN_MODAL_H, vh - 8);
            const rightEdge = initLeft + initW;
            const bottomEdge = initTop + initH;
            const maxVisibleTop = Math.max(4, vh - MIN_VISIBLE_HEADER_Y);
            let nextLeft = initLeft;
            let nextTop = initTop;
            let nextW = initW;
            let nextH = initH;

            if (dir.includes('e')) {
                const minEastW = Math.max(MIN_MODAL_W, MIN_VISIBLE_HEADER_X - initLeft);
                const maxEastW = Math.max(minEastW, Math.min(maxW, Math.max(initW, vw - initLeft - 4)));
                nextW = Math.min(maxEastW, Math.max(minEastW, initW + dx));
            }
            if (dir.includes('s')) {
                const maxSouthH = Math.max(MIN_MODAL_H, Math.min(maxH, Math.max(initH, vh - initTop - 4)));
                nextH = Math.min(maxSouthH, Math.max(MIN_MODAL_H, initH + dy));
            }
            if (dir.includes('w')) {
                const minWestW = Math.max(MIN_MODAL_W, rightEdge - (vw - MIN_VISIBLE_HEADER_X));
                const maxWestW = Math.max(minWestW, Math.min(maxW, rightEdge - Math.min(4, initLeft)));
                const clampedW = Math.min(maxWestW, Math.max(minWestW, initW - dx));
                nextLeft = rightEdge - clampedW;
                nextW = clampedW;
            }
            if (dir.includes('n')) {
                const minNorthH = Math.max(MIN_MODAL_H, bottomEdge - maxVisibleTop);
                const maxNorthH = Math.max(minNorthH, Math.min(maxH, bottomEdge - 4));
                const clampedH = Math.min(maxNorthH, Math.max(minNorthH, initH - dy));
                nextTop = bottomEdge - clampedH;
                nextH = clampedH;
            }

            activeOp.win.style.left = `${Math.round(nextLeft)}px`;
            activeOp.win.style.top = `${Math.round(nextTop)}px`;
            activeOp.win.style.width = `${Math.round(nextW)}px`;
            activeOp.win.style.height = `${Math.round(nextH)}px`;
            return;
        }

        const target = e.target instanceof Element ? e.target : null;
        const win = target?.closest<HTMLElement>('[data-rmx-modal-window="true"]') ?? null;
        if (hoveredModal && hoveredModal !== win) {
            hoveredModal.style.cursor = '';
            hoveredModal = null;
        }
        if (win) {
            const dir = getResizeDirection(win, e.clientX, e.clientY);
            win.style.cursor = dir ? CURSOR_BY_DIR[dir] : '';
            hoveredModal = win;
        }
    };

    const stopActiveOp = () => {
        if (!activeOp) return;
        activeOp.win.removeAttribute('data-rmx-dragging');
        document.body.style.userSelect = '';
        activeOp = null;
    };

    const onPointerDown = (e: PointerEvent) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;

        const pane = target.closest<HTMLElement>('[data-rmx-pane]');
        if (pane) {
            setActivePane(pane);
        }

        if (e.button !== 0) return;

        const win = target.closest<HTMLElement>('[data-rmx-modal-window="true"]');
        if (!win) return;

        const overlay = win.closest<HTMLElement>(MODAL_OVERLAY_SELECTOR);
        if (overlay) bringToFront(overlay);

        const zoom = getCurrentUiZoom();
        const isSeGrip = Boolean(target.closest('[data-rmx-resize-se="true"]'));
        const dir: ResizeDir = isSeGrip ? 'se' : getResizeDirection(win, e.clientX, e.clientY);
        if (dir) {
            e.preventDefault();
            const box = pinWindowToViewport(win, zoom);
            document.body.style.userSelect = 'none';
            activeOp = {
                kind: 'resize',
                win,
                dir,
                zoom,
                startX: e.clientX,
                startY: e.clientY,
                initLeft: box.left,
                initTop: box.top,
                initW: box.width,
                initH: box.height,
            };
            return;
        }

        const header = target.closest<HTMLElement>('[data-rmx-modal-header="true"]');
        if (header && win.contains(header) && !target.closest(INTERACTIVE_HEADER_SELECTOR)) {
            activeOp = {
                kind: 'drag',
                win,
                zoom,
                startX: e.clientX,
                startY: e.clientY,
                started: false,
                initLeft: 0,
                initTop: 0,
                width: 0,
                height: 0,
            };
        }
    };

    const onDoubleClick = (e: MouseEvent) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target || target.closest(INTERACTIVE_HEADER_SELECTOR)) return;
        const header = target.closest<HTMLElement>('[data-rmx-modal-header="true"]');
        if (!header) return;
        const win = header.closest<HTMLElement>('[data-rmx-modal-window="true"]');
        if (win) {
            resetModalWindowGeometry(win);
            setActivePane(win);
        }
    };

    const onFocusIn = (e: FocusEvent) => {
        const target = e.target instanceof Element ? e.target : null;
        const pane = target?.closest<HTMLElement>('[data-rmx-pane]');
        if (pane) setActivePane(pane);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('dblclick', onDoubleClick, true);
    document.addEventListener('focusin', onFocusIn, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopActiveOp);
    window.addEventListener('pointercancel', stopActiveOp);

    return () => {
        observer.disconnect();
        stopActiveOp();
        if (hoveredModal) hoveredModal.style.cursor = '';
        document.removeEventListener('pointerdown', onPointerDown, true);
        document.removeEventListener('dblclick', onDoubleClick, true);
        document.removeEventListener('focusin', onFocusIn, true);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', stopActiveOp);
        window.removeEventListener('pointercancel', stopActiveOp);
    };
}
