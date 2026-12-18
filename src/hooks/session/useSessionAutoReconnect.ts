import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { refreshTokenApi } from '@/services';
import type { SessionDisconnectNotice } from '@/types/pexip';
import { formatTimeVi } from '@/utils/formatters';

const MAX_AUTO_RECONNECT_ATTEMPTS = 5;

interface UseSessionAutoReconnectParams {
    mountedRef: MutableRefObject<boolean>;
    isActiveRef: MutableRefObject<boolean>;
    sessionGenRef: MutableRefObject<number>;
    manualDisconnectRef: MutableRefObject<boolean>;
    lastCredentialsRef: MutableRefObject<{ displayName: string; pin: string } | null>;
    tokenRef: MutableRefObject<string>;
    activeNodeRef: MutableRefObject<string>;
    activeAliasRef: MutableRefObject<string>;
    requestTokenRef: MutableRefObject<
        (
            displayName: string,
            pin: string,
            isAutoReconnect?: boolean,
            nodeAddressOverride?: string
        ) => Promise<Record<string, unknown>>
    >;
    resetSessionStateRef: MutableRefObject<(noticeReason?: string) => void>;
    recoverSessionRef: MutableRefObject<(reason: string, immediate?: boolean) => void>;
    setToken: (nextToken: string) => void;
    setDisconnectNotice: Dispatch<SetStateAction<SessionDisconnectNotice | null>>;
    openSSE: (node: string, token: string, alias: string) => void;
    markSsePausedForBackground: () => void;
    resetSseState: () => void;
    startRefreshLoop: (expiresSec: number) => void;
    resetLifecycle: () => void;
    clearSyncTimers: () => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
}

