// Hợp đồng dữ liệu cụm, trạng thái cuộc họp, danh bạ, lịch họp, VMR, CDR và branding
// dùng chung giữa Frontend (src/) và Backend (server/).

import type { LiveCue, LiveTranscriptStatus } from './recording.ts';

export type Protocol = 'sip' | 'h323' | 'webrtc' | 'rtmp' | 'mssip' | 'auto';
export type Role = 'chair' | 'guest';

/** 'disconnected' / 'failed': dòng được giữ lại trong bảng (Reconnect) đến hết thời gian cấu hình. */
export type CallState = 'connecting' | 'connected' | 'waiting' | 'disconnected' | 'failed';

export interface ConferencingNode {
    id: string;
    name: string;
    ip?: string;
    location: string;
    role: 'transcoding' | 'proxying';
    mediaLoad: number; // 0-100 (%)
    maintenance: boolean;
}

export interface Platform {
    id: string;
    name: string;
    managementNode: string;
    version: string;
    connected: boolean;
    nodes: ConferencingNode[];
}

export interface ConferenceRecordingState {
    /** Id phiên ghi = id bản ghi trên recorder (chế độ recorder). */
    sessionId: string;
    /** Participant của recorder/Wowza trong cuộc họp (rỗng khi đang gọi lại). */
    participantId: string;
    startedAt: number;
    startedBy: string | null;
    /** starting: đang gọi recorder; recording: đã có hình; reconnecting: rớt, đang gọi lại. */
    status: 'starting' | 'recording' | 'reconnecting' | 'error';
    mode: 'recorder' | 'wowza';
    streamName?: string;
    hasSlides?: boolean;
}

export interface Conference {
    id: string;
    platformId: string;
    name: string;
    alias: string;
    serviceType: 'conference' | 'lecture' | 'gateway';
    startTime: number; // epoch ms
    locked: boolean;
    guestsMuted: boolean;
    layout: string;
    pins: (string | null)[];
    recording: ConferenceRecordingState | null;
    tag?: string;
}

export interface OpsParticipant {
    id: string; // participant_uuid của Pexip
    conferenceId: string;
    displayName: string;
    alias: string;
    protocol: Protocol;
    role: Role;
    state: CallState;
    direction: 'in' | 'out';
    audioMuted: boolean;
    videoMuted: boolean;
    presenting: boolean;
    isStreaming: boolean;
    connectTime: number;
    rxBitrate: number;
    txBitrate: number;
    packetLoss: number; // %
    vendor: string;
    node: string;
    endedAt?: number;
    failReason?: string;
    dtmf?: string;
    isControlSession?: boolean;
    conferenceAlias?: string;
}

export interface AddressEntry {
    id: string;
    groupId: string | null;
    name: string;
    alias: string;
    protocol: Protocol;
    defaultRole: Role;
    source: 'ldap' | 'local' | 'guest' | 'pexip';
    lastInvited?: number;
    dtmf?: string;
}

export interface AddressGroup {
    id: string;
    name: string;
}

export interface OpsSettings {
    /** Giữ dòng điểm đã ngắt/rớt bao nhiêu phút; 0 = đến khi cuộc họp kết thúc. */
    retentionMinutes: number;
}

export interface BrandingConfig {
    appName: string;
    orgName: string;
    subtitle: string;
    accentColor: string;
    logoUrl: string; // URL tương đối /api/branding/logo hoặc data URI / rỗng
    backgroundUrl?: string; // URL tương đối /api/branding/logo/background.* hoặc http(s) / rỗng
    defaultIvrThemeId?: number | null;
}

export interface ConferenceTemplate {
    id: string;
    name: string;
    vmrAlias: string;
    layout: string;
    pinnedSlotMap?: Record<number, string>;
    bannerText?: string;
    clockPayload?: Record<string, unknown> | null;
    participantIds: string[]; // AddressEntry ids
    record: boolean;
    updatedAt?: number;
}

export interface Alert {
    id: string;
    time: number;
    level: 'info' | 'warning' | 'error';
    text: string;
    conferenceId?: string;
    participantId?: string;
}

export interface LicenseStatus {
    portsTotal: number;
    portsUsed: number;
    audioTotal: number;
    audioUsed: number;
}

export interface Registration {
    alias: string;
    protocol: 'sip' | 'h323' | 'webrtc';
    displayName: string;
    remoteAddress: string;
    node: string;
}

export interface DialTarget {
    alias: string;
    protocol: Protocol;
    displayName: string;
    role: Role;
    source?: 'ip' | 'alias' | 'registered' | 'addressbook';
    callType?: 'video' | 'audio';
    dtmf?: string;
}

