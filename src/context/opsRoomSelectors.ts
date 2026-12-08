import {
    createContext,
    useCallback,
    useContext,
    useMemo,
    useRef,
    useSyncExternalStore,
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
} from '@contracts/cluster';
import type { Permission, UserInfo } from '@contracts/recording';

export const DEFAULT_BRANDING: BrandingConfig = {
    appName: 'Pexip Meeting Operations Console',
    orgName: 'Trung tâm Điều hành Hội nghị Truyền hình',
    subtitle: 'Điều hành phòng họp đa luồng · Layout Pinning · Live Monitor · Dual-Stream Recording',
    accentColor: '#38BDF8',
    logoUrl: '',
    defaultIvrThemeId: null,
};

export const EMPTY_LICENSE: LicenseStatus = {
    portsTotal: 0,
    portsUsed: 0,
    audioTotal: 0,
    audioUsed: 0,
};

const EMPTY_OPS_PARTICIPANTS: OpsParticipant[] = [];

export interface NodeParticipantCounts {
    total: number;
    byNode: Readonly<Record<string, number>>;
}

const EMPTY_NODE_COUNTS: NodeParticipantCounts = { total: 0, byNode: {} };

export interface OpsAuthContextValue {
    booting: boolean;
    backendOnline: boolean;
    authDisabled: boolean;
    recorderEnabled: boolean;
    user: UserInfo | null;
    permissions: Permission[];
    hasPerm: (p: Permission) => boolean;
    branding: BrandingConfig;
    settings: OpsSettings;
    login: (username: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    setBrandingLocal: (b: BrandingConfig) => void;
}

export interface OpsInfraContextValue {
    platforms: Platform[];
    license: LicenseStatus;
}

export interface OpsAlertsContextValue {
    wsConnected: boolean;
    alerts: Alert[];
    unreadAlerts: number;
    markAlertsRead: () => void;
    clearAlerts: () => void;
}

export interface OpsDirectoryContextValue {
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
}

export interface OpsRoomStore {
    subscribe: (listener: () => void) => () => void;
    getConferences: () => Conference[];
    getParticipants: () => OpsParticipant[];
    getPlatforms: () => Platform[];
}

export interface OpsBackendContextValue
    extends OpsAuthContextValue,
    OpsInfraContextValue,
    OpsAlertsContextValue,
    OpsDirectoryContextValue {
    conferences: Conference[];
    participants: OpsParticipant[];
    findConferenceByAlias: (alias: string) => Conference | undefined;
    getParticipantsForConference: (aliasOrId: string) => OpsParticipant[];
}

export const OpsAuthContext = createContext<OpsAuthContextValue | null>(null);
export const OpsInfraContext = createContext<OpsInfraContextValue | null>(null);
export const OpsAlertsContext = createContext<OpsAlertsContextValue | null>(null);
export const OpsDirectoryContext = createContext<OpsDirectoryContextValue | null>(null);
export const OpsRoomStoreContext = createContext<OpsRoomStore | null>(null);

export function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx < 0) return [...list, item];
    const next = list.slice();
    next[idx] = item;
    return next;
}

export function findConfInList(conferences: Conference[], alias: string): Conference | undefined {
    const norm = alias.trim().toLowerCase();
    if (!norm) return undefined;
    return conferences.find(
        (c) => c.alias.toLowerCase() === norm || c.name.toLowerCase() === norm || c.id === alias
    );
}

function requireCtx<T>(val: T | null, name: string): T {
    if (!val) throw new Error(`${name} phải được dùng bên trong OpsBackendProvider`);
    return val;
}

export function useOpsAuth(): OpsAuthContextValue {
    return requireCtx(useContext(OpsAuthContext), 'useOpsAuth');
}

export function useOpsInfra(): OpsInfraContextValue {
    return requireCtx(useContext(OpsInfraContext), 'useOpsInfra');
}

export function useOpsAlerts(): OpsAlertsContextValue {
    return requireCtx(useContext(OpsAlertsContext), 'useOpsAlerts');
}

export function useOpsDirectory(): OpsDirectoryContextValue {
    return requireCtx(useContext(OpsDirectoryContext), 'useOpsDirectory');
}

export function useOpsRoomStore(): OpsRoomStore {
    return requireCtx(useContext(OpsRoomStoreContext), 'useOpsRoomStore');
}

