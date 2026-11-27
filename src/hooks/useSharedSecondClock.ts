import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let currentSec = Math.floor(Date.now() / 1000);
let intervalId: number | null = null;
let visibilityAttached = false;

function emitTick(): void {
    const nextSec = Math.floor(Date.now() / 1000);
    if (nextSec === currentSec) return;
    currentSec = nextSec;
    for (const listener of listeners) {
        listener();
    }
}

function stopInterval(): void {
    if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
    }
}

function startIntervalIfNeeded(): void {
    if (typeof window === 'undefined' || intervalId !== null || listeners.size === 0) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    intervalId = window.setInterval(emitTick, 1000);
}

function handleVisibilityChange(): void {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
        stopInterval();
    } else if (listeners.size > 0) {
        emitTick();
        startIntervalIfNeeded();
    }
}

function ensureVisibilityListener(): void {
    if (visibilityAttached || typeof document === 'undefined') return;
    visibilityAttached = true;
    document.addEventListener('visibilitychange', handleVisibilityChange);
}

function subscribeClock(listener: () => void): () => void {
    ensureVisibilityListener();
    listeners.add(listener);
    if (listeners.size === 1) {
        currentSec = Math.floor(Date.now() / 1000);
        startIntervalIfNeeded();
    }
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
            stopInterval();
        }
    };
}

const noopSubscribe = () => () => undefined;

function getClockSnapshot(): number {
    return currentSec;
}

/**
 * Dùng chung 1 bộ đếm giây duy nhất cho toàn bộ các thẻ `LiveDuration` thay vì tạo N `setInterval`.
 * Tự động dừng khi tab trình duyệt ẩn (`visibilityState === 'hidden'`).
 */
export function useSharedSecondClock(paused = false): number {
    return useSyncExternalStore(
        paused ? noopSubscribe : subscribeClock,
        getClockSnapshot,
        getClockSnapshot
    );
}
