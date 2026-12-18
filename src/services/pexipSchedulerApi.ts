import type {
    AddressEntry,
    DialTarget,
    ScheduledMeeting,
    VmrConfigItem,
} from '@contracts/cluster';
import { ENV_CONFIG } from '@/config/env';
import { opsApi, type BackendClusterRoom } from '@/services/opsApi';
import type {
    CalendarSettings,
    EndpointResource,
    PexipMeetingEvent,
    PexipSystemLocation,
    RoomLifecycleStatus,
    VmrResource,
} from '@/types/pexipCalendar';
import { MS_PER_MINUTE } from '@/utils/dateGrid';
import { coerceAliasList, safeTrim } from '@/utils/formatters';
import { normalizePexipLayoutCode, syncCustomLayoutsFromBackend } from '@/utils/layout';

export function getPexipMeetDomain(): string {
    const host = safeTrim(ENV_CONFIG.nodeIp) || safeTrim(ENV_CONFIG.mgmtIp);
    if (host) return host;
    if (typeof window !== 'undefined' && window.location.hostname) {
        return window.location.hostname;
    }
    return '';
}

export const DYNAMIC_POOL_VMR_ID = 'vmr-dynamic-pool';

export const VMR_COLOR_PALETTE = [
    '#0284c7',
    '#0d9488',
    '#7c3aed',
    '#e11d48',
    '#2563eb',
    '#059669',
    '#4f46e5',
    '#0891b2',
] as const;

export const EVENT_COLOR_PALETTE = [
    ...VMR_COLOR_PALETTE,
    '#be123c',
    '#ea580c',
    '#ca8a04',
    '#16a34a',
    '#14b8a6',
    '#6366f1',
    '#a855f7',
    '#64748b',
] as const;

export const PEXIP_SYSTEM_LOCATIONS: readonly PexipSystemLocation[] = ['Default'];

export const DEFAULT_CALENDAR_SETTINGS: CalendarSettings = {
    timezone: 'Asia/Ho_Chi_Minh',
    secondaryTimezone: '',
    weekStartsOn: 1,
    use24Hour: true,
    defaultEarlyJoinMinutes: 10,
    bufferMinutes: 5,
    showWeekends: true,
    showCancelled: false,
};

export const DYNAMIC_POOL_VMR: VmrResource = {
    id: DYNAMIC_POOL_VMR_ID,
    name: 'Dynamic VMR Pool (Cấp phát tự động)',
    alias: 'dyn-*',
    type: 'dynamic_pool',
    color: '#d97706',
    liveStatus: 'idle',
    activeParticipants: 0,
    systemLocation: 'Default',
    defaultLayout: 'ac',
    maxBandwidthKbps: 2048,
    description: 'Tự động cấp phát & thu hồi alias VMR theo lịch họp',
};

export const INITIAL_VMR_RESOURCES: VmrResource[] = [DYNAMIC_POOL_VMR];
export const INITIAL_ENDPOINT_RESOURCES: EndpointResource[] = [];

const STORAGE_SETTINGS_KEY = 'pexip_calendar_settings_v2';
const STORAGE_EVENT_META_KEY = 'pexip_calendar_event_meta_v1';
const STORAGE_VMR_PREFS_KEY = 'pexip_calendar_vmr_prefs_v1';
// Legacy mock keys to purge on load
const LEGACY_MOCK_KEYS = ['pexip_calendar_events_v2', 'pexip_calendar_vmrs_v2'] as const;

type EventUiMeta = Pick<
    PexipMeetingEvent,
    | 'allDay'
    | 'timezone'
    | 'vmrMode'
    | 'vmrId'
    | 'vmrName'
    | 'endpointIds'
    | 'participants'
    | 'color'
    | 'lifecycle'
    | 'recurrence'
    | 'excludedDates'
    | 'extendedMinutes'
    | 'manualOpenedAt'
    | 'seriesId'
> & {
    systemLocation?: PexipMeetingEvent['vmrConfig']['systemLocation'];
    maxBandwidthKbps?: number;
};

function readJson<T>(key: string): T | null {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
}

function writeJson(key: string, value: unknown): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // ignore quota errors
    }
}

function purgeLegacyMockStorage(): void {
    try {
        for (const k of LEGACY_MOCK_KEYS) {
            window.localStorage.removeItem(k);
        }
    } catch {
        // ignore
    }
}

