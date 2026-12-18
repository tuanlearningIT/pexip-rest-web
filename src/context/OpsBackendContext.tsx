import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    type FC,
    type ReactNode,
} from 'react';
import type { BrandingConfig, OpsParticipant, ServerEvent } from '@contracts/cluster';
import { can, type Permission } from '@contracts/recording';
import { clearRoomTabsForScope } from '@/hooks/useRoomTabs';
import { queryClient } from '@/queries';
import { opsApi, OpsApiError, setUseBackendProxy } from '@/services';
import { dispatchServerEventToStores, useOpsStore } from '@/stores';
import { safeTrim } from '@/utils/formatters';
import {
    DEFAULT_BRANDING,
    OpsAuthActionsContext,
    type OpsAuthActionsValue,
} from './opsRoomSelectors';
import { createOpsWsConnection, type OpsWsConnection } from './opsWsClient';

/* eslint-disable react-refresh/only-export-components */
export {
    useConferenceByAlias,
    useNodeParticipantCounts,
    useOpsAlerts,
    useOpsAuth,
    useOpsDirectory,
    useOpsInfra,
    useOpsRoomStore,
    useParticipantsForConference,
    type NodeParticipantCounts,
    type OpsAlertsContextValue,
    type OpsAuthContextValue,
    type OpsBackendContextValue,
    type OpsDirectoryContextValue,
    type OpsInfraContextValue,
    type OpsRoomStore,
} from './opsRoomSelectors';
/* eslint-enable react-refresh/only-export-components */

