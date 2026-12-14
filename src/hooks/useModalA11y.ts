import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
    'a[href]',
    'area[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Chuẩn hóa A11y cho hộp thoại modal:
 * - Đóng bằng phím Escape
 * - Giữ focus trong dialog khi nhấn Tab / Shift+Tab (Focus Trap)
 * - Khôi phục focus về phần tử mở modal khi unmount
 */
export function useModalA11y(
    containerRef: RefObject<HTMLElement | null>,
    onClose: () => void,
    active = true
): void {
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!active) return;
        const previousFocus =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;

        const container = containerRef.current;
        if (container && !container.contains(document.activeElement)) {
            const first = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
            if (first) {
                first.focus();
            } else {
                container.focus();
            }
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (e.key !== 'Tab') return;
            const root = containerRef.current;
            if (!root) return;
            const focusables = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
                (el) => el.offsetParent !== null || el === document.activeElement
            );
            if (focusables.length === 0) {
                e.preventDefault();
                return;
            }
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const current = document.activeElement;
            if (e.shiftKey) {
                if (current === first || !root.contains(current)) {
                    e.preventDefault();
                    last.focus();
                }
            } else if (current === last || !root.contains(current)) {
                e.preventDefault();
                first.focus();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            if (previousFocus && previousFocus.isConnected) {
                previousFocus.focus();
            }
        };
    }, [active, containerRef]);
}