export function generateRandomPin(digits: 4 | 5 | 6 = 5): string {
    const min = 10 ** (digits - 1);
    const max = 10 ** digits - 1;
    return String(Math.floor(min + Math.random() * (max - min)));
}

export function generateDynamicVmrAlias(): string {
    const suffix = Math.floor(100000 + Math.random() * 899999);
    return `99${suffix}`;
}

export function buildConnectionDetails(ev: PexipMeetingEvent) {
    const domain = getPexipMeetDomain();
    const alias = ev.vmrAlias;
    return {
        webrtcUrl: domain
            ? `https://${domain}/webapp/#/?conference=${encodeURIComponent(alias)}`
            : `/webapp/#/?conference=${encodeURIComponent(alias)}`,
        sipUri: domain ? `sip:${alias}@${domain}` : alias,
        h323Alias: domain ? `${alias}@${domain}` : alias,
        hostPin: ev.vmrConfig.hostPin || 'Không đặt',
        guestPin: ev.vmrConfig.guestPin || 'Không yêu cầu',
    };
}

/**
 * Real-time Pexip room lifecycle status computation.
 */
export function computeLiveRoomStatus(
    ev: PexipMeetingEvent,
    nowMs: number = Date.now()
): { status: RoomLifecycleStatus; liveParticipantCount: number } {
    if (ev.cancelled || ev.status === 'cancelled') {
        return { status: 'cancelled', liveParticipantCount: 0 };
    }
    if (ev.status === 'live' && ev.liveParticipantCount > 0 && nowMs <= ev.endAt + (ev.extendedMinutes ?? 0) * MS_PER_MINUTE) {
        return { status: 'live', liveParticipantCount: ev.liveParticipantCount };
    }
    const extraMs = (ev.extendedMinutes ?? 0) * MS_PER_MINUTE;
    const autoOpenMs = ev.lifecycle.autoOpenBeforeMinutes * MS_PER_MINUTE;
    const autoCloseMs = ev.lifecycle.autoCloseAfterMinutes * MS_PER_MINUTE;
    const effectiveEnd = ev.endAt + extraMs;
    const closeAt = effectiveEnd + autoCloseMs;

    if (nowMs >= ev.startAt && nowMs <= effectiveEnd) {
        return { status: 'live', liveParticipantCount: ev.liveParticipantCount };
    }
    if (ev.manualOpenedAt && nowMs < effectiveEnd) {
        return { status: 'ready', liveParticipantCount: ev.liveParticipantCount };
    }
    if (nowMs >= ev.startAt - autoOpenMs && nowMs < ev.startAt) {
        return { status: 'ready', liveParticipantCount: ev.liveParticipantCount };
    }
    if (nowMs > closeAt) {
        return { status: 'ended', liveParticipantCount: 0 };
    }
    if (nowMs > effectiveEnd && nowMs <= closeAt) {
        return ev.lifecycle.keepOpenWhileActive
            ? { status: 'live', liveParticipantCount: ev.liveParticipantCount }
            : { status: 'ended', liveParticipantCount: 0 };
    }
    return { status: 'scheduled', liveParticipantCount: 0 };
}

function mapLayoutToCalendar(layout: unknown): string {
    const raw = safeTrim(layout);
    if (!raw) return '1:7';
    if (raw === '1+0') return '1:0';
    if (raw === '1+7') return '1:7';
    if (raw === 'Adaptive Composition') return 'ac';
    return normalizePexipLayoutCode(raw) || raw;
}

function mapLayoutToBackend(layout: string): string {
    return mapLayoutToCalendar(layout);
}

function mapProtocol(proto: string): 'sip' | 'h323' {
    return proto === 'h323' ? 'h323' : 'sip';
}

export function extractCoreAlias(raw: unknown): string {
    const trimmed = safeTrim(raw);
    if (!trimmed) return '';
    const afterGate = trimmed.includes('##') ? trimmed.split('##').pop() ?? trimmed : trimmed;
    const beforeDomain = afterGate.includes('@') ? afterGate.split('@')[0] ?? afterGate : afterGate;
    return safeTrim(beforeDomain).toLowerCase();
}