export const OpsBackendProvider: FC<{ children: ReactNode }> = ({ children }) => {
    const backendOnline = useOpsStore((s) => s.backendOnline);
    const authDisabled = useOpsStore((s) => s.authDisabled);
    const user = useOpsStore((s) => s.user);
    const branding = useOpsStore((s) => s.branding);

    const wsConnRef = useRef<OpsWsConnection | null>(null);
    const beforeLogoutListenersRef = useRef<Set<() => Promise<void> | void>>(new Set());

    // Batch 60ms cho các gói tin participant_upsert / participant_remove tần suất cao từ WebSocket
    const pendingParticipantUpsertsRef = useRef<Map<string, OpsParticipant>>(new Map());
    const pendingParticipantRemovesRef = useRef<Set<string>>(new Set());
    const participantFlushTimerRef = useRef<number | null>(null);

    const flushPendingParticipants = useCallback(() => {
        if (participantFlushTimerRef.current !== null) {
            window.clearTimeout(participantFlushTimerRef.current);
            participantFlushTimerRef.current = null;
        }
        const upserts = Array.from(pendingParticipantUpsertsRef.current.values());
        const removes = Array.from(pendingParticipantRemovesRef.current.values());
        if (upserts.length === 0 && removes.length === 0) return;
        pendingParticipantUpsertsRef.current.clear();
        pendingParticipantRemovesRef.current.clear();
        useOpsStore.getState().applyClusterParticipantBatch(upserts, removes);
    }, []);

    const scheduleParticipantFlush = useCallback(() => {
        if (participantFlushTimerRef.current !== null) return;
        participantFlushTimerRef.current = window.setTimeout(() => {
            participantFlushTimerRef.current = null;
            flushPendingParticipants();
        }, 60);
    }, [flushPendingParticipants]);

    const clearPendingParticipants = useCallback(() => {
        if (participantFlushTimerRef.current !== null) {
            window.clearTimeout(participantFlushTimerRef.current);
            participantFlushTimerRef.current = null;
        }
        pendingParticipantUpsertsRef.current.clear();
        pendingParticipantRemovesRef.current.clear();
    }, []);

    useEffect(() => () => clearPendingParticipants(), [clearPendingParticipants]);

    // Áp dụng Branding lên tiêu đề, favicon & token --brand-accent
    useEffect(() => {
        if (branding.appName) document.title = branding.appName;

        const existingIcon = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
        const customLogo = safeTrim(branding.logoUrl);
        if (customLogo) {
            const iconLink = existingIcon ?? document.createElement('link');
            if (!existingIcon) {
                iconLink.rel = 'icon';
                document.head.appendChild(iconLink);
            }
            iconLink.href = customLogo;
            if (customLogo.includes('.svg') || customLogo.startsWith('data:image/svg+xml')) {
                iconLink.type = 'image/svg+xml';
            } else if (customLogo.includes('.png') || customLogo.startsWith('data:image/png')) {
                iconLink.type = 'image/png';
            } else if (customLogo.includes('.webp') || customLogo.startsWith('data:image/webp')) {
                iconLink.type = 'image/webp';
            } else {
                iconLink.removeAttribute('type');
            }
        } else if (existingIcon) {
            existingIcon.remove();
        }

        const raw = safeTrim(branding.accentColor);
        if (
            raw &&
            /^#[0-9a-fA-F]{6}$/.test(raw) &&
            raw.toUpperCase() !== DEFAULT_BRANDING.accentColor.toUpperCase()
        ) {
            document.documentElement.style.setProperty('--brand-accent', raw);
        } else {
            document.documentElement.style.removeProperty('--brand-accent');
        }
    }, [branding]);

    // Khởi động song song authConfig + authMe (loại bỏ waterfall 2 RTT nối tiếp)
    useEffect(() => {
        let cancelled = false;
        void (async () => {
            try {
                const [cfgRes, meRes] = await Promise.allSettled([
                    opsApi.authConfig(),
                    opsApi.authMe(),
                ]);
                if (cancelled) return;

                if (cfgRes.status === 'rejected') {
                    setUseBackendProxy(false);
                    useOpsStore.getState().setAuthBootResult({
                        backendOnline: false,
                        authDisabled: true,
                        recorderEnabled: false,
                        user: null,
                        permissions: [],
                    });
                    return;
                }

                const cfg = cfgRes.value;
                setUseBackendProxy(true);

                if (meRes.status === 'fulfilled') {
                    useOpsStore.getState().setAuthBootResult({
                        backendOnline: true,
                        authDisabled: cfg.authDisabled,
                        recorderEnabled: cfg.recorderEnabled,
                        user: meRes.value.user,
                        permissions: meRes.value.permissions,
                        branding: cfg.branding,
                    });
                } else if (meRes.reason instanceof OpsApiError && meRes.reason.status === 401) {
                    useOpsStore.getState().setAuthBootResult({
                        backendOnline: true,
                        authDisabled: cfg.authDisabled,
                        recorderEnabled: cfg.recorderEnabled,
                        user: null,
                        permissions: [],
                        branding: cfg.branding,
                    });
                } else {
                    useOpsStore.getState().setAuthBootResult({
                        backendOnline: true,
                        authDisabled: cfg.authDisabled,
                        recorderEnabled: cfg.recorderEnabled,
                        user: null,
                        permissions: [],
                        branding: cfg.branding,
                    });
                }
            } finally {
                if (!cancelled) useOpsStore.getState().setBooting(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleServerEvent = useCallback(
        (msg: ServerEvent) => {
            if (msg.type === 'snapshot') {
                clearPendingParticipants();
                dispatchServerEventToStores(msg);
                return;
            }
            if (msg.type === 'participant_upsert') {
                pendingParticipantRemovesRef.current.delete(msg.participant.id);
                pendingParticipantUpsertsRef.current.set(msg.participant.id, msg.participant);
                scheduleParticipantFlush();
                return;
            }
            if (msg.type === 'participant_remove') {
                pendingParticipantUpsertsRef.current.delete(msg.id);
                pendingParticipantRemovesRef.current.add(msg.id);
                scheduleParticipantFlush();
                return;
            }
            if (msg.type === 'participant_batch') {
                for (const id of msg.removes) {
                    pendingParticipantUpsertsRef.current.delete(id);
                    pendingParticipantRemovesRef.current.add(id);
                }
                for (const p of msg.upserts) {
                    pendingParticipantRemovesRef.current.delete(p.id);
                    pendingParticipantUpsertsRef.current.set(p.id, p);
                }
                scheduleParticipantFlush();
                return;
            }
            dispatchServerEventToStores(msg);
        },
        [clearPendingParticipants, scheduleParticipantFlush]
    );

    const canAccessConsole = Boolean(backendOnline && user && can(user.role, 'console'));

    const clearSessionData = useCallback(() => {
        clearPendingParticipants();
        const store = useOpsStore.getState();
        store.resetClusterState();
        store.clearAllRoomSessions();
        store.resetTransientModals();
        queryClient.clear();
    }, [clearPendingParticipants]);

    // Lắng nghe sự kiện 401 toàn cục để tự quay về màn hình đăng nhập
    useEffect(() => {
        const onUnauth = () => {
            if (!authDisabled) {
                wsConnRef.current?.close();
                useOpsStore.getState().clearAuthSession();
                clearSessionData();
            }
        };
        window.addEventListener('ops:unauthorized', onUnauth);
        return () => window.removeEventListener('ops:unauthorized', onUnauth);
    }, [authDisabled, clearSessionData]);

    // Kết nối WebSocket /ws chỉ khi backend online và tài khoản có quyền console (admin / operator)
    useEffect(() => {
        if (!canAccessConsole) {
            wsConnRef.current?.close();
            wsConnRef.current = null;
            useOpsStore.getState().setWsStatus('disconnected');
            return;
        }

        useOpsStore.getState().setWsStatus('connecting');
        const conn = createOpsWsConnection({
            onOpen: () => useOpsStore.getState().setWsStatus('connected'),
            onClose: () => useOpsStore.getState().setWsStatus('disconnected'),
            onUnauthorized: () => {
                useOpsStore.getState().clearAuthSession();
                clearSessionData();
            },
            onEvent: handleServerEvent,
        });
        wsConnRef.current = conn;

        return () => {
            useOpsStore.getState().setWsStatus('disconnected');
            conn.close();
            wsConnRef.current = null;
        };
    }, [canAccessConsole, clearSessionData, handleServerEvent]);

    const login = useCallback(async (username: string, password: string) => {
        const res = await opsApi.login(username, password);
        useOpsStore.getState().setAuthSession(res.user, res.permissions);
    }, []);

    const registerBeforeLogout = useCallback((fn: () => Promise<void> | void) => {
        beforeLogoutListenersRef.current.add(fn);
        return () => {
            beforeLogoutListenersRef.current.delete(fn);
        };
    }, []);

    const logout = useCallback(async () => {
        const hooks = Array.from(beforeLogoutListenersRef.current);
        if (hooks.length > 0) {
            await Promise.race([
                Promise.allSettled(hooks.map((fn) => Promise.resolve().then(() => fn()))),
                new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
            ]);
        }
        clearRoomTabsForScope(user?.id ?? null);
        await opsApi.logout().catch(() => undefined);
        wsConnRef.current?.close();
        useOpsStore.getState().clearAuthSession();
        clearSessionData();
    }, [clearSessionData, user]);

    const hasPerm = useCallback(
        (p: Permission) => {
            if (!backendOnline) return p === 'console';
            return Boolean(user && can(user.role, p));
        },
        [backendOnline, user]
    );

    const setBrandingLocal = useCallback((nextBranding: BrandingConfig) => {
        useOpsStore.getState().setBranding(nextBranding);
    }, []);

    const authActions = useMemo<OpsAuthActionsValue>(
        () => ({
            hasPerm,
            login,
            logout,
            registerBeforeLogout,
            setBrandingLocal,
        }),
        [hasPerm, login, logout, registerBeforeLogout, setBrandingLocal]
    );

    return (
        <OpsAuthActionsContext.Provider value={authActions}>
            {children}
        </OpsAuthActionsContext.Provider>
    );
};
