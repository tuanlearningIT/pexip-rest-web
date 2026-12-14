export type CalendarViewMode = 'day' | 'week' | 'month' | 'year' | 'schedule' | 'fourDays';

export type RoomLifecycleStatus = 'scheduled' | 'ready' | 'live' | 'ended' | 'cancelled';

export type VmrLiveIndicator = 'live' | 'ready' | 'idle';

export type PexipDefaultLayout = string;

export type PexipSystemLocation = string;

export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly' | 'custom';

export type RecurrenceEditScope = 'this' | 'following' | 'all';

export interface RecurrenceRule {
    frequency: RecurrenceFrequency;
    interval: number;
    /** 0 = Sun ... 6 = Sat */
    byWeekDays?: number[];
    /** YYYY-MM-DD */
    until?: string;
    count?: number;
}

export interface LifecycleConfig {
    autoOpenBeforeMinutes: 0 | 5 | 10 | 15 | 30;
    autoCloseAfterMinutes: 0 | 15 | 30;
    keepOpenWhileActive: boolean;
    lobbyEnabled: boolean;
}

export interface AutoDialoutTarget {
    id: string;
    address: string;
    protocol: 'sip' | 'h323';
    displayName?: string;
}

export interface PexipVmrConfig {
    hostPin: string;
    guestPin: string;
    defaultLayout: PexipDefaultLayout;
    systemLocation: PexipSystemLocation;
    maxBandwidthKbps: number;
    autoDialoutTargets: AutoDialoutTarget[];
}

export interface VmrResource {
    id: string;
    name: string;
    alias: string;
    type: 'static' | 'dynamic_pool';
    color: string;
    liveStatus: VmrLiveIndicator;
    activeParticipants: number;
    systemLocation: PexipSystemLocation;
    defaultLayout: PexipDefaultLayout;
    maxBandwidthKbps: number;
    description?: string;
}

export interface EndpointResource {
    id: string;
    name: string;
    address: string;
    protocol: 'sip' | 'h323';
    roomLocation: string;
    color: string;
    online: boolean;
}

export interface PexipMeetingEvent {
    id: string;
    /** Set on expanded recurring occurrences */
    seriesId?: string;
    /** YYYY-MM-DD of this occurrence */
    occurrenceDate?: string;
    title: string;
    description: string;
    /** Epoch ms */
    startAt: number;
    /** Epoch ms */
    endAt: number;
    allDay: boolean;
    timezone: string;
    vmrMode: 'static' | 'dynamic';
    vmrId: string;
    vmrAlias: string;
    vmrName: string;
    endpointIds: string[];
    host: string;
    participants: string[];
    color: string;
    status: RoomLifecycleStatus;
    liveParticipantCount: number;
    lifecycle: LifecycleConfig;
    vmrConfig: PexipVmrConfig;
    recurrence: RecurrenceRule;
    /** YYYY-MM-DD keys skipped from this recurring series */
    excludedDates?: string[];
    /** Timestamp if manually opened early via Open Room Now */
    manualOpenedAt?: number;
    /** Additional minutes granted via Extend +15m */
    extendedMinutes?: number;
    cancelled?: boolean;
    /** Linked ConferenceTemplate id (optional) */
    templateId?: string;
    /** Initial layout banner message applied when meeting starts */
    bannerText?: string;
    /** Automatically start recording when room opens */
    autoRecord?: boolean;
}

export interface CalendarSettings {
    timezone: string;
    secondaryTimezone: string;
    /** 0 = Sunday, 1 = Monday */
    weekStartsOn: 0 | 1;
    use24Hour: boolean;
    defaultEarlyJoinMinutes: 0 | 5 | 10 | 15 | 30;
    bufferMinutes: 0 | 5 | 10 | 15 | 30;
    showWeekends: boolean;
    showCancelled: boolean;
}

export interface CalendarFilterState {
    searchQuery: string;
    statusFilter: RoomLifecycleStatus | 'all';
    vmrFilterId: string | 'all';
    dateFrom: string;
    dateTo: string;
    visibleVmrIds: string[];
    visibleEndpointIds: string[];
}

export interface ResourceConflict {
    resourceType: 'vmr' | 'endpoint';
    resourceId: string;
    resourceName: string;
    conflictingEventId: string;
    conflictingEventTitle: string;
    conflictingStartAt: number;
    conflictingEndAt: number;
    reason: 'direct' | 'buffer';
}

export interface OverlapSlot {
    column: number;
    totalColumns: number;
}

export interface CalendarDayCell {
    date: Date;
    dateKey: string;
    dayNumber: number;
    isCurrentMonth: boolean;
    isToday: boolean;
    isWeekend: boolean;
}
