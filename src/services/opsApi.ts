// REST Client giao tiếp với Backend hợp nhất (server/) trên cùng origin (/api/*).

import type {
    AddressEntry,
    AddressGroup,
    BrandingConfig,
    CdrConferenceRecord,
    CdrParticipantRecord,
    ConferenceTemplate,
    CustomLayoutsSyncResponse,
    DialTarget,
    LiveCaptionOptions,
    LiveCaptionState,
    LiveTranscriptSnapshot,
    MonitorTicket,
    OpsSettings,
    PexipIvrTheme,
    Role,
    ScheduledMeeting,
    SystemConfigSummary,
    SystemPreflightResult,
    VmrConfigItem,
} from '@contracts/cluster';
import type {
    AuditEntry,
    Permission,
    RecordingInfo,
    RecordingSearchHit,
    RecordingSearchMode,
    RecordingTranscript,
    UserInfo,
    UserRole,
} from '@contracts/recording';
import type { ParticipantQosSummary } from '../types/pexip';

export class OpsApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

export interface AuthConfigResponse {
    authDisabled: boolean;
    branding: BrandingConfig;
    recorderEnabled: boolean;
}

export interface AuthMeResponse {
    user: UserInfo;
    permissions: Permission[];
    authDisabled: boolean;
}

export interface BackendClusterRoom {
    key: string;
    id?: string;
    name: string;
    primaryAlias: string;
    aliases: string[];
    serviceType: string;
    isActive: boolean;
    participantCount: number;
    isLocked: boolean;
    isRecording: boolean;
    recordingStatus?: 'starting' | 'recording' | 'reconnecting' | 'error';
    hasHostPin: boolean;
    allowGuests?: boolean;
    mediaNodeIp: string;
    defaultLayout?: string;
    startTime?: string;
}

async function req<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    opts?: { silentAuth?: boolean }
): Promise<T> {
    const res = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 && !opts?.silentAuth) {
        window.dispatchEvent(new CustomEvent('ops:unauthorized'));
    }

    const text = await res.text();
    let parsed: unknown = null;
    let jsonValid = true;
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch {
            jsonValid = false;
            parsed = text;
        }
    }

    if (!res.ok) {
        const msg =
            parsed && typeof parsed === 'object' && 'message' in parsed && typeof (parsed as { message: unknown }).message === 'string'
                ? (parsed as { message: string }).message
                : `HTTP ${res.status}`;
        throw new OpsApiError(res.status, msg);
    }

    if (text && !jsonValid) {
        throw new OpsApiError(res.status, 'Phản hồi từ máy chủ không phải JSON hợp lệ');
    }

    return parsed as T;
}