function buildRealVmrs(
    adminVmrs: VmrConfigItem[],
    clusterRooms: BackendClusterRoom[],
    prefs: Record<string, Partial<VmrResource>>,
    defaultLocation = 'Default'
): VmrResource[] {
    const byAlias = new Map<string, BackendClusterRoom>();
    for (const r of clusterRooms) {
        const primary = safeTrim(r.primaryAlias);
        const primaryCore = extractCoreAlias(primary);
        if (primary) byAlias.set(primary.toLowerCase(), r);
        if (primaryCore) byAlias.set(primaryCore, r);
        for (const a of coerceAliasList(r.aliases)) {
            byAlias.set(a.toLowerCase(), r);
            const core = extractCoreAlias(a);
            if (core) byAlias.set(core, r);
        }
    }

    const result: VmrResource[] = [];
    const seenAliases = new Set<string>();

    adminVmrs.forEach((v, idx) => {
        const vAliases = coerceAliasList(v.aliases);
        const vName = safeTrim(v.name);
        const plainAlias = vAliases.find((a) => !a.includes('##') && !a.includes('@'));
        const fallbackCore = vAliases[0] ? extractCoreAlias(vAliases[0]) : '';
        const cleanAlias = plainAlias ?? (fallbackCore || vAliases[0] || vName);
        if (!cleanAlias) return;
        for (const a of vAliases) {
            seenAliases.add(a.toLowerCase());
            const core = extractCoreAlias(a);
            if (core) seenAliases.add(core);
        }
        if (vName) seenAliases.add(vName.toLowerCase());
        const liveRoom =
            vAliases
                .flatMap((a) => [byAlias.get(a.toLowerCase()), byAlias.get(extractCoreAlias(a))])
                .find(Boolean) ?? byAlias.get(vName.toLowerCase());
        const id = `vmr-${v.id}`;
        const pref = prefs[id] ?? {};
        result.push({
            id,
            name: pref.name ?? vName,
            alias: pref.alias ?? cleanAlias,
            type: 'static',
            color: pref.color ?? VMR_COLOR_PALETTE[idx % VMR_COLOR_PALETTE.length],
            liveStatus: liveRoom?.isActive ? 'live' : 'idle',
            activeParticipants: liveRoom?.participantCount ?? 0,
            systemLocation: pref.systemLocation ?? defaultLocation,
            defaultLayout: pref.defaultLayout ?? mapLayoutToCalendar(v.host_view),
            maxBandwidthKbps: pref.maxBandwidthKbps ?? v.max_callrate_in ?? 2048,
            description: safeTrim(v.description) || undefined,
        });
    });

    // Include active cluster rooms not returned by /api/admin/vmrs (e.g., non-admin users)
    clusterRooms.forEach((room, idx) => {
        const rAliases = coerceAliasList(room.aliases);
        const rPrimary = safeTrim(room.primaryAlias);
        const rName = safeTrim(room.name);
        const roomKeys = [
            rPrimary,
            extractCoreAlias(rPrimary),
            ...rAliases,
            ...rAliases.map(extractCoreAlias),
            rName,
        ]
            .map((k) => safeTrim(k).toLowerCase())
            .filter(Boolean);
        if (roomKeys.some((k) => seenAliases.has(k))) return;
        for (const k of roomKeys) seenAliases.add(k);
        const id = `vmr-room-${rPrimary || rName}`;
        const pref = prefs[id] ?? {};
        result.push({
            id,
            name: pref.name ?? (rName || rPrimary),
            alias: pref.alias ?? (rPrimary || rName),
            type: 'static',
            color: pref.color ?? VMR_COLOR_PALETTE[(adminVmrs.length + idx) % VMR_COLOR_PALETTE.length],
            liveStatus: room.isActive ? 'live' : 'idle',
            activeParticipants: room.participantCount,
            systemLocation: pref.systemLocation ?? defaultLocation,
            defaultLayout: pref.defaultLayout ?? '1:7',
            maxBandwidthKbps: pref.maxBandwidthKbps ?? 2048,
        });
    });

    const poolPref = prefs[DYNAMIC_POOL_VMR_ID] ?? {};
    result.push({ ...DYNAMIC_POOL_VMR, systemLocation: defaultLocation, ...poolPref });
    return result;
}

function buildRealEndpoints(addressEntries: AddressEntry[]): EndpointResource[] {
    return addressEntries.map((entry, idx) => ({
        id: entry.id,
        name: entry.name,
        address: entry.alias,
        protocol: mapProtocol(entry.protocol),
        roomLocation: entry.source.toUpperCase(),
        color: VMR_COLOR_PALETTE[idx % VMR_COLOR_PALETTE.length],
        online: true,
    }));
}

