import type { DialTarget, OpsParticipant } from '@contracts/cluster';
import type { PexipParticipant } from '@/types/layout';

export type FilterChip =
    | 'all'
    | 'connected'
    | 'onstage'
    | 'speaking'
    | 'unmuted'
    | 'poor'
    | 'muted'
    | 'disconnected'
    | 'selected';

export type VirtualTableRow =
    | { kind: 'live'; key: string; participant: PexipParticipant }
    | { kind: 'connecting'; key: string; row: OpsParticipant }
    | { kind: 'disconnected'; key: string; row: OpsParticipant };

export interface PinMenuState {
    room: string;
    uuid: string;
    label: string;
    left: number;
    top: number;
}

export interface ParticipantCounts {
    all: number;
    connected: number;
    onstage: number;
    speaking: number;
    unmuted: number;
    disconnected: number;
    muted: number;
    poor: number;
    selected: number;
}

export interface ParticipantQuickStats {
    filteredCount: number;
    guests: number;
    hosts: number;
    unmuted: number;
    poor: number;
    raisedHand: number;
}

export const EMPTY_OPS_PARTICIPANTS: OpsParticipant[] = [];
export const EMPTY_OPTIMISTIC_DIALING: readonly DialTarget[] = [];
export const EMPTY_UUIDS: string[] = [];
export const VIRTUAL_THRESHOLD = 50;
export const VIRTUAL_ROW_HEIGHT = 31;
export const VIRTUAL_OVERSCAN = 10;
