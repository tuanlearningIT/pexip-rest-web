export interface PexipParticipant {
    uuid: string;
    display_name: string;
    overlay_text?: string;
    uri?: string;
    local_alias?: string;
    role: string;
    service_type?: string;
    protocol?: string;
    call_direction?: string;
    call_tag?: string;
    has_media?: boolean;
    is_audio_only_call?: string;
    layout_group?: string;
    is_muted?: string;
    is_client_muted?: boolean;
    is_video_muted?: boolean;
    is_video_call?: string;
    is_presenting?: string;
    is_streaming_conference?: boolean;
    is_on_hold?: boolean;
    can_receive_personal_mix?: boolean;
    receive_from_video_mix?: string;
    spotlight: number;
    vad?: number;
    buzz_time?: number;
    start_time?: number;
    last_spoken_time?: number;
    [key: string]: unknown;
}

export interface PexipStageItem {
    participant_uuid: string;
    stage_index: number;
    vad?: number;
}

export interface RequestedLayoutObject {
    primary_screen?: {
        chair_layout?: string;
        guest_layout?: string;
    };
    [key: string]: unknown;
}

export interface PexipLayoutEvent {
    view?: string;
    participants?: string[];
    requested_layout?: RequestedLayoutObject | string;
}

export interface SvgSlotRect {
    slot: number;
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface LayoutGeometry {
    maxSlots: number;
    rects: SvgSlotRect[];
    canvasX?: number;
    canvasY?: number;
    canvasWidth?: number;
    canvasHeight?: number;
}

export type SlotType = 'main' | 'pip';
export type SpotlightState = 'none' | 'active_main' | 'queued_pip';

export interface ActiveSlotItem {
    slot: number;
    slot_type: SlotType;
    uuid: string;
    name: string;
    address: string | null;
    protocol: string | null;
    role: string;
    reason:
        | 'pinned'
        | 'spotlight'
        | 'spotlight_queued'
        | 'active_speaker'
        | 'mcu_layout'
        | 'participant_order'
        | string;
    is_speaking: boolean;
    is_muted: boolean;
    is_video_muted: boolean;
    is_spotlighted: boolean;
    spotlight_state: SpotlightState;
    spotlight_queue_position?: number;
    is_presenting: boolean;
    hand_raised: boolean;
    start_time?: number;
}

export interface RoomSlotsSnapshot {
    room: string;
    layout: string;
    total_slots: number;
    main_slot_count: number;
    active_slots: ActiveSlotItem[];
    main_slots: ActiveSlotItem[];
    pip_slots: ActiveSlotItem[];
    empty_slots: number[];
    queued_spotlight_uuids: string[];
    layout_trigger_count?: number;
    is_same_layout?: boolean;
    last_layout_triggered_at?: string | null;
    last_layout_triggered_by?: string | null;
}

export interface OverflowParticipantItem {
    uuid: string;
    name: string;
    role: string;
    protocol: string | null;
    pinnedSlot?: number;
    is_spotlighted?: boolean;
    spotlight_queue_position?: number;
}
