import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type MouseEvent as ReactMouseEvent,
} from 'react';
import type { ContextMenuState } from './contextMenuTypes';

export function useContextMenu<T>() {
    const [menu, setMenu] = useState<ContextMenuState<T> | null>(null);
    const menuDomRef = useRef<HTMLDivElement | null>(null);

    const openMenu = useCallback((e: ReactMouseEvent, target: T) => {
        e.preventDefault();
        e.stopPropagation();
        setMenu({ x: e.clientX, y: e.clientY, target });
    }, []);

    const closeMenu = useCallback(() => {
        setMenu(null);
    }, []);

    useEffect(() => {
        if (!menu) return;

        const onMouseDown = (e: MouseEvent) => {
            if (
                menuDomRef.current &&
                e.target instanceof Node &&
                menuDomRef.current.contains(e.target)
            ) {
                return;
            }
            setMenu(null);
        };

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setMenu(null);
            }
        };

        const onScroll = (e: Event) => {
            if (
                menuDomRef.current &&
                e.target instanceof Node &&
                menuDomRef.current.contains(e.target)
            ) {
                return;
            }
            setMenu(null);
        };

        const onResize = () => setMenu(null);

        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onResize);
        };
    }, [menu]);

    return {
        menu,
        menuDomRef,
        openMenu,
        closeMenu,
    };
}
