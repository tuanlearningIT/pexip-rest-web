import type { RecordingSearchMode } from '@contracts/recording';
import { safeTrim } from '@/utils/formatters';

export interface AuditQueryParams {
    from?: number;
    to?: number;
    user?: string;
    q?: string;
    limit?: number;
}

export interface CdrConferencesParams {
    from?: string;
    to?: string;
    q?: string;
    limit?: number;
}

export interface CdrParticipantsParams {
    conferenceName?: string;
    from?: string;
    to?: string;
    limit?: number;
}

/**
 * Chuẩn hóa Query Keys Factory theo từng miền dữ liệu REST của Pexip Ops Console.
 */
export const queryKeys = {
    recordings: {
        all: ['recordings'] as const,
        list: () => [...queryKeys.recordings.all, 'list'] as const,
        health: () => [...queryKeys.recordings.all, 'health'] as const,
        search: (q: string, mode: RecordingSearchMode) =>
            [...queryKeys.recordings.all, 'search', mode, safeTrim(q)] as const,
        transcript: (id: string, revision?: string | number) =>
            [...queryKeys.recordings.all, 'transcript', id, revision ?? 'latest'] as const,
    },
    schedules: {
        all: ['schedules'] as const,
        list: () => [...queryKeys.schedules.all, 'list'] as const,
    },
    vmrs: {
        all: ['vmrs'] as const,
        list: () => [...queryKeys.vmrs.all, 'list'] as const,
        ivrThemes: () => [...queryKeys.vmrs.all, 'ivr-themes'] as const,
    },
    directory: {
        all: ['directory'] as const,
        groups: () => [...queryKeys.directory.all, 'groups'] as const,
        entries: () => [...queryKeys.directory.all, 'entries'] as const,
    },
    templates: {
        all: ['templates'] as const,
        list: () => [...queryKeys.templates.all, 'list'] as const,
    },
    audit: {
        all: ['audit'] as const,
        list: (params: AuditQueryParams) => [...queryKeys.audit.all, 'list', params] as const,
    },
    cdr: {
        all: ['cdr'] as const,
        conferences: (params: CdrConferencesParams) =>
            [...queryKeys.cdr.all, 'conferences', params] as const,
        participants: (params: CdrParticipantsParams) =>
            [...queryKeys.cdr.all, 'participants', params] as const,
    },
    users: {
        all: ['users'] as const,
        list: () => [...queryKeys.users.all, 'list'] as const,
    },
    branding: {
        all: ['branding'] as const,
        detail: () => [...queryKeys.branding.all, 'detail'] as const,
    },
    system: {
        all: ['system'] as const,
        config: () => [...queryKeys.system.all, 'config'] as const,
    },
} as const;
