import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BrandingConfig } from '@contracts/cluster';
import type { UserRole } from '@contracts/recording';
import { opsApi } from '@/services';
import {
    queryKeys,
    type AuditQueryParams,
    type CdrConferencesParams,
    type CdrParticipantsParams,
} from './queryKeys';

export function useAuditQuery(params: AuditQueryParams, enabled = true) {
    return useQuery({
        queryKey: queryKeys.audit.list(params),
        queryFn: () => opsApi.queryAudit(params),
        enabled,
        staleTime: 15_000,
    });
}

export function useCdrConferencesQuery(params: CdrConferencesParams, enabled = true) {
    return useQuery({
        queryKey: queryKeys.cdr.conferences(params),
        queryFn: async () => {
            const list = await opsApi.queryCdrConferences(params);
            return Array.isArray(list) ? list : [];
        },
        enabled,
        staleTime: 25_000,
    });
}

export function useCdrParticipantsQuery(params: CdrParticipantsParams, enabled = true) {
    return useQuery({
        queryKey: queryKeys.cdr.participants(params),
        queryFn: async () => {
            const list = await opsApi.queryCdrParticipants(params);
            return Array.isArray(list) ? list : [];
        },
        enabled: enabled && Boolean(params.conferenceName),
        staleTime: 25_000,
    });
}

export function useUsersQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.users.list(),
        queryFn: async () => {
            const list = await opsApi.listUsers();
            return Array.isArray(list) ? list : [];
        },
        enabled,
        staleTime: 20_000,
    });
}

export function useCreateUserMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (payload: {
            username: string;
            displayName: string;
            role: UserRole;
            password: string;
        }) => opsApi.createUser(payload),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.users.all });
        },
    });
}

export function useUpdateUserMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            id,
            patch,
        }: {
            id: string;
            patch: { displayName?: string; role?: UserRole; disabled?: boolean; password?: string };
        }) => opsApi.updateUser(id, patch),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.users.all });
        },
    });
}

export function useDeleteUserMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteUser(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.users.all });
        },
    });
}

export function useBrandingQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.branding.detail(),
        queryFn: () => opsApi.getBranding(),
        enabled,
        staleTime: 30_000,
    });
}

export function useUpdateBrandingMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (
            patch: Partial<BrandingConfig> & { logoDataUrl?: string; backgroundDataUrl?: string }
        ) => opsApi.updateBranding(patch),
        onSuccess: (updated) => {
            qc.setQueryData(queryKeys.branding.detail(), updated);
            void qc.invalidateQueries({ queryKey: queryKeys.branding.all });
        },
    });
}

export function usePublishBrandingIvrThemeMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (payload: {
            name?: string;
            themeId?: number | null;
            backgroundJpegBase64: string;
        }) => opsApi.publishBrandingIvrTheme(payload),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.vmrs.ivrThemes() });
            void qc.invalidateQueries({ queryKey: queryKeys.branding.all });
        },
    });
}

export function useSystemConfigQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.system.config(),
        queryFn: () => opsApi.getSystemConfig(),
        enabled,
        staleTime: 30_000,
    });
}

export function useRunSystemPreflightMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: () => opsApi.runSystemPreflightCheck(),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.system.all });
        },
    });
}