export function useSessionAutoReconnect({
    mountedRef,
    isActiveRef,
    sessionGenRef,
    manualDisconnectRef,
    lastCredentialsRef,
    tokenRef,
    activeNodeRef,
    activeAliasRef,
    requestTokenRef,
    resetSessionStateRef,
    recoverSessionRef,
    setToken,
    setDisconnectNotice,
    openSSE,
    markSsePausedForBackground,
    resetSseState,
    startRefreshLoop,
    resetLifecycle,
    clearSyncTimers,
    refreshParticipants,
}: UseSessionAutoReconnectParams) {
    const [reconnectingAttempt, setReconnectingAttempt] = useState(0);
    const autoReconnectTimerRef = useRef<number | null>(null);
    const autoReconnectAttemptRef = useRef(0);
    const isRecoveringRef = useRef(false);
    const scheduleFullReconnectRef = useRef<(reason: string, immediate?: boolean) => void>(
        () => undefined
    );

    const clearAutoReconnectTimer = useCallback(() => {
        if (autoReconnectTimerRef.current) {
            window.clearTimeout(autoReconnectTimerRef.current);
            autoReconnectTimerRef.current = null;
        }
        autoReconnectAttemptRef.current = 0;
        isRecoveringRef.current = false;
        setReconnectingAttempt(0);
    }, []);

    const scheduleFullReconnect = useCallback(
        (reason: string, immediate = false) => {
            if (!mountedRef.current || manualDisconnectRef.current) return;
            const creds = lastCredentialsRef.current;
            if (!creds) {
                resetSessionStateRef.current(reason);
                return;
            }
            if (autoReconnectTimerRef.current) {
                if (!immediate) return;
                window.clearTimeout(autoReconnectTimerRef.current);
                autoReconnectTimerRef.current = null;
            }

            const attempt = autoReconnectAttemptRef.current + 1;
            if (attempt > MAX_AUTO_RECONNECT_ATTEMPTS) {
                resetSessionStateRef.current(
                    `${reason} (đã thử kết nối lại ${MAX_AUTO_RECONNECT_ATTEMPTS} lần không thành công)`
                );
                return;
            }
            autoReconnectAttemptRef.current = attempt;
            setReconnectingAttempt(attempt);

            resetSseState();
            resetLifecycle();
            clearSyncTimers();
            setToken('');

            const delayMs = immediate
                ? 200
                : Math.min(15_000, 1500 * Math.pow(2, Math.min(attempt - 1, 3)));

            setDisconnectNotice({
                reason: `${reason} — Đang tự động kết nối lại phiên (lần #${attempt}, sau ${Math.round(
                    delayMs / 1000
                )}s)...`,
                at: formatTimeVi(),
            });

            autoReconnectTimerRef.current = window.setTimeout(async () => {
                autoReconnectTimerRef.current = null;
                if (!mountedRef.current || manualDisconnectRef.current) return;
                const reconnectGen = sessionGenRef.current;
                try {
                    const json = await requestTokenRef.current(creds.displayName, creds.pin, true);
                    if (!mountedRef.current || manualDisconnectRef.current) return;
                    if (json && (json.status === 'success' || json.status === 'cancelled')) return;
                    if (sessionGenRef.current !== reconnectGen + 1 && sessionGenRef.current !== reconnectGen) {
                        return;
                    }
                    const errHint =
                        typeof json?.result === 'string' ? json.result : 'Không thể lấy token mới';
                    scheduleFullReconnectRef.current(errHint);
                } catch {
                    if (!mountedRef.current || manualDisconnectRef.current) return;
                    if (sessionGenRef.current !== reconnectGen + 1 && sessionGenRef.current !== reconnectGen) {
                        return;
                    }
                    scheduleFullReconnectRef.current('Mất kết nối tới Conferencing Node');
                }
            }, delayMs);
        },
        [
            clearSyncTimers,
            lastCredentialsRef,
            manualDisconnectRef,
            mountedRef,
            requestTokenRef,
            resetLifecycle,
            resetSessionStateRef,
            resetSseState,
            sessionGenRef,
            setDisconnectNotice,
            setToken,
        ]
    );

    useEffect(() => {
        scheduleFullReconnectRef.current = scheduleFullReconnect;
    }, [scheduleFullReconnect]);

    const recoverSession = useCallback(
        async (reason: string, immediate = false) => {
            if (!mountedRef.current || manualDisconnectRef.current || isRecoveringRef.current) return;
            isRecoveringRef.current = true;
            const recoverGen = sessionGenRef.current;
            try {
                const currentToken = tokenRef.current;
                if (currentToken && !immediate) {
                    try {
                        const refRes = await refreshTokenApi(
                            activeNodeRef.current,
                            activeAliasRef.current,
                            currentToken
                        );
                        if (
                            !mountedRef.current ||
                            manualDisconnectRef.current ||
                            sessionGenRef.current !== recoverGen ||
                            tokenRef.current !== currentToken
                        ) {
                            return;
                        }
                        if (refRes.ok && refRes.token) {
                            setToken(refRes.token);
                            const nextExpires = refRes.expires ? parseInt(refRes.expires, 10) : 120;
                            startRefreshLoop(
                                Number.isFinite(nextExpires) && nextExpires > 0 ? nextExpires : 120
                            );
                            setReconnectingAttempt(0);
                            setDisconnectNotice(null);
                            if (isActiveRef.current) {
                                openSSE(activeNodeRef.current, refRes.token, activeAliasRef.current);
                                void refreshParticipants(true);
                            } else {
                                markSsePausedForBackground();
                            }
                            return;
                        }
                    } catch {
                        // Tiếp tục chuyển sang cấp lại token mới (full reconnect)
                    }
                }
                if (!mountedRef.current || manualDisconnectRef.current || sessionGenRef.current !== recoverGen) {
                    return;
                }
                scheduleFullReconnect(reason, immediate);
            } finally {
                isRecoveringRef.current = false;
            }
        },
        [
            activeAliasRef,
            activeNodeRef,
            isActiveRef,
            manualDisconnectRef,
            markSsePausedForBackground,
            mountedRef,
            openSSE,
            refreshParticipants,
            scheduleFullReconnect,
            sessionGenRef,
            setDisconnectNotice,
            setToken,
            startRefreshLoop,
            tokenRef,
        ]
    );

    useEffect(() => {
        recoverSessionRef.current = (reason: string, immediate?: boolean) => {
            void recoverSession(reason, immediate);
        };
    }, [recoverSession, recoverSessionRef]);

    const suppressAutoReconnect = useCallback(() => {
        manualDisconnectRef.current = true;
        clearAutoReconnectTimer();
    }, [clearAutoReconnectTimer, manualDisconnectRef]);

    return {
        reconnectingAttempt,
        clearAutoReconnectTimer,
        suppressAutoReconnect,
    };
}
