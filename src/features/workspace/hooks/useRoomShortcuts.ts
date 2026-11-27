import { useEffect, useRef } from 'react';
import type { OpsParticipant } from '@contracts/cluster';

interface UseRoomShortcutsParams {
    isActive: boolean;
    isConnected: boolean;
    role: string;
    backendOnline: boolean;
    opsParticipants: readonly OpsParticipant[];
    onOpenInvite: () => void;
    onFocusParticipantsSearch: () => void;
    onReconnectDropped: (uuids: string[]) => void;
}

/** Phím tắt vận hành trong phòng đang active (Ctrl+I Mời, Ctrl+F Tìm điểm cầu, F5 Gọi lại). */
export function useRoomShortcuts({
    isActive,
    isConnected,
    role,
    backendOnline,
    opsParticipants,
    onOpenInvite,
    onFocusParticipantsSearch,
    onReconnectDropped,
}: UseRoomShortcutsParams): void {
    const opsParticipantsRef = useRef(opsParticipants);
    useEffect(() => {
        opsParticipantsRef.current = opsParticipants;
    }, [opsParticipants]);

    useEffect(() => {
        if (!isActive || !isConnected || role !== 'HOST') return;
        let focusTimer: number | null = null;
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement | null)?.tagName ?? '';
            const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                onOpenInvite();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
                e.preventDefault();
                onFocusParticipantsSearch();
                if (focusTimer !== null) window.clearTimeout(focusTimer);
                focusTimer = window.setTimeout(() => {
                    focusTimer = null;
                    window.dispatchEvent(new CustomEvent('ops:focus-participant-search'));
                }, 30);
                return;
            }
            if (!inInput && e.key === 'F5' && backendOnline) {
                const droppedIds = opsParticipantsRef.current
                    .filter((p) => p.state === 'disconnected' || p.state === 'failed')
                    .map((p) => p.id);
                if (droppedIds.length > 0) {
                    e.preventDefault();
                    onReconnectDropped(droppedIds);
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            if (focusTimer !== null) window.clearTimeout(focusTimer);
        };
    }, [
        backendOnline,
        isActive,
        isConnected,
        onFocusParticipantsSearch,
        onOpenInvite,
        onReconnectDropped,
        role,
    ]);
}
