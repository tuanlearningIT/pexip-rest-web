import type { StateCreator } from 'zustand';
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
    Snapshot,
} from '@contracts/cluster';
import type { Permission, UserInfo, UserRole } from '@contracts/recording';
import type {
    AdminModuleKey,
    ParticipantQosSummary,
    PexipParticipant,
} from '@/types/pexip';

export type WsConnectionStatus = 'connecting' | 'connected' | 'disconnected';
export type StageViewMode = 'compact' | 'large' | 'fullscreen';
export type RightRailTab = 'live-monitor' | 'directory-templates';
export type CenterViewTab = 'stage' | 'dev-studio';
export type ParticipantFilterKey = 'all' | 'hosts' | 'guests' | 'unmuted' | 'raised_hand' | 'poor';

export interface EnvUiHints {
    nodeIp: string;
    conferenceAlias: string;
    displayName: string;
    mgmtIp: string;
    mgmtUser: string;
    fallbackNodes: readonly string[];
}

export interface RoomSessionState {
    roomId: string;
    alias: string;
    label: string;
    nodeAddress: string;
    displayName: string;
    connected: boolean;
    connecting: boolean;
    sseConnected: boolean;
    hasError: boolean;
    role: string;
    participants: PexipParticipant[];
    qosByUuid: Record<string, ParticipantQosSummary>;
    disconnectedCount: number;
    raisedHands: PexipParticipant[];
    raisedHandsCount: number;
    layout: string;
    layoutSlots: Record<number, string>;
    spotlightQueue: string[];
    stageMode: StageViewMode;
    isRecording: boolean;
    hasSlides: boolean;
    updatedAt: number;
}

export interface AuthSlice {
    booting: boolean;
    backendOnline: boolean;
    authDisabled: boolean;
    recorderEnabled: boolean;
    user: UserInfo | null;
    role: UserRole | null;
    permissions: Permission[];
    isAuthenticated: boolean;
    branding: BrandingConfig;
    settings: OpsSettings;
    envHints: EnvUiHints;
    setBooting: (booting: boolean) => void;
    setAuthBootResult: (payload: {
        backendOnline: boolean;
        authDisabled: boolean;
        recorderEnabled: boolean;
        user: UserInfo | null;
        permissions: Permission[];
        branding?: BrandingConfig;
    }) => void;
    setAuthSession: (user: UserInfo | null, permissions: Permission[]) => void;
    clearAuthSession: () => void;
    setBranding: (branding: BrandingConfig) => void;
    setSettings: (settings: OpsSettings) => void;
}

export interface ClusterSlice {
    wsStatus: WsConnectionStatus;
    wsConnected: boolean;
    platforms: Platform[];
    conferences: Conference[];
    clusterParticipants: OpsParticipant[];
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
    license: LicenseStatus;
    clusterAlerts: Alert[];
    unreadAlerts: number;
    setWsStatus: (status: WsConnectionStatus) => void;
    applyClusterSnapshot: (snapshot: Snapshot) => void;
    upsertPlatform: (platform: Platform) => void;
    upsertConference: (conference: Conference) => void;
    removeConference: (conferenceId: string) => void;
    upsertClusterParticipant: (participant: OpsParticipant) => void;
    removeClusterParticipant: (participantId: string) => void;
    applyClusterParticipantBatch: (upserts: OpsParticipant[], removes: string[]) => void;
    upsertAddressEntry: (entry: AddressEntry) => void;
    removeAddressEntry: (entryId: string) => void;
    setAddressGroups: (groups: AddressGroup[]) => void;
    setTemplates: (templates: ConferenceTemplate[]) => void;
    setRegistrations: (registrations: Registration[]) => void;
    setLicense: (license: LicenseStatus) => void;
    pushClusterAlert: (alert: Alert) => void;
    markAlertsRead: () => void;
    clearAlerts: () => void;
    resetClusterState: () => void;
}

export interface RoomTabsSlice {
    openRooms: Record<string, RoomSessionState>;
    activeRoomId: string;
    setActiveRoomId: (roomId: string) => void;
    upsertRoomSession: (roomId: string, state: Omit<RoomSessionState, 'roomId' | 'updatedAt'>) => void;
    patchRoomSession: (
        roomId: string,
        patch: Partial<Omit<RoomSessionState, 'roomId' | 'updatedAt'>>
    ) => void;
    removeRoomSession: (roomId: string) => void;
    setRoomStageMode: (roomId: string, mode: StageViewMode) => void;
    setRoomLayoutSlots: (roomId: string, slots: Record<number, string>) => void;
    setRoomSpotlightQueue: (roomId: string, queue: string[]) => void;
    clearAllRoomSessions: () => void;
}

export interface UiSlice {
    leftCollapsed: boolean;
    rightPanelOpen: boolean;
    rightPanelTab: RightRailTab;
    centerTab: CenterViewTab;
    participantFilter: ParticipantFilterKey;
    participantSearch: string;
    activeAdminModule: AdminModuleKey | null;
    showCalendar: boolean;
    showChangePassword: boolean;
    toggleLeftRail: () => void;
    setLeftCollapsed: (collapsed: boolean) => void;
    toggleRightPanel: () => void;
    setRightPanelOpen: (open: boolean) => void;
    setRightPanelTab: (tab: RightRailTab) => void;
    setCenterTab: (tab: CenterViewTab) => void;
    setParticipantFilter: (filter: ParticipantFilterKey) => void;
    setParticipantSearch: (search: string) => void;
    setActiveAdminModule: (mod: AdminModuleKey | null) => void;
    setShowCalendar: (show: boolean) => void;
    setShowChangePassword: (show: boolean) => void;
    resetTransientModals: () => void;
}

export type OpsStoreState = AuthSlice & ClusterSlice & RoomTabsSlice & UiSlice;

export type OpsSliceCreator<TSlice> = StateCreator<
    OpsStoreState,
    [['zustand/devtools', never], ['zustand/persist', unknown]],
    [],
    TSlice
>;

export interface PersistedUiPreferences {
    leftCollapsed: boolean;
    rightPanelOpen: boolean;
    rightPanelTab: RightRailTab;
    participantFilter: ParticipantFilterKey;
}