function mapScheduledToEvent(
    s: ScheduledMeeting,
    vmrs: VmrResource[],
    endpoints: EndpointResource[],
    metaMap: Record<string, EventUiMeta>,
    defaultLocation = 'Default'
): PexipMeetingEvent {
    const meta = metaMap[s.id];
    const targetCore = extractCoreAlias(s.vmrAlias);
    const sVmrLower = safeTrim(s.vmrAlias).toLowerCase();
    const matchedVmr =
        vmrs.find(
            (v) =>
                (sVmrLower && safeTrim(v.alias).toLowerCase() === sVmrLower) ||
                (targetCore && extractCoreAlias(v.alias) === targetCore)
        ) ?? (s.autoCreateVmr ? vmrs.find((v) => v.id === DYNAMIC_POOL_VMR_ID) : undefined);

    const matchedEpIds =
        s.endpointIds ??
        meta?.endpointIds ??
        s.inviteTargets
            .map((t) => {
                const tAlias = safeTrim(t.alias).toLowerCase();
                return tAlias
                    ? endpoints.find((ep) => safeTrim(ep.address).toLowerCase() === tAlias)?.id
                    : undefined;
            })
            .filter((id): id is string => Boolean(id));

    const status: RoomLifecycleStatus =
        s.status === 'cancelled'
            ? 'cancelled'
            : s.status === 'active'
              ? 'live'
              : s.status === 'completed'
                ? 'ended'
                : 'scheduled';

    const ev: PexipMeetingEvent = {
        id: s.id,
        seriesId: s.seriesId ?? meta?.seriesId,
        title: s.title,
        description: s.description,
        startAt: s.startAt,
        endAt: s.endAt,
        allDay: s.allDay ?? meta?.allDay ?? false,
        timezone: s.timezone ?? meta?.timezone ?? DEFAULT_CALENDAR_SETTINGS.timezone,
        vmrMode: s.vmrMode ?? meta?.vmrMode ?? (s.autoCreateVmr ? 'dynamic' : 'static'),
        vmrId: s.vmrId ?? meta?.vmrId ?? matchedVmr?.id ?? DYNAMIC_POOL_VMR_ID,
        vmrAlias: s.vmrAlias,
        vmrName: s.vmrName ?? meta?.vmrName ?? matchedVmr?.name ?? `VMR ${s.vmrAlias}`,
        endpointIds: matchedEpIds,
        host: s.createdBy || 'Quản trị hệ thống',
        participants: s.participants ?? meta?.participants ?? s.inviteTargets.map((t) => t.displayName || t.alias),
        color: s.color ?? meta?.color ?? matchedVmr?.color ?? VMR_COLOR_PALETTE[0],
        status,
        liveParticipantCount: matchedVmr?.activeParticipants ?? 0,
        cancelled: s.status === 'cancelled',
        extendedMinutes: s.extendedMinutes ?? meta?.extendedMinutes,
        manualOpenedAt: s.manualOpenedAt ?? meta?.manualOpenedAt ?? s.startedAtActual,
        lifecycle: s.lifecycle ?? meta?.lifecycle ?? {
            autoOpenBeforeMinutes: 10,
            autoCloseAfterMinutes: s.autoEnd ? 15 : 0,
            keepOpenWhileActive: !s.autoEnd,
            lobbyEnabled: false,
        },
        vmrConfig: {
            hostPin: s.hostPin ?? '',
            guestPin: s.guestPin ?? '',
            defaultLayout: mapLayoutToCalendar(s.layout),
            systemLocation: s.systemLocation ?? meta?.systemLocation ?? matchedVmr?.systemLocation ?? defaultLocation,
            maxBandwidthKbps: s.maxBandwidthKbps ?? meta?.maxBandwidthKbps ?? matchedVmr?.maxBandwidthKbps ?? 2048,
            autoDialoutTargets: s.inviteTargets.map((t, idx) => ({
                id: `ad-${s.id}-${idx}`,
                address: t.alias,
                protocol: mapProtocol(t.protocol),
                displayName: t.displayName,
            })),
        },
        recurrence: s.recurrence ?? meta?.recurrence ?? { frequency: 'none', interval: 1 },
        excludedDates: s.excludedDates ?? meta?.excludedDates,
        templateId: s.templateId || undefined,
        bannerText: s.bannerText || undefined,
        autoRecord: Boolean(s.autoRecord),
    };

    const live = computeLiveRoomStatus(ev);
    return { ...ev, ...live };
}

