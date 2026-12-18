export type { PexipParticipant } from './layout';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export type EndpointGroup =
    | 'Misc'
    | 'Client Control'
    | 'Conference Control'
    | 'Participant'
    | 'Breakout'
    | 'Management Admin';

export interface ApiEndpointDef {
    group: EndpointGroup;
    method: HttpMethod;
    path: string;
    defaultBody?: string;
    description: string;
}

export interface SseEventRecord {
    id: string;
    time: string;
    event: string;
    data: unknown;
}

export interface NodeHealthResult {
    host: string;
    port: number;
    reachable: boolean;
    latencyMs?: number;
    code?: string;
    message?: string;
}

export interface TokenApiResult {
    ok: boolean;
    status: number;
    json: Record<string, unknown>;
    node: string;
}

export interface RefreshTokenResult {
    ok: boolean;
    status: number;
    token?: string;
    expires?: string;
    reason?: string;
}

export type RawPexipResponse =
    | { status: number; data: Record<string, unknown>; isJson: true }
    | { status: number; data: string; isJson: false };

export interface PexipMgmtAuth {
    mgmtNode: string;
    username: string;
    password: string;
}

export interface PexipActiveConference {
    id?: string;
    name: string;
    service_type?: string;
    tag?: string;
    is_locked?: boolean;
    is_started?: boolean;
    start_time?: string;
    resource_uri?: string;
}

export interface PexipActiveParticipantStatus {
    id?: string;
    uuid?: string;
    conference?: string;
    display_name?: string;
    role?: string;
    service_type?: string;
    protocol?: string;
}

export interface PexipConfiguredConference {
    id: number;
    name: string;
    description?: string;
    service_type?: string;
    pin?: string;
    guest_pin?: string;
    allow_guests?: boolean;
    host_view?: string;
    guest_view?: string;
    aliases?: Array<{ alias?: string; description?: string } | string>;
    resource_uri?: string;
}

export interface ClusterRoomOverview {
    key: string;
    name: string;
    primaryAlias: string;
    aliases: string[];
    serviceType: string;
    isActive: boolean;
    participantCount: number;
    isLocked: boolean;
    isRecording?: boolean;
    recordingStatus?: 'starting' | 'recording' | 'reconnecting' | 'error';
    hostPin: string;
    allowGuests?: boolean;
    mediaNodeIp?: string;
    defaultLayout?: string;
    startTime?: string;
}

export interface PexipMediaStreamStatus {
    id?: string;
    participant?: string;
    stream_type?: 'audio' | 'video' | 'presentation' | string;
    tx_bitrate?: number;
    rx_bitrate?: number;
    tx_packet_loss?: number;
    rx_packet_loss?: number;
    tx_jitter?: number;
    rx_jitter?: number;
    tx_codec?: string;
    rx_codec?: string;
    tx_resolution?: string;
    rx_resolution?: string;
    node?: string;
}

export type QosQualityLevel = 'good' | 'ok' | 'bad' | 'terrible';

export interface ParticipantQosSummary {
    uuid: string;
    quality: QosQualityLevel;
    txBitrateKbps: number;
    rxBitrateKbps: number;
    maxPacketLossPct: number;
    maxJitterMs: number;
    videoResolution: string;
    videoCodec: string;
    streamCount: number;
}

export interface ParticipantSyncState {
    status: 'idle' | 'syncing' | 'synced';
    syncCount: number;
    inFlightCount: number;
    lastSyncAt: string | null;
    lastSummary: {
        total: number;
        added: number;
        removed: number;
        updated: number;
    } | null;
}

export interface ConferenceStatusState {
    locked: boolean;
    guestsMuted: boolean;
    guestsCanPresent: boolean;
}

export interface ActivePresenterInfo {
    name: string;
    uri: string;
}

export interface SessionDisconnectNotice {
    reason: string;
    at: string;
}

export type WebRtcSignalHandler = (
    eventName: 'new_candidate' | 'call_disconnected',
    data: unknown
) => void;

export interface StageNotice {
    tone: 'info' | 'error';
    text: string;
    actionLabel?: string;
    onAction?: () => void;
}

export interface TransferringState {
    uuids: ReadonlySet<string>;
    targetAlias: string;
    targetName?: string;
}

export interface SavedDialContact {
    id: string;
    name: string;
    destination: string;
    protocol: 'sip' | 'h323' | 'rtmp' | 'mssip';
    role: 'GUEST' | 'HOST';
}

export interface MeetingPreset {
    id: string;
    name: string;
    savedAt: string;
    layout: string;
    pinnedSlotMap: Record<number, string>;
    bannerText: string;
    clockPayload: Record<string, unknown> | null;
    dialContacts: SavedDialContact[];
}

export type BatchParticipantAction =
    | 'mute'
    | 'unmute'
    | 'video_muted'
    | 'video_unmuted'
    | 'allowrxpresentation'
    | 'denyrxpresentation'
    | 'disconnect'
    | 'unlock';

export interface BatchProgressState {
    label: string;
    completed: number;
    total: number;
    failed: number;
}

export type QuickSelectMode =
    | 'all'
    | 'guests'
    | 'hosts'
    | 'unmuted'
    | 'poor'
    | 'raised_hand'
    | 'invert';

export interface RoomTabItem {
    id: string;
    roomLabel?: string;
    initialNodeAddress: string;
    initialConferenceAlias: string;
    initialDisplayName: string;
    initialPin: string;
    initialDefaultLayout?: string;
    autoConnect?: boolean;
    hidden?: boolean;
}

export interface RoomTabSummary {
    alias: string;
    label: string;
    nodeAddress: string;
    displayName: string;
    connected: boolean;
    sseConnected: boolean;
    connecting?: boolean;
    hasError?: boolean;
    role: string;
    layout: string;
    participantCount: number;
    raisedHandsCount: number;
}

export interface ConnectTimingMetrics {
    startedAt: string;
    tokenMs: number | null;
    initialDataMs: number | null;
    sseOpenMs: number | null;
    firstLayoutMs: number | null;
    mcuLayoutMs: number | null;
    lastLayoutMs: number | null;
    syncDoneMs: number | null;
}

export interface RoomWorkspaceHandle {
    disconnectAndRelease: () => Promise<void>;
    stopMonitorOnly?: () => Promise<void>;
    connectNow?: () => void;
    setExternalLog: (text: string) => void;
}

export type AdminModuleKey =
    | 'recordings'
    | 'audit'
    | 'users'
    | 'settings'
    | 'vmr'
    | 'schedule'
    | 'addressbook'
    | 'templates'
    | 'cdr'
    | 'branding'
    | 'system';