export interface MonitorTicket {
    clientApiBase: string;
    nodeIp: string;
    conferenceAlias: string;
    pin: string | null;
    displayName: string;
    callTag: string;
}

export type ScheduledMeetingStatus = 'scheduled' | 'active' | 'completed' | 'cancelled' | 'error';

export type ScheduledRecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly' | 'custom';

export interface ScheduledRecurrenceRule {
    frequency: ScheduledRecurrenceFrequency;
    interval: number;
    byWeekDays?: number[];
    until?: string;
    count?: number;
}

export interface ScheduledLifecycleConfig {
    autoOpenBeforeMinutes: 0 | 5 | 10 | 15 | 30;
    autoCloseAfterMinutes: 0 | 15 | 30;
    keepOpenWhileActive: boolean;
    lobbyEnabled: boolean;
}

export interface ScheduledMeeting {
    id: string;
    title: string;
    description: string;
    vmrAlias: string;
    autoCreateVmr: boolean;
    hostPin?: string;
    guestPin?: string;
    startAt: number; // epoch ms
    endAt: number; // epoch ms
    layout: string;
    bannerText?: string;
    templateId?: string;
    inviteTargets: DialTarget[];
    autoRecord: boolean;
    autoEnd: boolean;
    status: ScheduledMeetingStatus;
    createdBy: string;
    createdAt: number;
    lastError?: string;
    startedAtActual?: number;
    endedAtActual?: number;
    allDay?: boolean;
    timezone?: string;
    vmrMode?: 'static' | 'dynamic';
    vmrId?: string;
    vmrName?: string;
    endpointIds?: string[];
    participants?: string[];
    color?: string;
    lifecycle?: ScheduledLifecycleConfig;
    recurrence?: ScheduledRecurrenceRule;
    excludedDates?: string[];
    extendedMinutes?: number;
    manualOpenedAt?: number;
    seriesId?: string;
    systemLocation?: string;
    maxBandwidthKbps?: number;
    lastRunDateKey?: string;
}

export interface VmrConfigItem {
    id: number;
    name: string;
    description: string;
    service_type: string;
    aliases: string[];
    pin: string;
    guest_pin: string;
    allow_guests: boolean;
    host_view: string;
    guest_view: string;
    enable_chat: string;
    max_callrate_in: number | null;
    max_callrate_out: number | null;
    ivr_theme: string | null;
    tag: string;
}

export interface PexipIvrTheme {
    id: number;
    name: string;
    uuid?: string;
}

export interface PexipCustomLayoutSlot {
    start_x: number;
    start_y: number;
    width: number;
    is_speaker_slot?: boolean;
}

export interface PexipCustomLayoutMode {
    grid_size: [number, number];
    constraints: { min_slots: number; max_slots: number };
    slot_padding?: number;
    slots: PexipCustomLayoutSlot[];
}

export interface PexipCustomLayoutDefinition {
    name: string;
    modes: PexipCustomLayoutMode[];
    themeName?: string;
}

export interface CustomLayoutsSyncResponse {
    layouts: PexipCustomLayoutDefinition[];
    syncedAt: number;
    source: 'disk' | 'cache';
    themeCount: number;
    warnings?: string[];
}

export interface CdrConferenceRecord {
    id: string;
    name: string;
    service_type: string;
    start_time: string;
    end_time: string;
    duration: number;
    participant_count: number;
    tag?: string;
}

export interface CdrParticipantRecord {
    id: string;
    conference_name: string;
    display_name: string;
    remote_alias: string;
    protocol: string;
    role: string;
    call_direction: string;
    start_time: string;
    end_time: string;
    duration: number;
    disconnect_reason: string;
    system_location: string;
    media_node: string;
}

export interface Snapshot {
    platforms: Platform[];
    conferences: Conference[];
    participants: OpsParticipant[];
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
    settings: OpsSettings;
    branding: BrandingConfig;
    license: LicenseStatus;
}

