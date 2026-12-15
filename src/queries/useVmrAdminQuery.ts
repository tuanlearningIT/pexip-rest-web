import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AddressEntry, AddressGroup, ConferenceTemplate } from '@contracts/cluster';
import { opsApi } from '@/services';
import { queryKeys } from './queryKeys';

export function useVmrsQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.vmrs.list(),
        queryFn: async () => {
            const list = await opsApi.listVmrs();
            return Array.isArray(list) ? list : [];
        },
        enabled,
        staleTime: 25_000,
    });
}

export function useIvrThemesQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.vmrs.ivrThemes(),
        queryFn: async () => {
            try {
                const list = await opsApi.listIvrThemes();
                return Array.isArray(list) ? list : [];
            } catch {
                return [];
            }
        },
        enabled,
        staleTime: 60_000,
    });
}

export function useCreateVmrMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (payload: Record<string, unknown>) => opsApi.createVmr(payload),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.vmrs.all });
        },
    });
}

export function useUpdateVmrMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({ id, payload }: { id: number; payload: Record<string, unknown> }) =>
            opsApi.updateVmr(id, payload),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.vmrs.all });
        },
    });
}

export function useDeleteVmrMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: number) => opsApi.deleteVmr(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.vmrs.all });
        },
    });
}

export function useSaveAddressGroupMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (group: Partial<AddressGroup> & { name: string }) =>
            opsApi.saveAddressGroup(group),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
        },
    });
}

export function useDeleteAddressGroupMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteAddressGroup(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
        },
    });
}

export function useSaveAddressEntryMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (entry: Partial<AddressEntry> & { name: string; alias: string }) =>
            opsApi.saveAddressEntry(entry),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
        },
    });
}

export function useDeleteAddressEntryMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteAddressEntry(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.directory.all });
        },
    });
}

export function useTemplatesQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.templates.list(),
        queryFn: async () => {
            const list = await opsApi.listTemplates();
            return Array.isArray(list) ? list : [];
        },
        enabled,
        staleTime: 25_000,
    });
}

export function useSaveTemplateMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (template: Partial<ConferenceTemplate> & { name: string; vmrAlias: string }) =>
            opsApi.saveTemplate(template),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.templates.all });
        },
    });
}

export function useDeleteTemplateMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteTemplate(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.templates.all });
        },
    });
}

export function useStartTemplateMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.startTemplate(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.templates.all });
        },
    });
}