export const opsApi = {
    // --- Auth & Config ---
    authConfig: () => req<AuthConfigResponse>('GET', '/api/auth/config', undefined, { silentAuth: true }),
    authMe: () => req<AuthMeResponse>('GET', '/api/auth/me', undefined, { silentAuth: true }),
    login: (username: string, password: string) =>
        req<AuthMeResponse>('POST', '/api/auth/login', { username, password }, { silentAuth: true }),
    logout: () => req<{ ok: boolean }>('POST', '/api/auth/logout', {}),
    changePassword: (oldPassword: string, newPassword: string) =>
        req<{ ok: boolean }>('POST', '/api/auth/password', { oldPassword, newPassword }),

    // --- Cluster & QoS & Tickets ---
    fetchClusterRooms: () =>
        req<{ rooms: BackendClusterRoom[]; activeCount: number; totalParticipants: number }>(
            'GET',
            '/api/cluster/rooms'
        ),
    fetchSystemLocations: () =>
        req<{ locations: string[] }>('GET', '/api/cluster/locations'),
    fetchClusterQos: (participantUuids: string[]) =>
        req<Record<string, ParticipantQosSummary>>('POST', '/api/cluster/qos', { participantUuids }),
    fetchCustomLayouts: (refresh = false) =>
        req<CustomLayoutsSyncResponse>(
            'GET',
            `/api/cluster/custom-layouts${refresh ? '?refresh=1' : ''}`,
            undefined,
            { silentAuth: true }
        ),
    monitorTicket: (conferenceId: string, role: 'host' | 'guest') =>
        req<MonitorTicket>('POST', '/api/monitor/ticket', { conferenceId, role }),

    /** Transcript trực tiếp đã có của cuộc họp, kèm độ lệch đồng hồ backend → trình duyệt (ms). */
    getLiveTranscript: async (conferenceIdOrAlias: string) => {
        const sentAt = Date.now();
        const res = await fetch(`/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/live-transcript`, {
            credentials: 'same-origin',
        });
        if (!res.ok) throw new OpsApiError(res.status, `Không đọc được transcript trực tiếp (${res.status})`);
        const data = (await res.json()) as LiveTranscriptSnapshot;
        const serverDate = Date.parse(res.headers.get('date') ?? '');
        const raw = Number.isFinite(serverDate) ? (sentAt + Date.now()) / 2 - serverDate : 0;
        return { ...data, browserSkewMs: Math.abs(raw) > 2000 ? raw : 0 };
    },

    /** Bật / tắt phụ đề transcript trực tiếp trên layout cuộc họp. */
    setLiveCaptions: (conferenceIdOrAlias: string, enabled: boolean, options?: Partial<LiveCaptionOptions>) =>
        req<LiveCaptionState>('POST', `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/live-captions`, {
            enabled,
            options,
        }),

    // --- Conference Actions (Recording, End, Invite, Reconnect, Role) ---
    startRecording: (conferenceIdOrAlias: string, currentLayout?: string) =>
        req<{ status: string }>(
            'POST',
            `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/recording/start`,
            { currentLayout }
        ),
    stopRecording: (conferenceIdOrAlias: string, currentLayout?: string) =>
        req<{ status: string }>(
            'POST',
            `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/recording/stop`,
            { currentLayout }
        ),
    reportSpeakerActivity: (conferenceIdOrAlias: string, speakers: string[], at?: number) =>
        req<{ ok: boolean }>(
            'POST',
            `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/speaker-activity`,
            { speakers, at }
        ),
    endConference: (conferenceIdOrAlias: string) =>
        req<{ status: string }>('POST', `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/end`, {}),
    setConferenceLock: (conferenceIdOrAlias: string, locked: boolean) =>
        req<{ status: string }>('POST', `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/lock`, { locked }),
    setConferenceBanner: (conferenceIdOrAlias: string, text: string) =>
        req<{ ok: boolean }>('POST', `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/message`, { text }),
    inviteParticipants: (conferenceIdOrAlias: string, targets: DialTarget[], saveToGuests: boolean) =>
        req<{ status: string }>(
            'POST',
            `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/invite`,
            { targets, saveToGuests }
        ),
    dialParticipants: (conferenceIdOrAlias: string, targets: DialTarget[]) =>
        req<string[]>('POST', `/api/conferences/${encodeURIComponent(conferenceIdOrAlias)}/dial`, { targets }),
    disconnectParticipants: (participantIds: string[]) =>
        req<{ status: string }>('POST', '/api/participants/disconnect', { participantIds }),
    reconnectParticipants: (participantIds: string[]) =>
        req<{ status: string }>('POST', '/api/participants/reconnect', { participantIds }),
    removeKeptParticipants: (participantIds: string[]) =>
        req<{ status: string }>('POST', '/api/participants/remove', { participantIds }),
    setParticipantsRole: (participantIds: string[], role: Role) =>
        req<{ status: string }>('POST', '/api/participants/role', { participantIds, role }),
    transferParticipants: (participantIds: string[], targetConferenceId: string, role?: Role) =>
        req<{ status: string }>('POST', '/api/participants/transfer', {
            participantIds,
            targetConferenceId,
            ...(role ? { role } : {}),
        }),
    startTemplate: (templateId: string) =>
        req<{ status: string }>('POST', `/api/templates/${encodeURIComponent(templateId)}/start`, {}),
    saveSettings: (settings: OpsSettings) => req<{ status: string }>('POST', '/api/settings', settings),

    // --- Recordings Library ---
    listRecordings: () => req<RecordingInfo[]>('GET', '/api/recordings'),
    getRecordingHealth: () =>
        req<{
            ok: boolean;
            freePercent: number;
            activeSessions: Array<{ id: string; conferenceName: string }>;
            transcription?: {
                engine: string | null;
                summarizer: string | null;
                auto: boolean;
                language: string;
                queue: number;
                live?: { enabled: boolean; engine: string | null; reason?: string; latencyMs?: number };
            };
        }>(
            'GET',
            '/api/recordings/health'
        ),
    updateRecording: (id: string, patch: { title?: string; description?: string }) =>
        req<RecordingInfo>('PATCH', `/api/recordings/${encodeURIComponent(id)}`, patch),
    deleteRecording: (id: string) =>
        req<{ ok: boolean }>('DELETE', `/api/recordings/${encodeURIComponent(id)}`),
    searchRecordings: (q: string, mode: RecordingSearchMode) =>
        req<{ total: number; items: RecordingSearchHit[] }>(
            'GET',
            `/api/recordings/search?${new URLSearchParams({ q, mode })}`
        ),
    getTranscript: (id: string) =>
        req<RecordingTranscript>('GET', `/api/recordings/${encodeURIComponent(id)}/transcript`),
    transcribeRecording: (id: string) =>
        req<RecordingInfo>('POST', `/api/recordings/${encodeURIComponent(id)}/transcribe`, {}),
    summarizeRecording: (id: string) =>
        req<RecordingInfo>('POST', `/api/recordings/${encodeURIComponent(id)}/summarize`, {}),
    recordingFileUrl: (id: string, name: string, download = false) =>
        `/api/recordings/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}${download ? '?download=1' : ''}`,

    // --- Users & Audit ---
    listUsers: () => req<Array<UserInfo & { online: boolean }>>('GET', '/api/users'),
    createUser: (payload: { username: string; displayName: string; role: UserRole; password: string }) =>
        req<UserInfo>('POST', '/api/users', payload),
    updateUser: (
        id: string,
        patch: { displayName?: string; role?: UserRole; disabled?: boolean; password?: string }
    ) => req<UserInfo>('PATCH', `/api/users/${encodeURIComponent(id)}`, patch),
    deleteUser: (id: string) => req<{ ok: boolean }>('DELETE', `/api/users/${encodeURIComponent(id)}`),
    queryAudit: (params: { from?: number; to?: number; user?: string; q?: string; limit?: number }) => {
        const qs = new URLSearchParams();
        if (params.from) qs.set('from', String(params.from));
        if (params.to) qs.set('to', String(params.to));
        if (params.user) qs.set('user', params.user);
        if (params.q) qs.set('q', params.q);
        if (params.limit) qs.set('limit', String(params.limit));
        const str = qs.toString();
        return req<{ entries: AuditEntry[]; total: number; truncated?: boolean; scannedBytes?: number }>(
            'GET',
            `/api/audit${str ? `?${str}` : ''}`
        );
    },

    // --- Phase 4: Address Book, Templates, Schedules, VMRs, CDR, Branding ---
    saveAddressGroup: (g: Partial<AddressGroup> & { name: string }) =>
        req<AddressGroup>('POST', '/api/address-groups', g),
    deleteAddressGroup: (id: string) =>
        req<{ ok: boolean }>('DELETE', `/api/address-groups/${encodeURIComponent(id)}`),
    saveAddressEntry: (e: Partial<AddressEntry> & { name: string; alias: string }) =>
        req<AddressEntry>('POST', '/api/address-entries', e),
    deleteAddressEntry: (id: string) =>
        req<{ ok: boolean }>('DELETE', `/api/address-entries/${encodeURIComponent(id)}`),

    listTemplates: () => req<ConferenceTemplate[]>('GET', '/api/templates'),
    saveTemplate: (t: Partial<ConferenceTemplate> & { name: string; vmrAlias: string }) =>
        req<ConferenceTemplate>('POST', '/api/templates', t),
    deleteTemplate: (id: string) =>
        req<{ ok: boolean }>('DELETE', `/api/templates/${encodeURIComponent(id)}`),

    listSchedules: () => req<ScheduledMeeting[]>('GET', '/api/schedules'),
    saveSchedule: (s: Partial<ScheduledMeeting> & { title: string; vmrAlias: string; startAt: number; endAt: number }) =>
        req<ScheduledMeeting>('POST', '/api/schedules', s),
    runScheduleNow: (id: string) =>
        req<{ ok: boolean }>('POST', `/api/schedules/${encodeURIComponent(id)}/run-now`, {}),
    deleteSchedule: (id: string) =>
        req<{ ok: boolean }>('DELETE', `/api/schedules/${encodeURIComponent(id)}`),

    listVmrs: () => req<VmrConfigItem[]>('GET', '/api/admin/vmrs'),
    createVmr: (payload: Record<string, unknown>) => req<{ ok: boolean }>('POST', '/api/admin/vmrs', payload),
    updateVmr: (id: number, payload: Record<string, unknown>) =>
        req<{ ok: boolean }>('PATCH', `/api/admin/vmrs/${id}`, payload),
    deleteVmr: (id: number) => req<{ ok: boolean }>('DELETE', `/api/admin/vmrs/${id}`),
    listIvrThemes: () => req<PexipIvrTheme[]>('GET', '/api/admin/ivr-themes'),
    publishBrandingIvrTheme: (payload: {
        name?: string;
        themeId?: number | null;
        backgroundJpegBase64: string;
    }) => req<PexipIvrTheme>('POST', '/api/admin/ivr-themes/publish', payload),

    queryCdrConferences: (params: { from?: string; to?: string; q?: string; limit?: number }) => {
        const qs = new URLSearchParams();
        if (params.from) qs.set('from', params.from);
        if (params.to) qs.set('to', params.to);
        if (params.q) qs.set('q', params.q);
        if (params.limit) qs.set('limit', String(params.limit));
        const str = qs.toString();
        return req<CdrConferenceRecord[]>('GET', `/api/admin/cdr/conferences${str ? `?${str}` : ''}`);
    },
    queryCdrParticipants: (params: { conferenceName?: string; from?: string; to?: string; limit?: number }) => {
        const qs = new URLSearchParams();
        if (params.conferenceName) qs.set('conferenceName', params.conferenceName);
        if (params.from) qs.set('from', params.from);
        if (params.to) qs.set('to', params.to);
        if (params.limit) qs.set('limit', String(params.limit));
        const str = qs.toString();
        return req<CdrParticipantRecord[]>('GET', `/api/admin/cdr/participants${str ? `?${str}` : ''}`);
    },

    getBranding: () => req<BrandingConfig>('GET', '/api/branding'),
    updateBranding: (
        patch: Partial<BrandingConfig> & { logoDataUrl?: string; backgroundDataUrl?: string }
    ) => req<BrandingConfig>('PATCH', '/api/branding', patch),

    getSystemConfig: () => req<SystemConfigSummary>('GET', '/api/admin/system-config'),
    runSystemPreflightCheck: () => req<SystemPreflightResult>('POST', '/api/admin/system-check', {}),
};
