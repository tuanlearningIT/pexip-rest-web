import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { SSE_EVENT_NAMES } from '../../constants/endpoints';
import { buildConferenceBaseUrl } from '../../services';
import type { SseEventRecord } from '../../types/pexip';
import { formatTimeVi } from '../../utils/formatters';

const SSE_DIRECT_RETRIES_BEFORE_RECOVERY = 2;
const MAX_SSE_EVENTS = 80;
const SSE_LOG_BATCH_MS = 80;

interface UsePexipSseStreamParams {
    conferenceAlias: string;
    isActive?: boolean;
    activeAliasRef: RefObject<string>;
    tokenRef: RefObject<string>;
    activeNodeRef: RefObject<string>;
    onEvent: (eventName: string, parsed: unknown, lastEventId?: string) => void;
    onOpen?: () => void;
    onResumeFromBackground?: () => void;
    onSessionRecoveryNeeded: (reason: string) => void;
    onErrorCleanupSync: () => void;
}

export function usePexipSseStream({
    conferenceAlias,
    isActive = true,
    activeAliasRef,
    tokenRef,
    activeNodeRef,
    onEvent,
    onOpen,
    onResumeFromBackground,
    onSessionRecoveryNeeded,
    onErrorCleanupSync,
}: UsePexipSseStreamParams) {
    const [sseConnected, setSseConnected] = useState(false);
    const [sseRetryCount, setSseRetryCount] = useState(0);

    const esRef = useRef<EventSource | null>(null);
    const sseReconnectTimerRef = useRef<number | null>(null);
    const sseRetryCountRef = useRef(0);
    const manualCloseSseRef = useRef(false);
    const pausedForBackgroundRef = useRef(false);
    const isActiveRef = useRef(isActive);
    const openSSERef = useRef<(node: string, activeToken: string, aliasOverride?: string) => void>(
        () => undefined
    );

    // External ref-store cho log SSE (useSyncExternalStore ở DevStudioPanel) để luồng SSE dày đặc
    // KHÔNG kéo theo re-render cả usePexipRestSession + RoomWorkspace.
    const sseEventsRef = useRef<SseEventRecord[]>([]);
    const sseListenersRef = useRef<Set<() => void>>(new Set());
    const sseNotifyTimerRef = useRef<number | null>(null);
    const eventSeqRef = useRef(0);

    const onEventRef = useRef(onEvent);
    const onOpenRef = useRef(onOpen);
    const onResumeRef = useRef(onResumeFromBackground);
    const onSessionRecoveryRef = useRef(onSessionRecoveryNeeded);
    const onErrorCleanupSyncRef = useRef(onErrorCleanupSync);

    useEffect(() => {
        isActiveRef.current = isActive;
    }, [isActive]);

    useEffect(() => {
        onEventRef.current = onEvent;
    }, [onEvent]);

    useEffect(() => {
        onOpenRef.current = onOpen;
    }, [onOpen]);

    useEffect(() => {
        onResumeRef.current = onResumeFromBackground;
    }, [onResumeFromBackground]);

    useEffect(() => {
        onSessionRecoveryRef.current = onSessionRecoveryNeeded;
    }, [onSessionRecoveryNeeded]);

    useEffect(() => {
        onErrorCleanupSyncRef.current = onErrorCleanupSync;
    }, [onErrorCleanupSync]);

    const notifySseListenersNow = useCallback(() => {
        if (sseNotifyTimerRef.current !== null) {
            window.clearTimeout(sseNotifyTimerRef.current);
            sseNotifyTimerRef.current = null;
        }
        for (const listener of sseListenersRef.current) {
            listener();
        }
    }, []);

    const pushSseEvent = useCallback(
        (event: string, data: unknown) => {
            const record: SseEventRecord = {
                id: `${Date.now()}-${++eventSeqRef.current}`,
                time: formatTimeVi(),
                event,
                data,
            };
            sseEventsRef.current = [record, ...sseEventsRef.current.slice(0, MAX_SSE_EVENTS - 1)];
            if (sseListenersRef.current.size === 0 || sseNotifyTimerRef.current !== null) return;
            sseNotifyTimerRef.current = window.setTimeout(() => {
                sseNotifyTimerRef.current = null;
                for (const listener of sseListenersRef.current) {
                    listener();
                }
            }, SSE_LOG_BATCH_MS);
        },
        []
    );

    const subscribeSseEvents = useCallback((listener: () => void) => {
        sseListenersRef.current.add(listener);
        return () => {
            sseListenersRef.current.delete(listener);
        };
    }, []);

    const getSseEventsSnapshot = useCallback(() => sseEventsRef.current, []);

    const closeSSE = useCallback(() => {
        if (sseReconnectTimerRef.current) {
            window.clearTimeout(sseReconnectTimerRef.current);
            sseReconnectTimerRef.current = null;
        }
        if (esRef.current) {
            esRef.current.close();
            esRef.current = null;
        }
        setSseConnected(false);
    }, []);

    const forceCloseForUnload = useCallback(() => {
        manualCloseSseRef.current = true;
        if (esRef.current) {
            esRef.current.close();
            esRef.current = null;
        }
    }, []);

    const openSSE = useCallback(
        (node: string, activeToken: string, aliasOverride?: string) => {
            closeSSE();
            pausedForBackgroundRef.current = false;
            manualCloseSseRef.current = false;
            const targetAlias = aliasOverride ?? (activeAliasRef.current || conferenceAlias);
            const baseUrl = buildConferenceBaseUrl(node, targetAlias);
            const es = new EventSource(`${baseUrl}/events?token=${encodeURIComponent(activeToken)}`);
            esRef.current = es;

            es.onopen = () => {
                if (esRef.current !== es) return;
                sseRetryCountRef.current = 0;
                setSseRetryCount(0);
                setSseConnected(true);
                onOpenRef.current?.();
            };

            es.onerror = () => {
                if (esRef.current !== es) {
                    es.close();
                    return;
                }
                setSseConnected(false);
                onErrorCleanupSyncRef.current();
                es.close();
                esRef.current = null;
                if (!manualCloseSseRef.current && tokenRef.current && !sseReconnectTimerRef.current) {
                    const nextAttempt = sseRetryCountRef.current + 1;
                    sseRetryCountRef.current = nextAttempt;
                    setSseRetryCount(nextAttempt);

                    if (nextAttempt > SSE_DIRECT_RETRIES_BEFORE_RECOVERY) {
                        // Sau 2 lần nối lại SSE nhanh vẫn lỗi (thường do token hết hạn / node restart),
                        // chuyển sang tự động refresh_token hoặc cấp lại request_token mới.
                        onSessionRecoveryRef.current(
                            `Mất luồng SSE (${nextAttempt} lần liên tiếp)`
                        );
                        return;
                    }

                    const delayMs = nextAttempt * 1000;
                    sseReconnectTimerRef.current = window.setTimeout(() => {
                        sseReconnectTimerRef.current = null;
                        if (!manualCloseSseRef.current && tokenRef.current) {
                            openSSERef.current(activeNodeRef.current, tokenRef.current, targetAlias);
                        }
                    }, delayMs);
                }
            };

            SSE_EVENT_NAMES.forEach((evtName) => {
                es.addEventListener(evtName, (e: MessageEvent<string>) => {
                    if (esRef.current !== es) return;
                    let parsed: unknown;
                    try {
                        parsed = e.data ? JSON.parse(e.data) : null;
                    } catch {
                        parsed = e.data;
                    }
                    onEventRef.current(evtName, parsed, e.lastEventId || undefined);
                    pushSseEvent(evtName, parsed);
                });
            });
        },
        [activeAliasRef, activeNodeRef, closeSSE, conferenceAlias, pushSseEvent, tokenRef]
    );

    useEffect(() => {
        openSSERef.current = openSSE;
    }, [openSSE]);

    const toggleSSE = useCallback(() => {
        pausedForBackgroundRef.current = false;
        if (sseConnected || esRef.current || sseReconnectTimerRef.current) {
            manualCloseSseRef.current = true;
            closeSSE();
            return;
        }
        const activeToken = tokenRef.current;
        if (!activeToken) return;
        openSSE(activeNodeRef.current, activeToken);
    }, [activeNodeRef, closeSSE, openSSE, sseConnected, tokenRef]);

    const resyncSSE = useCallback(() => {
        pausedForBackgroundRef.current = false;
        const activeToken = tokenRef.current;
        if (!activeToken) return;
        openSSE(activeNodeRef.current, activeToken);
    }, [activeNodeRef, openSSE, tokenRef]);

    const markPausedForBackground = useCallback(() => {
        pausedForBackgroundRef.current = true;
        manualCloseSseRef.current = true;
        closeSSE();
    }, [closeSSE]);

    const clearSseEvents = useCallback(() => {
        sseEventsRef.current = [];
        notifySseListenersNow();
    }, [notifySseListenersNow]);

    const resetSseState = useCallback(() => {
        pausedForBackgroundRef.current = false;
        manualCloseSseRef.current = true;
        sseRetryCountRef.current = 0;
        setSseRetryCount(0);
        closeSSE();
    }, [closeSSE]);

    useEffect(() => {
        if (!isActive) {
            if (tokenRef.current && (esRef.current || sseReconnectTimerRef.current)) {
                pausedForBackgroundRef.current = true;
                manualCloseSseRef.current = true;
                closeSSE();
            }
            return;
        }
        if (pausedForBackgroundRef.current && tokenRef.current) {
            pausedForBackgroundRef.current = false;
            sseRetryCountRef.current = 0;
            setSseRetryCount(0);
            openSSERef.current(activeNodeRef.current, tokenRef.current);
            onResumeRef.current?.();
        }
    }, [activeNodeRef, closeSSE, isActive, tokenRef]);

    useEffect(() => {
        const tryImmediateReconnect = () => {
            if (!isActiveRef.current || manualCloseSseRef.current || !tokenRef.current) return;
            if (
                esRef.current &&
                (esRef.current.readyState === EventSource.OPEN ||
                    esRef.current.readyState === EventSource.CONNECTING)
            ) {
                return;
            }
            if (document.visibilityState === 'hidden') return;
            if (sseReconnectTimerRef.current) {
                window.clearTimeout(sseReconnectTimerRef.current);
                sseReconnectTimerRef.current = null;
            }
            sseRetryCountRef.current = 0;
            setSseRetryCount(0);
            openSSERef.current(activeNodeRef.current, tokenRef.current);
        };

        window.addEventListener('online', tryImmediateReconnect);
        document.addEventListener('visibilitychange', tryImmediateReconnect);
        return () => {
            window.removeEventListener('online', tryImmediateReconnect);
            document.removeEventListener('visibilitychange', tryImmediateReconnect);
        };
    }, [activeNodeRef, tokenRef]);

    useEffect(
        () => () => {
            closeSSE();
            if (sseNotifyTimerRef.current !== null) {
                window.clearTimeout(sseNotifyTimerRef.current);
                sseNotifyTimerRef.current = null;
            }
        },
        [closeSSE]
    );

    return useMemo(
        () => ({
            sseConnected,
            sseRetryCount,
            subscribeSseEvents,
            getSseEventsSnapshot,
            openSSE,
            closeSSE,
            toggleSSE,
            resyncSSE,
            markPausedForBackground,
            clearSseEvents,
            resetSseState,
            forceCloseForUnload,
        }),
        [
            clearSseEvents,
            closeSSE,
            forceCloseForUnload,
            getSseEventsSnapshot,
            markPausedForBackground,
            openSSE,
            resetSseState,
            resyncSSE,
            sseConnected,
            sseRetryCount,
            subscribeSseEvents,
            toggleSSE,
        ]
    );
}
