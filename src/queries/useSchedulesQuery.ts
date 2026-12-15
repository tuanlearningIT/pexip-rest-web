import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ScheduledMeeting } from '@contracts/cluster';
import { opsApi } from '@/services';
import { queryKeys } from './queryKeys';

export function useSchedulesQuery(enabled = true) {
    return useQuery({
        queryKey: queryKeys.schedules.list(),
        queryFn: async () => {
            const list = await opsApi.listSchedules();
            return Array.isArray(list) ? list : [];
        },
        enabled,
        staleTime: 15_000,
    });
}

export function useSaveScheduleMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (
            payload: Partial<ScheduledMeeting> & {
                title: string;
                vmrAlias: string;
                startAt: number;
                endAt: number;
            }
        ) => opsApi.saveSchedule(payload),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
        },
    });
}

export function useRunScheduleNowMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.runScheduleNow(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
        },
    });
}

export function useDeleteScheduleMutation() {
    const qc = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => opsApi.deleteSchedule(id),
        onSuccess: () => {
            void qc.invalidateQueries({ queryKey: queryKeys.schedules.all });
        },
    });
}
