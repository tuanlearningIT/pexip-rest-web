import { useEffect, useRef } from 'react';
import type { CalendarViewMode } from '@/types/pexipCalendar';

interface ShortcutHandlers {
    onCreate: () => void;
    onToday: () => void;
    onViewMode: (mode: CalendarViewMode) => void;
    onNext: () => void;
    onPrev: () => void;
    onFocusSearch: () => void;
    onEscape: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return target.isContentEditable;
}

export function useCalendarShortcuts(handlers: ShortcutHandlers) {
    const handlersRef = useRef(handlers);
    useEffect(() => {
        handlersRef.current = handlers;
    });

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const h = handlersRef.current;
            if (e.key === 'Escape') {
                h.onEscape();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (isEditableTarget(e.target)) return;

            const k = e.key.toLowerCase();
            if (k === '/') {
                e.preventDefault();
                h.onFocusSearch();
            } else if (k === 'c') {
                e.preventDefault();
                h.onCreate();
            } else if (k === 't') {
                e.preventDefault();
                h.onToday();
            } else if (k === 'd') {
                e.preventDefault();
                h.onViewMode('day');
            } else if (k === 'w') {
                e.preventDefault();
                h.onViewMode('week');
            } else if (k === 'm') {
                e.preventDefault();
                h.onViewMode('month');
            } else if (k === 'y') {
                e.preventDefault();
                h.onViewMode('year');
            } else if (k === 'a') {
                e.preventDefault();
                h.onViewMode('schedule');
            } else if (k === 'x') {
                e.preventDefault();
                h.onViewMode('fourDays');
            } else if (k === 'j' || k === 'n') {
                e.preventDefault();
                h.onNext();
            } else if (k === 'k' || k === 'p') {
                e.preventDefault();
                h.onPrev();
            }
        };

        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);
}