/** Chỉ re-render component gọi hook này khi đúng phòng `alias` thay đổi (không bị ảnh hưởng bởi phòng khác). */
export function useConferenceByAlias(alias: string, enabled = true): Conference | undefined {
    const store = useOpsRoomStore();
    const lastRef = useRef<Conference | undefined>(undefined);

    const getSnapshot = useCallback(() => {
        if (!enabled) return undefined;
        const found = findConfInList(store.getConferences(), alias);
        if (found === lastRef.current) return lastRef.current;
        lastRef.current = found;
        return found;
    }, [alias, enabled, store]);

    return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** Chỉ re-render component gọi hook này khi danh sách OpsParticipant của đúng phòng `alias` thay đổi. */
export function useParticipantsForConference(alias: string, enabled = true): OpsParticipant[] {
    const store = useOpsRoomStore();
    const lastRef = useRef<OpsParticipant[]>(EMPTY_OPS_PARTICIPANTS);

    const getSnapshot = useCallback(() => {
        if (!enabled) return EMPTY_OPS_PARTICIPANTS;
        const conf = findConfInList(store.getConferences(), alias);
        if (!conf) {
            if (lastRef.current.length === 0) return lastRef.current;
            lastRef.current = EMPTY_OPS_PARTICIPANTS;
            return EMPTY_OPS_PARTICIPANTS;
        }
        const next = store
            .getParticipants()
            .filter((p) => p.conferenceId === conf.id && !p.isControlSession);
        const prev = lastRef.current;
        if (prev.length === next.length && prev.every((item, i) => item === next[i])) {
            return prev;
        }
        lastRef.current = next;
        return next;
    }, [alias, enabled, store]);

    return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** Chỉ re-render component gọi hook này khi số người đang kết nối trên từng node thay đổi. */
export function useNodeParticipantCounts(enabled = true): NodeParticipantCounts {
    const store = useOpsRoomStore();
    const lastRef = useRef<NodeParticipantCounts>(EMPTY_NODE_COUNTS);

    const getSnapshot = useCallback(() => {
        if (!enabled) return EMPTY_NODE_COUNTS;
        const byNode: Record<string, number> = {};
        let total = 0;
        for (const p of store.getParticipants()) {
            if (p.isControlSession) continue;
            if (p.state !== 'connected' && p.state !== 'connecting' && p.state !== 'waiting') continue;
            total += 1;
            const key = (p.node || '').trim().toLowerCase();
            if (key) byNode[key] = (byNode[key] ?? 0) + 1;
        }
        const prev = lastRef.current;
        const prevKeys = Object.keys(prev.byNode);
        const nextKeys = Object.keys(byNode);
        if (
            prev.total === total &&
            prevKeys.length === nextKeys.length &&
            nextKeys.every((k) => prev.byNode[k] === byNode[k])
        ) {
            return prev;
        }
        const next: NodeParticipantCounts = { total, byNode };
        lastRef.current = next;
        return next;
    }, [enabled, store]);

    return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}

/** Composite hook tương thích ngược cho các view Admin / Portal. */
export function useOpsBackend(): OpsBackendContextValue {
    const auth = useOpsAuth();
    const infra = useOpsInfra();
    const alerts = useOpsAlerts();
    const dir = useOpsDirectory();
    const store = useOpsRoomStore();
    const conferences = useSyncExternalStore(
        store.subscribe,
        store.getConferences,
        store.getConferences
    );
    const participants = useSyncExternalStore(
        store.subscribe,
        store.getParticipants,
        store.getParticipants
    );

    const findConferenceByAlias = useCallback(
        (alias: string) => findConfInList(conferences, alias),
        [conferences]
    );

    const getParticipantsForConference = useCallback(
        (aliasOrId: string) => {
            const conf = findConfInList(conferences, aliasOrId);
            if (!conf) return EMPTY_OPS_PARTICIPANTS;
            return participants.filter((p) => p.conferenceId === conf.id && !p.isControlSession);
        },
        [conferences, participants]
    );

    return useMemo<OpsBackendContextValue>(
        () => ({
            ...auth,
            ...infra,
            ...alerts,
            ...dir,
            conferences,
            participants,
            findConferenceByAlias,
            getParticipantsForConference,
        }),
        [alerts, auth, conferences, dir, findConferenceByAlias, getParticipantsForConference, infra, participants]
    );
}