function toBackendSchedulePayload(
    draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>,
    endpoints: EndpointResource[],
    existingId?: string
): Partial<ScheduledMeeting> & { title: string; vmrAlias: string; startAt: number; endAt: number } {
    const epTargets: DialTarget[] = draft.endpointIds
        .map((id) => endpoints.find((ep) => ep.id === id))
        .filter((ep): ep is EndpointResource => Boolean(ep))
        .map((ep) => ({
            alias: ep.address,
            protocol: ep.protocol,
            displayName: ep.name,
            role: 'guest',
            source: 'addressbook',
        }));

    const dialTargets: DialTarget[] = draft.vmrConfig.autoDialoutTargets.map((t) => ({
        alias: t.address,
        protocol: t.protocol,
        displayName: t.displayName || t.address,
        role: 'guest',
        source: 'alias',
    }));

    const seen = new Set<string>();
    const inviteTargets: DialTarget[] = [];
    for (const t of [...epTargets, ...dialTargets]) {
        const k = safeTrim(t.alias).toLowerCase();
        if (!k || seen.has(k)) continue;
        seen.add(k);
        inviteTargets.push(t);
    }

    return {
        ...(existingId ? { id: existingId } : {}),
        title: draft.title,
        description: draft.description,
        vmrAlias: draft.vmrAlias,
        autoCreateVmr: draft.vmrMode === 'dynamic',
        hostPin: draft.vmrConfig.hostPin || undefined,
        guestPin: draft.vmrConfig.guestPin || undefined,
        startAt: draft.startAt,
        endAt: draft.endAt,
        layout: mapLayoutToBackend(draft.vmrConfig.defaultLayout),
        bannerText: draft.bannerText ?? '',
        templateId: draft.templateId || undefined,
        inviteTargets,
        autoRecord: Boolean(draft.autoRecord),
        autoEnd: !draft.lifecycle.keepOpenWhileActive && draft.lifecycle.autoCloseAfterMinutes > 0,
        status: draft.cancelled ? 'cancelled' : 'scheduled',
        allDay: draft.allDay,
        timezone: draft.timezone,
        vmrMode: draft.vmrMode,
        vmrId: draft.vmrId,
        vmrName: draft.vmrName,
        endpointIds: draft.endpointIds,
        participants: draft.participants,
        color: draft.color,
        lifecycle: draft.lifecycle,
        recurrence: draft.recurrence,
        excludedDates: draft.excludedDates,
        extendedMinutes: draft.extendedMinutes,
        manualOpenedAt: draft.manualOpenedAt,
        seriesId: draft.seriesId,
        systemLocation: draft.vmrConfig.systemLocation,
        maxBandwidthKbps: draft.vmrConfig.maxBandwidthKbps,
    };
}

function saveEventMeta(
    id: string,
    ev: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> & { id?: string }
): Record<string, EventUiMeta> {
    const map = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
    map[id] = {
        allDay: ev.allDay,
        timezone: ev.timezone,
        vmrMode: ev.vmrMode,
        vmrId: ev.vmrId,
        vmrName: ev.vmrName,
        endpointIds: ev.endpointIds,
        participants: ev.participants,
        color: ev.color,
        lifecycle: ev.lifecycle,
        recurrence: ev.recurrence,
        excludedDates: ev.excludedDates,
        extendedMinutes: ev.extendedMinutes,
        manualOpenedAt: ev.manualOpenedAt,
        seriesId: ev.seriesId,
        systemLocation: ev.vmrConfig.systemLocation,
        maxBandwidthKbps: ev.vmrConfig.maxBandwidthKbps,
    };
    writeJson(STORAGE_EVENT_META_KEY, map);
    return map;
}

export interface PexipSchedulerSnapshot {
    events: PexipMeetingEvent[];
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    systemLocations: PexipSystemLocation[];
}

