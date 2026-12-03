import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react';
import { refreshTokenApi, releaseTokenApi } from '../../services';

const MAX_REFRESH_CONSECUTIVE_FAILS = 2;
const OFFLINE_GRACE_MS = 8_000;

interface UsePexipTokenLifecycleParams {
    tokenRef: RefObject<string>;
    activeNodeRef: RefObject<string>;
    activeAliasRef: RefObject<string>;
    onTokenUpdated: (nextToken: string, expiresSec?: number) => void;
    onAutoDisconnect: (reason: string) => void;
    onNetworkOnline?: () => void;
    onUnloadCleanup: () => void;
}

export function usePexipTokenLifecycle({
    tokenRef,
    activeNodeRef,
    activeAliasRef,
    onTokenUpdated,
    onAutoDisconnect,
    onNetworkOnline,
    onUnloadCleanup,
}: UsePexipTokenLifecycleParams) {
    const refreshTimerRef = useRef<number | null>(null);
    const offlineTimerRef = useRef<number | null>(null);
    const refreshFailCountRef = useRef(0);
    const unloadedRef = useRef(false);

    const onTokenUpdatedRef = useRef(onTokenUpdated);
    const onAutoDisconnectRef = useRef(onAutoDisconnect);
    const onNetworkOnlineRef = useRef(onNetworkOnline);
    const onUnloadCleanupRef = useRef(onUnloadCleanup);

    useEffect(() => {
        onTokenUpdatedRef.current = onTokenUpdated;
    }, [onTokenUpdated]);

    useEffect(() => {
        onAutoDisconnectRef.current = onAutoDisconnect;
    }, [onAutoDisconnect]);

    useEffect(() => {
        onNetworkOnlineRef.current = onNetworkOnline;
    }, [onNetworkOnline]);

    useEffect(() => {
        onUnloadCleanupRef.current = onUnloadCleanup;
    }, [onUnloadCleanup]);

    const stopRefreshTimer = useCallback(() => {
        if (refreshTimerRef.current) {
            window.clearInterval(refreshTimerRef.current);
            refreshTimerRef.current = null;
        }
    }, []);

    const clearOfflineTimer = useCallback(() => {
        if (offlineTimerRef.current) {
            window.clearTimeout(offlineTimerRef.current);
            offlineTimerRef.current = null;
        }
    }, []);

    const refreshInFlightRef = useRef(false);

    const startRefreshLoop = useCallback(
        (expiresSec: number) => {
            unloadedRef.current = false;
            refreshFailCountRef.current = 0;
            refreshInFlightRef.current = false;
            stopRefreshTimer();

            const intervalMs = Math.max(15_000, Math.floor((expiresSec * 1000) / 2));
            refreshTimerRef.current = window.setInterval(async () => {
                const currentToken = tokenRef.current;
                if (!currentToken || refreshInFlightRef.current) return;
                refreshInFlightRef.current = true;
                try {
                    const refRes = await refreshTokenApi(
                        activeNodeRef.current,
                        activeAliasRef.current,
                        currentToken
                    );
                    if (tokenRef.current !== currentToken) return;
                    if (refRes.ok && refRes.token) {
                        refreshFailCountRef.current = 0;
                        const nextExpires = refRes.expires ? parseInt(refRes.expires, 10) : undefined;
                        onTokenUpdatedRef.current(
                            refRes.token,
                            nextExpires && Number.isFinite(nextExpires) ? nextExpires : undefined
                        );
                        return;
                    }
                    if (refRes.status === 401 || refRes.status === 403 || refRes.status === 404) {
                        onAutoDisconnectRef.current(
                            `Phiên đã hết hạn hoặc bị ngắt trên Pexip (${refRes.reason || `HTTP ${refRes.status}`}).`
                        );
                        return;
                    }
                    refreshFailCountRef.current += 1;
                    if (refreshFailCountRef.current >= MAX_REFRESH_CONSECUTIVE_FAILS) {
                        onAutoDisconnectRef.current(
                            `Không thể gia hạn phiên (refresh_token lỗi ${refreshFailCountRef.current} lần liên tiếp: ${refRes.reason || `HTTP ${refRes.status}`}).`
                        );
                    }
                } catch {
                    if (tokenRef.current !== currentToken) return;
                    refreshFailCountRef.current += 1;
                    if (refreshFailCountRef.current >= MAX_REFRESH_CONSECUTIVE_FAILS) {
                        onAutoDisconnectRef.current(
                            'Mất kết nối mạng tới Conferencing Node khi gia hạn phiên (refresh_token).'
                        );
                    }
                } finally {
                    refreshInFlightRef.current = false;
                }
            }, intervalMs);
        },
        [activeAliasRef, activeNodeRef, stopRefreshTimer, tokenRef]
    );

    const resetLifecycle = useCallback(() => {
        stopRefreshTimer();
        clearOfflineTimer();
        refreshFailCountRef.current = 0;
    }, [clearOfflineTimer, stopRefreshTimer]);

    useEffect(() => {
        const handleUnload = () => {
            if (unloadedRef.current) return;
            const activeToken = tokenRef.current;
            if (!activeToken) return;
            unloadedRef.current = true;
            onUnloadCleanupRef.current();
            void releaseTokenApi(activeNodeRef.current, activeAliasRef.current, activeToken, true);
        };

        const handleOffline = () => {
            if (!tokenRef.current || offlineTimerRef.current) return;
            offlineTimerRef.current = window.setTimeout(() => {
                offlineTimerRef.current = null;
                if (!navigator.onLine && tokenRef.current) {
                    onAutoDisconnectRef.current(
                        'Mất kết nối mạng (Trình duyệt Offline) — đã tự động thoát phiên.'
                    );
                }
            }, OFFLINE_GRACE_MS);
        };

        const handleOnline = () => {
            clearOfflineTimer();
            onNetworkOnlineRef.current?.();
        };

        window.addEventListener('pagehide', handleUnload);
        window.addEventListener('beforeunload', handleUnload);
        window.addEventListener('offline', handleOffline);
        window.addEventListener('online', handleOnline);

        return () => {
            window.removeEventListener('pagehide', handleUnload);
            window.removeEventListener('beforeunload', handleUnload);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('online', handleOnline);
            handleUnload();
            clearOfflineTimer();
            stopRefreshTimer();
        };
    }, [activeAliasRef, activeNodeRef, clearOfflineTimer, stopRefreshTimer, tokenRef]);

    return useMemo(
        () => ({ startRefreshLoop, stopRefreshTimer, clearOfflineTimer, resetLifecycle }),
        [clearOfflineTimer, resetLifecycle, startRefreshLoop, stopRefreshTimer]
    );
}
