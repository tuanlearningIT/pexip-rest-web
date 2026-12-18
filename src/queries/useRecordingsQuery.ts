import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RecordingInfo, RecordingSearchMode } from '@contracts/recording';
import { opsApi } from '@/services';
import { safeTrim } from '@/utils/formatters';
import { queryKeys } from './queryKeys';

export function useRecordingsListQuery(options?: {
    enabled?: boolean;
    refetchInterval?: number | false | ((items: RecordingInfo[] | undefined) => number | false);
}) {
    return useQuery({
        queryKey: queryKeys.recordings.list(),
        queryFn: async () => {
            const list = await opsApi.listRecordings();
            return Array.isArray(list) ? list : [];
        },
        enabled: options?.enabled ?? true,
        refetchInterval: (query) => {
            if (typeof options?.refetchInterval === 'function') {
                return options.refetchInterval(query.state.data);
            }
            return options?.refetchInterval ?? false;
        },
    });
}

export function useRecordingHealthQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.recordings.health(),
        queryFn: async () => {
            try {
                return await opsApi.getRecordingHealth();
            } catch {
                return null;
            }
        },
        enabled,
        staleTime: 30_000,
    });
}

export function useRecordingSearchQuery(
    query: string,
    mode: RecordingSearchMode,
    enabled = true
) {
    const trimmed = safeTrim(query);
    return useQuery({
        queryKey: queryKeys.recordings.search(trimmed, mode),
        queryFn: () => opsApi.searchRecordings(trimmed, mode),
        enabled: enabled && mode !== 'title' && trimmed.length > 0,
        staleTime: 15_000,
    });
}

export function useRecordingTranscriptQuery(
    id: string | null,
    enabled = true,
    revision?: string | number
) {
    return useQuery({
        queryKey: queryKeys.recordings.transcript(id ?? '', revision),
        queryFn: () => opsApi.getTranscript(id!),
        enabled: Boolean(id) && enabled,
        staleTime: 30_000,
    });
}

export function useUpdateRecordingMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: ({
            id,
            patch,
        }: {
            id: string;
            patch: { title?: string; description?: string };
        }) => opsApi.updateRecording(id, patch),
        onSuccess: (updated) => {
            qc.setQueryData<RecordingInfo[]>(queryKeys.recordings.list(), (prev) =>
                prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev
            );
            void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
        },
    });
}

export function useDeleteRecordingMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteRecording(id),
        onSuccess: (_res, deletedId) => {
            qc.setQueryData<RecordingInfo[]>(queryKeys.recordings.list(), (prev) =>
                prev ? prev.filter((r) => r.id !== deletedId) : prev
            );
            void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
        },
    });
}

export function useTranscribeRecordingMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.transcribeRecording(id),
        onSuccess: (updated) => {
            qc.setQueryData<RecordingInfo[]>(queryKeys.recordings.list(), (prev) =>
                prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev
            );
            void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
        },
    });
}

export function useSummarizeRecordingMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.summarizeRecording(id),
        onSuccess: (updated) => {
            qc.setQueryData<RecordingInfo[]>(queryKeys.recordings.list(), (prev) =>
                prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev
            );
            void qc.invalidateQueries({ queryKey: queryKeys.recordings.all });
        },
    });
}