export const pexipSchedulerApi = {
    async loadSnapshot(params: {
        backendOnline: boolean;
        addressEntries: AddressEntry[];
        clusterRooms: BackendClusterRoom[];
        schedules?: ScheduledMeeting[];
    }): Promise<PexipSchedulerSnapshot> {
        purgeLegacyMockStorage();
        const vmrPrefs = readJson<Record<string, Partial<VmrResource>>>(STORAGE_VMR_PREFS_KEY) ?? {};
        const endpoints = buildRealEndpoints(params.addressEntries);

        if (!params.backendOnline) {
            return {
                events: [],
                vmrs: buildRealVmrs([], params.clusterRooms, vmrPrefs, 'Default'),
                endpoints,
                systemLocations: [...PEXIP_SYSTEM_LOCATIONS],
            };
        }

        const [schedules, adminVmrs, roomsResp, locationsResp] = await Promise.all([
            params.schedules !== undefined
                ? Promise.resolve(params.schedules)
                : opsApi.listSchedules().catch(() => [] as ScheduledMeeting[]),
            opsApi.listVmrs().catch(() => [] as VmrConfigItem[]),
            params.clusterRooms.length > 0
                ? Promise.resolve(params.clusterRooms)
                : opsApi
                      .fetchClusterRooms()
                      .then((r) => r.rooms)
                      .catch(() => [] as BackendClusterRoom[]),
            opsApi
                .fetchSystemLocations()
                .then((r) => r.locations)
                .catch(() => [] as string[]),
            syncCustomLayoutsFromBackend().catch(() => undefined),
        ]);

        const systemLocations = locationsResp.length > 0 ? locationsResp : [...PEXIP_SYSTEM_LOCATIONS];
        const defaultLocation = systemLocations[0] ?? 'Default';
        const vmrs = buildRealVmrs(adminVmrs, roomsResp, vmrPrefs, defaultLocation);
        const events = this.mapSchedulesToEvents(schedules, vmrs, endpoints, defaultLocation);

        return { events, vmrs, endpoints, systemLocations };
    },

    mapSchedulesToEvents(
        schedules: ScheduledMeeting[],
        vmrs: VmrResource[],
        endpoints: EndpointResource[],
        defaultLocation = 'Default',
    ): PexipMeetingEvent[] {
        const metaMap = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
        const liveIds = new Set(schedules.map((s) => s.id));
        let pruned = false;
        for (const id of Object.keys(metaMap)) {
            if (!liveIds.has(id)) {
                delete metaMap[id];
                pruned = true;
            }
        }
        if (pruned) writeJson(STORAGE_EVENT_META_KEY, metaMap);
        return schedules.map((s) => mapScheduledToEvent(s, vmrs, endpoints, metaMap, defaultLocation));
    },

    async saveSchedule(
        draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>,
        vmrs: VmrResource[],
        endpoints: EndpointResource[],
        existingId?: string
    ): Promise<PexipMeetingEvent> {
        const saved = await opsApi.saveSchedule(
            toBackendSchedulePayload(draft, endpoints, existingId)
        );
        const metaMap = saveEventMeta(saved.id, draft);
        return mapScheduledToEvent(saved, vmrs, endpoints, metaMap, draft.vmrConfig.systemLocation || 'Default');
    },

    async deleteSchedule(id: string): Promise<void> {
        await opsApi.deleteSchedule(id);
        const metaMap = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
        if (metaMap[id]) {
            delete metaMap[id];
            writeJson(STORAGE_EVENT_META_KEY, metaMap);
        }
    },

    async runScheduleNow(id: string): Promise<void> {
        await opsApi.runScheduleNow(id);
    },

    saveVmrPreference(vmrId: string, patch: Partial<VmrResource>): void {
        const prefs = readJson<Record<string, Partial<VmrResource>>>(STORAGE_VMR_PREFS_KEY) ?? {};
        prefs[vmrId] = { ...(prefs[vmrId] ?? {}), ...patch };
        writeJson(STORAGE_VMR_PREFS_KEY, prefs);
    },

    updateEventColor(eventId: string, color: string): void {
        const map = readJson<Record<string, EventUiMeta>>(STORAGE_EVENT_META_KEY) ?? {};
        if (map[eventId]) {
            map[eventId] = { ...map[eventId], color };
            writeJson(STORAGE_EVENT_META_KEY, map);
        }
    },

    loadSettings(): CalendarSettings {
        const saved = readJson<Partial<CalendarSettings>>(STORAGE_SETTINGS_KEY);
        return { ...DEFAULT_CALENDAR_SETTINGS, ...(saved ?? {}) };
    },

    saveSettings(settings: CalendarSettings): void {
        writeJson(STORAGE_SETTINGS_KEY, settings);
    },
};
