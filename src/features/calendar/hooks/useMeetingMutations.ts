import {
    useCallback,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { pexipSchedulerApi } from '@/services/pexipSchedulerApi';
import type {
    EndpointResource,
    PexipMeetingEvent,
    RecurrenceEditScope,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import { addDays, MS_PER_MINUTE, parseDateKey, toDateKey } from '@/utils/dateGrid';
import { getErrorMessage } from '@/utils/formatters';
import { isHolidayEvent } from '@/utils/vietnamHolidays';

type MeetingDraft = Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>;

interface UseMeetingMutationsParams {
    backendOnline: boolean;
    mountedRef: MutableRefObject<boolean>;
    events: PexipMeetingEvent[];
    setEvents: Dispatch<SetStateAction<PexipMeetingEvent[]>>;
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    bufferMinutes: number;
    validateConflicts: (candidate: {
        id?: string;
        seriesId?: string;
        startAt: number;
        endAt: number;
        vmrMode: 'static' | 'dynamic';
        vmrId: string;
        endpointIds: string[];
    }) => ResourceConflict[];
    showToast: (tone: 'info' | 'error' | 'success', text: string) => void;
}

export function useMeetingMutations({
    backendOnline,
    mountedRef,
    events,
    setEvents,
    vmrs,
    endpoints,
    bufferMinutes,
    validateConflicts,
    showToast,
}: UseMeetingMutationsParams) {
    const invalidateSchedules = useCallback(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.schedules.all });
    }, []);

    const detachRecurringOccurrence = useCallback(
        (
            base: PexipMeetingEvent,
            baseId: string,
            occDate: string,
            singleDraft: MeetingDraft,
            successMessage: string,
            errorPrefix: string
        ) => {
            const nextExcluded = Array.from(new Set([...(base.excludedDates ?? []), occDate]));
            void Promise.all([
                pexipSchedulerApi.saveSchedule({ ...base, excludedDates: nextExcluded }, vmrs, endpoints, baseId),
                pexipSchedulerApi.saveSchedule(singleDraft, vmrs, endpoints),
            ])
                .then(([updatedBase, createdSingle]) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [
                        ...prev.map((e) => (e.id === baseId ? updatedBase : e)),
                        createdSingle,
                    ]);
                    invalidateSchedules();
                    showToast('success', successMessage);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `${errorPrefix}: ${getErrorMessage(err)}`);
                });
        },
        [endpoints, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const createMeeting = useCallback(
        (draft: MeetingDraft) => {
            if (!backendOnline) {
                showToast('error', 'Cần kết nối máy chủ điều hành để tạo lịch họp.');
                return;
            }
            void pexipSchedulerApi
                .saveSchedule(draft, vmrs, endpoints)
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [...prev, saved]);
                    invalidateSchedules();
                    showToast('success', `Đã đặt lịch "${saved.title}" (VMR ${saved.vmrAlias})`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Không thể lưu lịch họp: ${getErrorMessage(err)}`);
                });
        },
        [backendOnline, endpoints, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const updateMeeting = useCallback(
        (targetEvent: PexipMeetingEvent, updatedData: MeetingDraft, scope: RecurrenceEditScope = 'all') => {
            if (!backendOnline) {
                showToast('error', 'Cần kết nối máy chủ điều hành để cập nhật lịch họp.');
                return;
            }
            const seriesKey = targetEvent.seriesId ?? targetEvent.id;
            const occDate = targetEvent.occurrenceDate ?? toDateKey(new Date(targetEvent.startAt));
            const base = events.find((e) => e.id === seriesKey);

            if (!base || base.recurrence.frequency === 'none' || scope === 'all') {
                void pexipSchedulerApi
                    .saveSchedule(updatedData, vmrs, endpoints, seriesKey)
                    .then((saved) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => prev.map((e) => (e.id === seriesKey ? saved : e)));
                        invalidateSchedules();
                        showToast('success', `Đã cập nhật lịch họp "${saved.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                    });
                return;
            }

            if (scope === 'this') {
                detachRecurringOccurrence(
                    base,
                    seriesKey,
                    occDate,
                    { ...updatedData, recurrence: { frequency: 'none', interval: 1 } },
                    `Đã cập nhật lịch họp "${updatedData.title}"`,
                    'Cập nhật thất bại'
                );
                return;
            }

            const baseStartKey = toDateKey(new Date(base.startAt));
            if (occDate <= baseStartKey) {
                void Promise.all([
                    pexipSchedulerApi.deleteSchedule(seriesKey),
                    pexipSchedulerApi.saveSchedule(updatedData, vmrs, endpoints),
                ])
                    .then(([, nextSeries]) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => [...prev.filter((e) => e.id !== seriesKey), nextSeries]);
                        invalidateSchedules();
                        showToast('success', `Đã cập nhật chuỗi lịch họp "${updatedData.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                    });
                return;
            }

            const prevDayKey = toDateKey(addDays(parseDateKey(occDate), -1));
            void Promise.all([
                pexipSchedulerApi.saveSchedule(
                    { ...base, recurrence: { ...base.recurrence, until: prevDayKey } },
                    vmrs,
                    endpoints,
                    seriesKey
                ),
                pexipSchedulerApi.saveSchedule(updatedData, vmrs, endpoints),
            ])
                .then(([updatedBase, nextSeries]) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [...prev.map((e) => (e.id === seriesKey ? updatedBase : e)), nextSeries]);
                    invalidateSchedules();
                    showToast('success', `Đã cập nhật chuỗi lịch họp "${updatedData.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                });
        },
        [backendOnline, detachRecurringOccurrence, endpoints, events, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const deleteMeeting = useCallback(
        (targetEvent: PexipMeetingEvent, scope: RecurrenceEditScope = 'all') => {
            if (!backendOnline) {
                showToast('error', 'Cần kết nối máy chủ điều hành để xóa lịch họp.');
                return;
            }
            const seriesKey = targetEvent.seriesId ?? targetEvent.id;
            const occDate = targetEvent.occurrenceDate ?? toDateKey(new Date(targetEvent.startAt));
            const base = events.find((e) => e.id === seriesKey);

            if (!base || base.recurrence.frequency === 'none' || scope === 'all') {
                void pexipSchedulerApi
                    .deleteSchedule(seriesKey)
                    .then(() => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => prev.filter((e) => e.id !== seriesKey));
                        invalidateSchedules();
                        showToast('info', `Đã hủy lịch họp "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) showToast('error', `Xóa lịch thất bại: ${getErrorMessage(err)}`);
                    });
                return;
            }

            if (scope === 'this') {
                const nextExcluded = Array.from(new Set([...(base.excludedDates ?? []), occDate]));
                void pexipSchedulerApi
                    .saveSchedule({ ...base, excludedDates: nextExcluded }, vmrs, endpoints, seriesKey)
                    .then((updatedBase) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => prev.map((e) => (e.id === seriesKey ? updatedBase : e)));
                        invalidateSchedules();
                        showToast('info', `Đã bỏ buổi "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                    });
                return;
            }

            const baseStartKey = toDateKey(new Date(base.startAt));
            if (occDate <= baseStartKey) {
                void pexipSchedulerApi
                    .deleteSchedule(seriesKey)
                    .then(() => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => prev.filter((e) => e.id !== seriesKey));
                        invalidateSchedules();
                        showToast('info', `Đã xóa chuỗi lịch họp "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) showToast('error', `Xóa lịch thất bại: ${getErrorMessage(err)}`);
                    });
                return;
            }

            const prevDayKey = toDateKey(addDays(parseDateKey(occDate), -1));
            void pexipSchedulerApi
                .saveSchedule(
                    { ...base, recurrence: { ...base.recurrence, until: prevDayKey } },
                    vmrs,
                    endpoints,
                    seriesKey
                )
                .then((updatedBase) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => prev.map((e) => (e.id === seriesKey ? updatedBase : e)));
                    invalidateSchedules();
                    showToast('info', `Đã dừng chuỗi "${targetEvent.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                });
        },
        [backendOnline, endpoints, events, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const moveOrResizeMeeting = useCallback(
        (ev: PexipMeetingEvent, nextStartAt: number, nextEndAt: number): boolean => {
            if (nextEndAt <= nextStartAt) return false;
            const conflicts = validateConflicts({
                id: ev.id,
                seriesId: ev.seriesId,
                startAt: nextStartAt,
                endAt: nextEndAt,
                vmrMode: ev.vmrMode,
                vmrId: ev.vmrId,
                endpointIds: ev.endpointIds,
            });
            if (conflicts.length > 0) {
                const first = conflicts[0];
                showToast(
                    'error',
                    `Xung đột ${first.resourceName} với "${first.conflictingEventTitle}"${
                        first.reason === 'buffer' ? ` (kể cả đệm ${bufferMinutes}p)` : ''
                    }.`
                );
                return false;
            }

            const baseId = ev.seriesId ?? ev.id;
            const base = events.find((e) => e.id === baseId);
            if (!base) return false;

            if (ev.seriesId && ev.occurrenceDate && base.recurrence.frequency !== 'none') {
                detachRecurringOccurrence(
                    base,
                    baseId,
                    ev.occurrenceDate,
                    {
                        ...ev,
                        seriesId: undefined,
                        occurrenceDate: undefined,
                        startAt: nextStartAt,
                        endAt: nextEndAt,
                        recurrence: { frequency: 'none', interval: 1 },
                    },
                    `Đã dời lịch "${ev.title}"`,
                    'Dời lịch thất bại'
                );
                return true;
            }

            void pexipSchedulerApi
                .saveSchedule({ ...base, startAt: nextStartAt, endAt: nextEndAt }, vmrs, endpoints, baseId)
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => prev.map((e) => (e.id === baseId ? saved : e)));
                    invalidateSchedules();
                    showToast('success', `Đã dời lịch "${ev.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Dời lịch thất bại: ${getErrorMessage(err)}`);
                });
            return true;
        },
        [bufferMinutes, detachRecurringOccurrence, endpoints, events, invalidateSchedules, mountedRef, setEvents, showToast, validateConflicts, vmrs]
    );

    const openRoomNow = useCallback(
        (ev: PexipMeetingEvent) => {
            const baseId = ev.seriesId ?? ev.id;
            void pexipSchedulerApi
                .runScheduleNow(baseId)
                .then(() => {
                    if (!mountedRef.current) return;
                    const now = Date.now();
                    setEvents((prev) =>
                        prev.map((e) => (e.id === baseId ? { ...e, manualOpenedAt: now, status: 'ready' } : e))
                    );
                    invalidateSchedules();
                    showToast('success', `Đã kích hoạt mở phòng VMR ${ev.vmrAlias}`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Không thể mở phòng ngay: ${getErrorMessage(err)}`);
                });
        },
        [invalidateSchedules, mountedRef, setEvents, showToast]
    );

    const extendMeeting = useCallback(
        (ev: PexipMeetingEvent, minutes = 15) => {
            const baseId = ev.seriesId ?? ev.id;
            const base = events.find((e) => e.id === baseId);
            if (!base) return;

            if (ev.seriesId && ev.occurrenceDate && base.recurrence.frequency !== 'none') {
                detachRecurringOccurrence(
                    base,
                    baseId,
                    ev.occurrenceDate,
                    {
                        ...ev,
                        seriesId: undefined,
                        occurrenceDate: undefined,
                        endAt: ev.endAt + minutes * MS_PER_MINUTE,
                        extendedMinutes: (ev.extendedMinutes ?? 0) + minutes,
                        recurrence: { frequency: 'none', interval: 1 },
                    },
                    `Đã gia hạn +${minutes} phút cho "${ev.title}"`,
                    'Gia hạn thất bại'
                );
                return;
            }

            const nextEnd = base.endAt + minutes * MS_PER_MINUTE;
            void pexipSchedulerApi
                .saveSchedule(
                    { ...base, endAt: nextEnd, extendedMinutes: (base.extendedMinutes ?? 0) + minutes },
                    vmrs,
                    endpoints,
                    baseId
                )
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => prev.map((e) => (e.id === baseId ? saved : e)));
                    invalidateSchedules();
                    showToast('success', `Đã gia hạn +${minutes} phút cho "${ev.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Gia hạn thất bại: ${getErrorMessage(err)}`);
                });
        },
        [detachRecurringOccurrence, endpoints, events, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const duplicateMeeting = useCallback(
        (ev: PexipMeetingEvent) => {
            const dur = Math.max(30 * MS_PER_MINUTE, ev.endAt - ev.startAt);
            const nextStart = ev.startAt + 86_400_000;
            const draft: MeetingDraft = {
                ...ev,
                seriesId: undefined,
                occurrenceDate: undefined,
                title: `${ev.title} (Bản sao)`,
                startAt: nextStart,
                endAt: nextStart + dur,
                recurrence: { frequency: 'none', interval: 1 },
                excludedDates: undefined,
                manualOpenedAt: undefined,
                extendedMinutes: undefined,
                cancelled: false,
            };
            void pexipSchedulerApi
                .saveSchedule(draft, vmrs, endpoints)
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [...prev, saved]);
                    invalidateSchedules();
                    showToast('success', `Đã nhân bản cuộc họp sang ngày hôm sau`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) showToast('error', `Nhân bản thất bại: ${getErrorMessage(err)}`);
                });
        },
        [endpoints, invalidateSchedules, mountedRef, setEvents, showToast, vmrs]
    );

    const updateMeetingColor = useCallback(
        (ev: PexipMeetingEvent, color: string) => {
            if (isHolidayEvent(ev)) return;
            const baseId = ev.seriesId ?? ev.id;
            pexipSchedulerApi.updateEventColor(baseId, color);
            setEvents((prev) => prev.map((item) => (item.id === baseId ? { ...item, color } : item)));
            const base = events.find((item) => item.id === baseId);
            if (backendOnline && base) {
                void pexipSchedulerApi
                    .saveSchedule({ ...base, color }, vmrs, endpoints, baseId)
                    .then(() => invalidateSchedules())
                    .catch(() => {});
            }
        },
        [backendOnline, endpoints, events, invalidateSchedules, setEvents, vmrs]
    );

    return {
        createMeeting,
        updateMeeting,
        deleteMeeting,
        moveOrResizeMeeting,
        openRoomNow,
        extendMeeting,
        duplicateMeeting,
        updateMeetingColor,
    };
}
