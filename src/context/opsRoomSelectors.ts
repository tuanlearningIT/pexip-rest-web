import { createContext, useContext, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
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
import { DEFAULT_STORE_BRANDING, EMPTY_STORE_LICENSE, useOpsStore } from '@/stores';
import { safeTrim } from '@/utils/formatters';

export const DEFAULT_BRANDING: BrandingConfig = DEFAULT_STORE_BRANDING;
export const EMPTY_LICENSE: LicenseStatus = EMPTY_STORE_LICENSE;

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
    registerBeforeLogout: (fn: () => Promise<void> | void) => () => void;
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

export interface OpsAuthActionsValue {
    hasPerm: (p: Permission) => boolean;
    login: (username: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
    registerBeforeLogout: (fn: () => Promise<void> | void) => () => void;
    setBrandingLocal: (b: BrandingConfig) => void;
}

export const OpsAuthActionsContext = createContext<OpsAuthActionsValue | null>(null);

const zustandOpsRoomStore: OpsRoomStore = {
    subscribe: (listener) =>
        useOpsStore.subscribe((state, prevState) => {
            if (
                state.conferences !== prevState.conferences ||
                state.clusterParticipants !== prevState.clusterParticipants ||
                state.platforms !== prevState.platforms
            ) {
                listener();
            }
        }),
    getConferences: () => useOpsStore.getState().conferences,
    getParticipants: () => useOpsStore.getState().clusterParticipants,
    getPlatforms: () => useOpsStore.getState().platforms,
};

export function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx < 0) return [...list, item];
    const next = list.slice();
    next[idx] = item;
    return next;
}

export function findConfInList(conferences: Conference[], alias: string): Conference | undefined {
    const norm = safeTrim(alias).toLowerCase();
    if (!norm) return undefined;
    return conferences.find(
        (c) =>
            safeTrim(c.alias).toLowerCase() === norm ||
            safeTrim(c.name).toLowerCase() === norm ||
            c.id === alias
    );
}

function requireCtx<T>(val: T | null, name: string): T {
    if (!val) throw new Error(`${name} phải được dùng bên trong OpsBackendProvider`);
    return val;
}

/**
 * Lớp bọc tương thích (compatibility wrapper) đọc state Auth & Branding từ Zustand `authSlice`
 * và kết hợp các hàm thao tác imperative (`login`, `logout`, `registerBeforeLogout`).
 */
export function useOpsAuth(): OpsAuthContextValue {
    const actions = requireCtx(useContext(OpsAuthActionsContext), 'useOpsAuth');
    const state = useOpsStore(
        useShallow((s) => ({
            booting: s.booting,
            backendOnline: s.backendOnline,
            authDisabled: s.authDisabled,
            recorderEnabled: s.recorderEnabled,
            user: s.user,
            permissions: s.permissions,
            branding: s.branding,
            settings: s.settings,
        }))
    );
    return {
        ...state,
        ...actions,
    };
}

/** Atomic Zustand selector cho hạ tầng cụm (platforms + license). */
export function useOpsInfra(): OpsInfraContextValue {
    return useOpsStore(
        useShallow((s) => ({
            platforms: s.platforms,
            license: s.license,
        }))
    );
}

/** Atomic Zustand selector cho trạng thái WebSocket & cảnh báo cụm. */
export function useOpsAlerts(): OpsAlertsContextValue {
    return useOpsStore(
        useShallow((s) => ({
            wsConnected: s.wsConnected,
            alerts: s.clusterAlerts,
            unreadAlerts: s.unreadAlerts,
            markAlertsRead: s.markAlertsRead,
            clearAlerts: s.clearAlerts,
        }))
    );
}

/** Atomic Zustand selector cho danh bạ, mẫu cuộc họp & đăng ký đầu cuối. */
export function useOpsDirectory(): OpsDirectoryContextValue {
    return useOpsStore(
        useShallow((s) => ({
            addressGroups: s.addressGroups,
            addressEntries: s.addressEntries,
            templates: s.templates,
            registrations: s.registrations,
        }))
    );
}

/** Trả về store đọc trực tiếp từ Zustand (giữ nguyên hợp đồng OpsRoomStore). */
export function useOpsRoomStore(): OpsRoomStore {
    return zustandOpsRoomStore;
}

/** Chỉ re-render component gọi hook này khi đúng phòng `alias` thay đổi (Zustand atomic selector). */
export function useConferenceByAlias(alias: string, enabled = true): Conference | undefined {
    return useOpsStore((s) => {
        if (!enabled) return undefined;
        return findConfInList(s.conferences, alias);
    });
}

/** Chỉ re-render component gọi hook này khi danh sách OpsParticipant của đúng phòng `alias` thay đổi. */
export function useParticipantsForConference(alias: string, enabled = true): OpsParticipant[] {
    const lastRef = useRef<OpsParticipant[]>(EMPTY_OPS_PARTICIPANTS);
    return useOpsStore((s) => {
        if (!enabled) return EMPTY_OPS_PARTICIPANTS;
        const norm = safeTrim(alias).toLowerCase();
        if (!norm) {
            if (lastRef.current.length === 0) return lastRef.current;
            lastRef.current = EMPTY_OPS_PARTICIPANTS;
            return EMPTY_OPS_PARTICIPANTS;
        }
        const conf = findConfInList(s.conferences, alias);
        const confAliasLower = conf ? safeTrim(conf.alias).toLowerCase() : undefined;
        const next = s.clusterParticipants.filter((p) => {
            if (p.isControlSession) return false;
            if (conf && p.conferenceId === conf.id) return true;
            const pConfAlias = safeTrim(p.conferenceAlias).toLowerCase();
            if (!pConfAlias) return false;
            return pConfAlias === norm || (confAliasLower !== undefined && pConfAlias === confAliasLower);
        });
        const prev = lastRef.current;
        if (prev.length === next.length && prev.every((item, i) => item === next[i])) {
            return prev;
        }
        lastRef.current = next;
        return next;
    });
}

/** Chỉ re-render component gọi hook này khi số người đang kết nối trên từng node thay đổi. */
export function useNodeParticipantCounts(enabled = true): NodeParticipantCounts {
    const lastRef = useRef<NodeParticipantCounts>(EMPTY_NODE_COUNTS);
    return useOpsStore((s) => {
        if (!enabled) return EMPTY_NODE_COUNTS;
        const byNode: Record<string, number> = {};
        let total = 0;
        for (const p of s.clusterParticipants) {
            if (p.isControlSession) continue;
            if (p.state !== 'connected' && p.state !== 'connecting' && p.state !== 'waiting') continue;
            total += 1;
            const key = safeTrim(p.node).toLowerCase();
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
    });
}