export type ServerEvent =
    | { type: 'snapshot'; data: Snapshot }
    | { type: 'conference_upsert'; conference: Conference }
    | { type: 'conference_remove'; id: string }
    | { type: 'participant_upsert'; participant: OpsParticipant }
    | { type: 'participant_remove'; id: string }
    | { type: 'participant_batch'; upserts: OpsParticipant[]; removes: string[] }
    | { type: 'platform_upsert'; platform: Platform }
    | { type: 'address_upsert'; entry: AddressEntry }
    | { type: 'address_remove'; id: string }
    | { type: 'address_groups'; groups: AddressGroup[] }
    | { type: 'templates'; templates: ConferenceTemplate[] }
    | { type: 'registrations'; registrations: Registration[] }
    | { type: 'settings'; settings: OpsSettings }
    | { type: 'branding'; branding: BrandingConfig }
    | { type: 'license'; license: LicenseStatus }
    | { type: 'alert'; alert: Alert }
    | { type: 'connection'; connected: boolean }
    /** Câu transcript trực tiếp (chỉ khi cuộc họp đang được recorder ghi). */
    | { type: 'live_transcript'; conferenceId: string; sessionId: string; cue: LiveCue; serverSkewMs: number }
    | { type: 'live_transcript_status'; conferenceId: string; sessionId: string; status: LiveTranscriptStatus }
    /** Trạng thái phụ đề trên layout cuộc họp (do người vận hành bật/tắt). */
    | { type: 'live_caption_state'; conferenceId: string; state: LiveCaptionState }
    /** Nhịp tim ứng dụng để client phát hiện kết nối WS treo (half-open). */
    | { type: 'ping'; ts?: number };

/** Tùy chọn hiện transcript trực tiếp lên layout cuộc họp (qua banner thông báo của Pexip). */
export interface LiveCaptionOptions {
    /** Giữ câu trên màn hình bao lâu sau khi hết lời (giây); 0 = giữ tới câu tiếp theo. */
    holdSeconds: number;
    /** Số ký tự tối đa mỗi lần hiện; câu dài được chia thành nhiều phần hiện lần lượt. */
    maxChars: number;
    /** Chữ đứng trước phụ đề, vd "Phụ đề: " (có thể để trống). */
    prefix: string;
    /** Tự động gắn tên người đang nói phía trước câu phụ đề (vd "tun: ..."). */
    showSpeaker?: boolean;
    /** Khi tắt phụ đề: trả lại banner cũ (true) hay để trống (false). */
    restoreBanner: boolean;
}

export interface LiveCaptionState {
    enabled: boolean;
    options: LiveCaptionOptions;
    /** Người bật / thời điểm bật. */
    by?: string;
    since?: number;
    /** Dòng đang hiện trên layout (rỗng = không hiện). */
    showing?: string;
    /** Lỗi gần nhất khi gửi lên Pexip. */
    error?: string;
}

export const DEFAULT_LIVE_CAPTION_OPTIONS: LiveCaptionOptions = {
    holdSeconds: 6,
    maxChars: 110,
    prefix: '',
    showSpeaker: true,
    restoreBanner: true,
};

/** Lịch sử transcript trực tiếp của một cuộc họp (để màn hình mở sau vẫn thấy các câu trước). */
export interface LiveTranscriptSnapshot {
    conferenceId: string;
    sessionId: string | null;
    status: LiveTranscriptStatus;
    cues: LiveCue[];
    /** Chênh lệch đồng hồ recorder → backend (ms), cộng vào cue.at để ra giờ backend. */
    serverSkewMs: number;
    captions: LiveCaptionState;
}

export interface SystemConfigAdvisory {
    id: string;
    level: 'info' | 'warning' | 'error';
    title: string;
    detail: string;
}

export interface SystemConfigSummary {
    generatedAt: number;
    network: {
        host: string;
        port: number;
        backendPortEnv: string | null;
        portsAligned: boolean;
        trustProxy: boolean;
        allowedOriginsCount: number;
    };
    pexip: {
        host: string;
        scheme: 'https' | 'http';
        name: string;
        authMode: 'basic' | 'oauth2';
        username: string;
        credentialsConfigured: boolean;
        verifyTls: boolean;
        caFileConfigured: boolean;
        nodeTlsMax: 'TLSv1.2' | 'TLSv1.3';
        nodeHttpClient: 'auto' | 'curl' | 'node';
        pollMs: number;
        fallbackNodes: string[];
        eventSinkAutoSync: boolean;
        eventSinkAuthConfigured: boolean;
    };
    recorder: {
        enabled: boolean;
        url: string;
        port: number;
        tokenConfigured: boolean;
        tokenLength: number;
        maxRedials: number;
        maxMinutes: number;
        wowzaEnabled: boolean;
    };
    securityAndAi: {
        authDisabled: boolean;
        cookieSecure: boolean;
        sessionIdleHours: number;
        allowExternalAi: boolean;
        transcribeEngine: string;
        transcribeLanguage: string;
        liveTranscribe: string;
        summaryProvider: string;
        summaryModel: string;
    };
    advisories: SystemConfigAdvisory[];
}

export interface SystemPreflightCheckItem {
    id: string;
    label: string;
    status: 'ok' | 'warning' | 'error' | 'skipped';
    detail: string;
    latencyMs?: number;
}

export interface SystemPreflightResult {
    checkedAt: number;
    items: SystemPreflightCheckItem[];
}

