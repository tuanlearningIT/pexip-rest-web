import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FC,
    type ReactNode,
} from 'react';
import type {
    AddressEntry,
    AddressGroup,
    Alert,
    BrandingConfig,
    Conference,
    ConferenceTemplate,
    LicenseStatus,
    OpsParticipant,
    OpsSettings,
    Platform,
    Registration,
    ServerEvent,
} from '@contracts/cluster';
import { can, type Permission, type UserInfo } from '@contracts/recording';
import { clearRoomTabsForScope } from '@/hooks/useRoomTabs';
import { opsApi, OpsApiError, setUseBackendProxy } from '@/services';
import { handleLiveTranscriptEvent } from './liveTranscriptStore';
import {
    DEFAULT_BRANDING,
    EMPTY_LICENSE,
    OpsAlertsContext,
    OpsAuthContext,
    OpsDirectoryContext,
    OpsInfraContext,
    OpsRoomStoreContext,
    upsertById,
    type OpsAlertsContextValue,
    type OpsAuthContextValue,
    type OpsDirectoryContextValue,
    type OpsInfraContextValue,
    type OpsRoomStore,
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
    const [booting, setBooting] = useState(true);
    const [backendOnline, setBackendOnline] = useState(false);
    const [authDisabled, setAuthDisabled] = useState(false);
    const [recorderEnabled, setRecorderEnabled] = useState(false);
    const [user, setUser] = useState<UserInfo | null>(null);
    const [permissions, setPermissions] = useState<Permission[]>([]);
    const [wsConnected, setWsConnected] = useState(false);

    const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
    const [platforms, setPlatforms] = useState<Platform[]>([]);
    const [addressGroups, setAddressGroups] = useState<AddressGroup[]>([]);
    const [addressEntries, setAddressEntries] = useState<AddressEntry[]>([]);
    const [templates, setTemplates] = useState<ConferenceTemplate[]>([]);
    const [registrations, setRegistrations] = useState<Registration[]>([]);
    const [settings, setSettings] = useState<OpsSettings>({ retentionMinutes: 30 });
    const [license, setLicense] = useState<LicenseStatus>(EMPTY_LICENSE);
    const [alerts, setAlerts] = useState<Alert[]>([]);
    const [unreadAlerts, setUnreadAlerts] = useState(0);

    const wsConnRef = useRef<OpsWsConnection | null>(null);
    const beforeLogoutListenersRef = useRef<Set<() => Promise<void> | void>>(new Set());

    const roomDataRef = useRef<{
        conferences: Conference[];
        participants: OpsParticipant[];
        platforms: Platform[];
        listeners: Set<() => void>;
    }>({
        conferences: [],
        participants: [],
        platforms: [],
        listeners: new Set(),
    });

    const emitRoomStore = useCallback(() => {
        for (const listener of roomDataRef.current.listeners) {
            listener();
        }
    }, []);

    const roomEmitTimerRef = useRef<number | null>(null);
    const scheduleRoomStoreEmit = useCallback(() => {
        if (roomEmitTimerRef.current !== null) return;
        roomEmitTimerRef.current = window.setTimeout(() => {
            roomEmitTimerRef.current = null;
            emitRoomStore();
        }, 60);
    }, [emitRoomStore]);

    useEffect(
        () => () => {
            if (roomEmitTimerRef.current !== null) {
                window.clearTimeout(roomEmitTimerRef.current);
                roomEmitTimerRef.current = null;
            }
        },
        []
    );

    const roomStore = useMemo<OpsRoomStore>(
        () => ({
            subscribe: (listener) => {
                roomDataRef.current.listeners.add(listener);
                return () => {
                    roomDataRef.current.listeners.delete(listener);
                };
            },
            getConferences: () => roomDataRef.current.conferences,
            getParticipants: () => roomDataRef.current.participants,
            getPlatforms: () => roomDataRef.current.platforms,
        }),
        []
    );

    // Áp dụng Branding lên tiêu đề, favicon & token --brand-accent (chỉ ghi đè khi khác mặc định để giữ WCAG AA ở cả Dark/Light)
    useEffect(() => {
        if (branding.appName) document.title = branding.appName;

        let iconLink = document.querySelector<HTMLLinkElement>('link[rel*="icon"]');
        if (!iconLink) {
            iconLink = document.createElement('link');
            iconLink.rel = 'icon';
            document.head.appendChild(iconLink);
        }
        const customLogo = branding.logoUrl?.trim() ?? '';
        if (customLogo) {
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
        } else {
            iconLink.href = '/favicon.svg';
            iconLink.type = 'image/svg+xml';
        }

        const raw = branding.accentColor?.trim() ?? '';
        if (raw && /^#[0-9a-fA-F]{6}$/.test(raw) && raw.toUpperCase() !== DEFAULT_BRANDING.accentColor.toUpperCase()) {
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
                    setBackendOnline(false);
                    setUseBackendProxy(false);
                    setAuthDisabled(true);
                    setUser(null);
                    setPermissions([]);
                    return;
                }

                const cfg = cfgRes.value;
                setBackendOnline(true);
                setUseBackendProxy(true);
                setAuthDisabled(cfg.authDisabled);
                setRecorderEnabled(cfg.recorderEnabled);
                if (cfg.branding) setBranding(cfg.branding);

                if (meRes.status === 'fulfilled') {
                    setUser(meRes.value.user);
                    setPermissions(meRes.value.permissions);
                } else if (meRes.reason instanceof OpsApiError && meRes.reason.status === 401) {
                    setUser(null);
                    setPermissions([]);
                }
            } finally {
                if (!cancelled) setBooting(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleServerEvent = useCallback(
        (msg: ServerEvent) => {
            switch (msg.type) {
                case 'snapshot':
                    roomDataRef.current.platforms = msg.data.platforms;
                    roomDataRef.current.conferences = msg.data.conferences;
                    roomDataRef.current.participants = msg.data.participants;
                    emitRoomStore();
                    setPlatforms(msg.data.platforms);
                    setAddressGroups(msg.data.addressGroups);
                    setAddressEntries(msg.data.addressEntries);
                    setTemplates(msg.data.templates);
                    setRegistrations(msg.data.registrations);
                    setSettings(msg.data.settings);
                    setBranding(msg.data.branding);
                    setLicense(msg.data.license);
                    break;
                case 'platform_upsert': {
                    const nextPlatforms = upsertById(roomDataRef.current.platforms, msg.platform);
                    roomDataRef.current.platforms = nextPlatforms;
                    emitRoomStore();
                    setPlatforms(nextPlatforms);
                    break;
                }
                case 'conference_upsert':
                    roomDataRef.current.conferences = upsertById(
                        roomDataRef.current.conferences,
                        msg.conference
                    );
                    emitRoomStore();
                    break;
                case 'conference_remove':
                    roomDataRef.current.conferences = roomDataRef.current.conferences.filter(
                        (c) => c.id !== msg.id
                    );
                    emitRoomStore();
                    break;
                case 'participant_upsert':
                    roomDataRef.current.participants = upsertById(
                        roomDataRef.current.participants,
                        msg.participant
                    );
                    scheduleRoomStoreEmit();
                    break;
                case 'participant_remove':
                    roomDataRef.current.participants = roomDataRef.current.participants.filter(
                        (p) => p.id !== msg.id
                    );
                    scheduleRoomStoreEmit();
                    break;
                case 'participant_batch': {
                    const map = new Map<string, OpsParticipant>();
                    for (const existing of roomDataRef.current.participants) {
                        map.set(existing.id, existing);
                    }
                    for (const removedId of msg.removes) {
                        map.delete(removedId);
                    }
                    for (const upserted of msg.upserts) {
                        map.set(upserted.id, upserted);
                    }
                    roomDataRef.current.participants = Array.from(map.values());
                    scheduleRoomStoreEmit();
                    break;
                }
                case 'address_upsert':
                    setAddressEntries((prev) => upsertById(prev, msg.entry));
                    break;
                case 'address_remove':
                    setAddressEntries((prev) => prev.filter((a) => a.id !== msg.id));
                    break;
                case 'address_groups':
                    setAddressGroups(msg.groups);
                    break;
                case 'templates':
                    setTemplates(msg.templates);
                    break;
                case 'registrations':
                    setRegistrations(msg.registrations);
                    break;
                case 'settings':
                    setSettings(msg.settings);
                    break;
                case 'branding':
                    setBranding(msg.branding);
                    break;
                case 'license':
                    setLicense(msg.license);
                    break;
                case 'alert':
                    setAlerts((prev) => [msg.alert, ...prev].slice(0, 500));
                    setUnreadAlerts((n) => n + 1);
                    break;
                case 'live_transcript':
                case 'live_transcript_status':
                case 'live_caption_state':
                    handleLiveTranscriptEvent(msg);
                    break;
                default:
                    break;
            }
        },
        [emitRoomStore, scheduleRoomStoreEmit]
    );

    const canAccessConsole = Boolean(backendOnline && user && can(user.role, 'console'));

    const clearSessionData = useCallback(() => {
        roomDataRef.current.conferences = [];
        roomDataRef.current.participants = [];
        roomDataRef.current.platforms = [];
        emitRoomStore();
        setPlatforms([]);
        setAddressGroups([]);
        setAddressEntries([]);
        setTemplates([]);
        setRegistrations([]);
        setLicense(EMPTY_LICENSE);
        setAlerts([]);
        setUnreadAlerts(0);
    }, [emitRoomStore]);

    // Lắng nghe sự kiện 401 toàn cục để tự quay về màn hình đăng nhập
    useEffect(() => {
        const onUnauth = () => {
            if (!authDisabled) {
                wsConnRef.current?.close();
                setUser(null);
                setPermissions([]);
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
            return;
        }

        const conn = createOpsWsConnection({
            onOpen: () => setWsConnected(true),
            onClose: () => setWsConnected(false),
            onUnauthorized: () => {
                setUser(null);
                setPermissions([]);
                clearSessionData();
            },
            onEvent: handleServerEvent,
        });
        wsConnRef.current = conn;

        return () => {
            setWsConnected(false);
            conn.close();
            wsConnRef.current = null;
        };
    }, [canAccessConsole, clearSessionData, handleServerEvent]);

    const login = useCallback(async (username: string, password: string) => {
        const res = await opsApi.login(username, password);
        setUser(res.user);
        setPermissions(res.permissions);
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
        setUser(null);
        setPermissions([]);
        clearSessionData();
    }, [clearSessionData, user]);

    const hasPerm = useCallback(
        (p: Permission) => {
            if (!backendOnline) return p === 'console';
            return Boolean(user && can(user.role, p));
        },
        [backendOnline, user]
    );

    const markAlertsRead = useCallback(() => setUnreadAlerts(0), []);
    const clearAlerts = useCallback(() => {
        setAlerts([]);
        setUnreadAlerts(0);
    }, []);

    const authValue = useMemo<OpsAuthContextValue>(
        () => ({
            booting,
            backendOnline,
            authDisabled,
            recorderEnabled,
            user,
            permissions,
            hasPerm,
            branding,
            settings,
            login,
            logout,
            registerBeforeLogout,
            setBrandingLocal: setBranding,
        }),
        [
            authDisabled,
            backendOnline,
            booting,
            branding,
            hasPerm,
            login,
            logout,
            permissions,
            recorderEnabled,
            registerBeforeLogout,
            settings,
            user,
        ]
    );

    const infraValue = useMemo<OpsInfraContextValue>(
        () => ({ platforms, license }),
        [license, platforms]
    );

    const alertsValue = useMemo<OpsAlertsContextValue>(
        () => ({ wsConnected, alerts, unreadAlerts, markAlertsRead, clearAlerts }),
        [alerts, clearAlerts, markAlertsRead, unreadAlerts, wsConnected]
    );

    const directoryValue = useMemo<OpsDirectoryContextValue>(
        () => ({ addressGroups, addressEntries, templates, registrations }),
        [addressEntries, addressGroups, registrations, templates]
    );

    return (
        <OpsRoomStoreContext.Provider value={roomStore}>
            <OpsAuthContext.Provider value={authValue}>
                <OpsInfraContext.Provider value={infraValue}>
                    <OpsAlertsContext.Provider value={alertsValue}>
                        <OpsDirectoryContext.Provider value={directoryValue}>
                            {children}
                        </OpsDirectoryContext.Provider>
                    </OpsAlertsContext.Provider>
                </OpsInfraContext.Provider>
            </OpsAuthContext.Provider>
        </OpsRoomStoreContext.Provider>
    );
};
