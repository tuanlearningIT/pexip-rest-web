import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOpsAuth, useOpsDirectory } from '@/context/OpsBackendContext';
import { opsApi } from '@/services/opsApi';
import {
    computeLiveRoomStatus,
    extractCoreAlias,
    INITIAL_ENDPOINT_RESOURCES,
    INITIAL_VMR_RESOURCES,
    pexipSchedulerApi,
} from '@/services/pexipSchedulerApi';
import type {
    CalendarFilterState,
    CalendarSettings,
    EndpointResource,
    PexipMeetingEvent,
    RecurrenceEditScope,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import { checkResourceConflicts } from '@/utils/conflictChecker';
import { addDays, MS_PER_MINUTE, parseDateKey, toDateKey } from '@/utils/dateGrid';
import { getErrorMessage } from '@/utils/formatters';
import { expandEventsInRange } from '@/utils/recurrence';
import { buildVietnamHolidaysInRange, isHolidayEvent } from '@/utils/vietnamHolidays';

export function usePexipMeetings(rangeStartMs: number, rangeEndMs: number) {
    const { backendOnline } = useOpsAuth();
    const { addressEntries } = useOpsDirectory();

    const [events, setEvents] = useState<PexipMeetingEvent[]>([]);
    const [vmrs, setVmrs] = useState<VmrResource[]>(INITIAL_VMR_RESOURCES);
    const [endpoints, setEndpoints] = useState<EndpointResource[]>(INITIAL_ENDPOINT_RESOURCES);
    const [systemLocations, setSystemLocations] = useState<string[]>(['Default']);
    const [settings, setSettingsState] = useState<CalendarSettings>(() => pexipSchedulerApi.loadSettings());
    const [nowMs, setNowMs] = useState<number>(() => Date.now());
    const [showHolidays, setShowHolidays] = useState<boolean>(true);
    const [toast, setToast] = useState<{ tone: 'info' | 'error' | 'success'; text: string } | null>(null);
    const mountedRef = useRef(true);
    const settingsRef = useRef<CalendarSettings>(settings);
    const initializedVmrFiltersRef = useRef(false);
    const initializedEpFiltersRef = useRef(false);
    const knownVmrIdsRef = useRef<Set<string>>(new Set());
    const knownEpIdsRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        settingsRef.current = settings;
    }, [settings]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const [filters, setFilters] = useState<CalendarFilterState>({
        searchQuery: '',
        statusFilter: 'all',
        vmrFilterId: 'all',
        dateFrom: '',
        dateTo: '',
        visibleVmrIds: INITIAL_VMR_RESOURCES.map((v) => v.id),
        visibleEndpointIds: [],
    });

    const showToast = useCallback((tone: 'info' | 'error' | 'success', text: string) => {
        setToast({ tone, text });
    }, []);

    useEffect(() => {
        if (!toast) return;
        const t = window.setTimeout(() => setToast(null), 4000);
        return () => window.clearTimeout(t);
    }, [toast]);

    // Load real schedules, VMRs, and endpoints from backend
    useEffect(() => {
        let alive = true;
        void pexipSchedulerApi
            .loadSnapshot({ backendOnline, addressEntries, clusterRooms: [] })
            .then((snap) => {
                if (!alive) return;
                setEvents(snap.events);
                setVmrs(snap.vmrs);
                setEndpoints(snap.endpoints);
                setSystemLocations(snap.systemLocations);

                const nextVmrIds = snap.vmrs.map((v) => v.id);
                const nextEpIds = snap.endpoints.map((e) => e.id);
                const nextVmrSet = new Set(nextVmrIds);
                const nextEpSet = new Set(nextEpIds);

                setFilters((prev) => {
                    let visibleVmrIds: string[];
                    if (!initializedVmrFiltersRef.current) {
                        visibleVmrIds = nextVmrIds;
                        initializedVmrFiltersRef.current = true;
                    } else {
                        const retained = prev.visibleVmrIds.filter((id) => nextVmrSet.has(id));
                        const newlyAdded = nextVmrIds.filter((id) => !knownVmrIdsRef.current.has(id));
                        visibleVmrIds = Array.from(new Set([...retained, ...newlyAdded]));
                    }

                    let visibleEndpointIds: string[];
                    if (!initializedEpFiltersRef.current && nextEpIds.length > 0) {
                        visibleEndpointIds = nextEpIds;
                        initializedEpFiltersRef.current = true;
                    } else {
                        const retained = prev.visibleEndpointIds.filter((id) => nextEpSet.has(id));
                        const newlyAdded = nextEpIds.filter((id) => !knownEpIdsRef.current.has(id));
                        visibleEndpointIds = Array.from(new Set([...retained, ...newlyAdded]));
                    }

                    knownVmrIdsRef.current = nextVmrSet;
                    knownEpIdsRef.current = nextEpSet;
                    return {
                        ...prev,
                        visibleVmrIds,
                        visibleEndpointIds,
                    };
                });
            })
            .catch((err: unknown) => {
                if (alive) showToast('error', `Không tải được lịch họp: ${getErrorMessage(err)}`);
            });
        return () => {
            alive = false;
        };
    }, [addressEntries, backendOnline, showToast]);

    // Real-time 15s clock tick & 30s live VMR participant refresh
    useEffect(() => {
        const clockTimer = window.setInterval(() => setNowMs(Date.now()), 15_000);
        if (!backendOnline) {
            return () => window.clearInterval(clockTimer);
        }
        const roomTimer = window.setInterval(() => {
            void opsApi
                .fetchClusterRooms()
                .then((res) => {
                    if (!mountedRef.current) return;
                    const byAlias = new Map<string, typeof res.rooms[number]>();
                    for (const r of res.rooms) {
                        if (r.primaryAlias) byAlias.set(r.primaryAlias.toLowerCase(), r);
                        const core = extractCoreAlias(r.primaryAlias);
                        if (core) byAlias.set(core, r);
                        for (const a of r.aliases) {
                            if (a) byAlias.set(a.toLowerCase(), r);
                            const aCore = extractCoreAlias(a);
                            if (aCore) byAlias.set(aCore, r);
                        }
                    }
                    setVmrs((prev) =>
                        prev.map((v) => {
                            if (v.type === 'dynamic_pool') return v;
                            const live =
                                byAlias.get(v.alias.toLowerCase()) ??
                                byAlias.get(extractCoreAlias(v.alias));
                            return {
                                ...v,
                                liveStatus: live?.isActive ? 'live' : 'idle',
                                activeParticipants: live?.participantCount ?? 0,
                            };
                        })
                    );
                })
                .catch(() => {
                    // ignore transient polling failure
                });
        }, 30_000);
        return () => {
            window.clearInterval(clockTimer);
            window.clearInterval(roomTimer);
        };
    }, [backendOnline]);

    const updateSettings = useCallback((patch: Partial<CalendarSettings>) => {
        const next = { ...settingsRef.current, ...patch };
        settingsRef.current = next;
        setSettingsState(next);
        pexipSchedulerApi.saveSettings(next);
    }, []);

    // Expanded events in current view range with live status computed + Vietnam holidays
    const expandedEvents = useMemo(() => {
        const occurrences = expandEventsInRange(events, rangeStartMs, rangeEndMs);
        const mapped = occurrences.map((ev) => ({
            ...ev,
            ...computeLiveRoomStatus(ev, nowMs),
        }));
        if (!showHolidays) return mapped;
        return [...mapped, ...buildVietnamHolidaysInRange(rangeStartMs, rangeEndMs)];
    }, [events, nowMs, rangeEndMs, rangeStartMs, showHolidays]);

    // Live VMR statuses computed from current expanded events (O(events + vmrs))
    const liveVmrs = useMemo(() => {
        const statusByVmrId = new Map<string, { status: 'live' | 'ready'; count: number }>();
        const statusByAlias = new Map<string, { status: 'live' | 'ready'; count: number }>();
        const statusByCore = new Map<string, { status: 'live' | 'ready'; count: number }>();

        const recordStatus = (
            map: Map<string, { status: 'live' | 'ready'; count: number }>,
            key: string,
            status: 'live' | 'ready',
            count: number
        ) => {
            if (!key) return;
            const prev = map.get(key);
            if (!prev || (prev.status !== 'live' && status === 'live')) {
                map.set(key, { status, count });
            }
        };

        for (const e of expandedEvents) {
            if (isHolidayEvent(e) || (e.status !== 'live' && e.status !== 'ready')) continue;
            const st = e.status;
            const count = e.liveParticipantCount;
            recordStatus(statusByVmrId, e.vmrId, st, count);
            recordStatus(statusByAlias, e.vmrAlias.toLowerCase(), st, count);
            recordStatus(statusByCore, extractCoreAlias(e.vmrAlias), st, count);
        }

        return vmrs.map((vmr) => {
            if (vmr.type === 'dynamic_pool') return vmr;
            const hit =
                statusByVmrId.get(vmr.id) ??
                statusByAlias.get(vmr.alias.toLowerCase()) ??
                statusByCore.get(extractCoreAlias(vmr.alias));
            if (hit) {
                return {
                    ...vmr,
                    liveStatus: hit.status,
                    activeParticipants: hit.count,
                };
            }
            return vmr;
        });
    }, [expandedEvents, vmrs]);

    // Multi-criteria filtered events
    const visibleEvents = useMemo(() => {
        const q = filters.searchQuery.trim().toLowerCase();
        const fromMs = filters.dateFrom ? parseDateKey(filters.dateFrom).getTime() : null;
        const toMs = filters.dateTo ? parseDateKey(filters.dateTo).getTime() + 86_399_999 : null;
        const visibleVmrSet = new Set(filters.visibleVmrIds);
        const visibleEpSet = new Set(filters.visibleEndpointIds);
        const endpointNameById = q
            ? new Map(endpoints.map((e) => [e.id, e.name]))
            : null;

        return expandedEvents.filter((ev) => {
            if (!settings.showCancelled && (ev.cancelled || ev.status === 'cancelled')) {
                return false;
            }
            if (filters.statusFilter !== 'all' && ev.status !== filters.statusFilter) {
                return false;
            }
            if (filters.vmrFilterId !== 'all' && ev.vmrId !== filters.vmrFilterId) {
                return false;
            }
            if (fromMs !== null && ev.endAt < fromMs) return false;
            if (toMs !== null && ev.startAt > toMs) return false;

            if (isHolidayEvent(ev)) {
                if (filters.statusFilter !== 'all' || filters.vmrFilterId !== 'all') return false;
            } else {
                const vmrMatch = visibleVmrSet.has(ev.vmrId);
                const epMatch = ev.endpointIds.some((epId) => visibleEpSet.has(epId));
                if (!vmrMatch && !epMatch) return false;
            }

            if (q && endpointNameById) {
                const epNames = ev.endpointIds
                    .map((id) => endpointNameById.get(id) ?? '')
                    .join(' ');
                const haystack = [
                    ev.title,
                    ev.vmrAlias,
                    ev.vmrName,
                    ev.host,
                    ev.participants.join(' '),
                    epNames,
                ]
                    .join(' ')
                    .toLowerCase();
                if (!haystack.includes(q)) return false;
            }
            return true;
        });
    }, [endpoints, expandedEvents, filters, settings.showCancelled]);

    const validateConflicts = useCallback(
        (candidate: {
            id?: string;
            seriesId?: string;
            startAt: number;
            endAt: number;
            vmrMode: 'static' | 'dynamic';
            vmrId: string;
            endpointIds: string[];
        }): ResourceConflict[] => {
            const pad = 2 * 86_400_000;
            const nearby = expandEventsInRange(events, candidate.startAt - pad, candidate.endAt + pad);
            return checkResourceConflicts(candidate, nearby, vmrs, endpoints, settings.bufferMinutes);
        },
        [endpoints, events, settings.bufferMinutes, vmrs]
    );

    const createMeeting = useCallback(
        (draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>) => {
            if (!backendOnline) {
                showToast('error', 'Cần kết nối máy chủ điều hành để tạo lịch họp.');
                return;
            }
            void pexipSchedulerApi
                .saveSchedule(draft, vmrs, endpoints)
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [...prev, saved]);
                    showToast('success', `Đã đặt lịch "${saved.title}" (VMR ${saved.vmrAlias})`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Không thể lưu lịch họp: ${getErrorMessage(err)}`);
                    }
                });
        },
        [backendOnline, endpoints, showToast, vmrs]
    );

    const updateMeeting = useCallback(
        (
            targetEvent: PexipMeetingEvent,
            updatedData: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'>,
            scope: RecurrenceEditScope = 'all'
        ) => {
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
                        showToast('success', `Đã cập nhật lịch họp "${saved.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                        }
                    });
                return;
            }

            if (scope === 'this') {
                const nextExcluded = Array.from(new Set([...(base.excludedDates ?? []), occDate]));
                const baseDraft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
                    ...base,
                    excludedDates: nextExcluded,
                };
                const singleDraft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
                    ...updatedData,
                    recurrence: { frequency: 'none', interval: 1 },
                };
                void Promise.all([
                    pexipSchedulerApi.saveSchedule(baseDraft, vmrs, endpoints, seriesKey),
                    pexipSchedulerApi.saveSchedule(singleDraft, vmrs, endpoints),
                ])
                    .then(([updatedBase, createdSingle]) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => [
                            ...prev.map((e) => (e.id === seriesKey ? updatedBase : e)),
                            createdSingle,
                        ]);
                        showToast('success', `Đã cập nhật lịch họp "${updatedData.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                        }
                    });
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
                        showToast('success', `Đã cập nhật chuỗi lịch họp "${updatedData.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                        }
                    });
                return;
            }

            const prevDayKey = toDateKey(addDays(parseDateKey(occDate), -1));
            const baseDraft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
                ...base,
                recurrence: { ...base.recurrence, until: prevDayKey },
            };
            void Promise.all([
                pexipSchedulerApi.saveSchedule(baseDraft, vmrs, endpoints, seriesKey),
                pexipSchedulerApi.saveSchedule(updatedData, vmrs, endpoints),
            ])
                .then(([updatedBase, nextSeries]) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => [
                        ...prev.map((e) => (e.id === seriesKey ? updatedBase : e)),
                        nextSeries,
                    ]);
                    showToast('success', `Đã cập nhật chuỗi lịch họp "${updatedData.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                    }
                });
        },
        [backendOnline, endpoints, events, showToast, vmrs]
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
                        showToast('info', `Đã hủy lịch họp "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Xóa lịch thất bại: ${getErrorMessage(err)}`);
                        }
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
                        showToast('info', `Đã bỏ buổi "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                        }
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
                        showToast('info', `Đã xóa chuỗi lịch họp "${targetEvent.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Xóa lịch thất bại: ${getErrorMessage(err)}`);
                        }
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
                    showToast('info', `Đã dừng chuỗi "${targetEvent.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Cập nhật thất bại: ${getErrorMessage(err)}`);
                    }
                });
        },
        [backendOnline, endpoints, events, showToast, vmrs]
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
                        first.reason === 'buffer' ? ` (kể cả đệm ${settings.bufferMinutes}p)` : ''
                    }.`
                );
                return false;
            }

            const baseId = ev.seriesId ?? ev.id;
            const base = events.find((e) => e.id === baseId);
            if (!base) return false;

            if (ev.seriesId && ev.occurrenceDate && base.recurrence.frequency !== 'none') {
                const nextExcluded = Array.from(new Set([...(base.excludedDates ?? []), ev.occurrenceDate]));
                const detachedDraft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
                    ...ev,
                    seriesId: undefined,
                    occurrenceDate: undefined,
                    startAt: nextStartAt,
                    endAt: nextEndAt,
                    recurrence: { frequency: 'none', interval: 1 },
                };
                void Promise.all([
                    pexipSchedulerApi.saveSchedule({ ...base, excludedDates: nextExcluded }, vmrs, endpoints, baseId),
                    pexipSchedulerApi.saveSchedule(detachedDraft, vmrs, endpoints),
                ])
                    .then(([updatedBase, created]) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => [
                            ...prev.map((e) => (e.id === baseId ? updatedBase : e)),
                            created,
                        ]);
                        showToast('success', `Đã dời lịch "${ev.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Dời lịch thất bại: ${getErrorMessage(err)}`);
                        }
                    });
                return true;
            }

            void pexipSchedulerApi
                .saveSchedule({ ...base, startAt: nextStartAt, endAt: nextEndAt }, vmrs, endpoints, baseId)
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => prev.map((e) => (e.id === baseId ? saved : e)));
                    showToast('success', `Đã dời lịch "${ev.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Dời lịch thất bại: ${getErrorMessage(err)}`);
                    }
                });
            return true;
        },
        [endpoints, events, settings.bufferMinutes, showToast, validateConflicts, vmrs]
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
                        prev.map((e) =>
                            e.id === baseId
                                ? {
                                      ...e,
                                      manualOpenedAt: now,
                                      status: 'ready',
                                  }
                                : e
                        )
                    );
                    showToast('success', `Đã kích hoạt mở phòng VMR ${ev.vmrAlias}`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Không thể mở phòng ngay: ${getErrorMessage(err)}`);
                    }
                });
        },
        [showToast]
    );

    const extendMeeting = useCallback(
        (ev: PexipMeetingEvent, minutes = 15) => {
            const baseId = ev.seriesId ?? ev.id;
            const base = events.find((e) => e.id === baseId);
            if (!base) return;

            if (ev.seriesId && ev.occurrenceDate && base.recurrence.frequency !== 'none') {
                const nextExcluded = Array.from(new Set([...(base.excludedDates ?? []), ev.occurrenceDate]));
                const detachedDraft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
                    ...ev,
                    seriesId: undefined,
                    occurrenceDate: undefined,
                    endAt: ev.endAt + minutes * MS_PER_MINUTE,
                    extendedMinutes: (ev.extendedMinutes ?? 0) + minutes,
                    recurrence: { frequency: 'none', interval: 1 },
                };
                void Promise.all([
                    pexipSchedulerApi.saveSchedule({ ...base, excludedDates: nextExcluded }, vmrs, endpoints, baseId),
                    pexipSchedulerApi.saveSchedule(detachedDraft, vmrs, endpoints),
                ])
                    .then(([updatedBase, created]) => {
                        if (!mountedRef.current) return;
                        setEvents((prev) => [
                            ...prev.map((e) => (e.id === baseId ? updatedBase : e)),
                            created,
                        ]);
                        showToast('success', `Đã gia hạn +${minutes} phút cho "${ev.title}"`);
                    })
                    .catch((err: unknown) => {
                        if (mountedRef.current) {
                            showToast('error', `Gia hạn thất bại: ${getErrorMessage(err)}`);
                        }
                    });
                return;
            }

            const nextEnd = base.endAt + minutes * MS_PER_MINUTE;
            void pexipSchedulerApi
                .saveSchedule(
                    {
                        ...base,
                        endAt: nextEnd,
                        extendedMinutes: (base.extendedMinutes ?? 0) + minutes,
                    },
                    vmrs,
                    endpoints,
                    baseId
                )
                .then((saved) => {
                    if (!mountedRef.current) return;
                    setEvents((prev) => prev.map((e) => (e.id === baseId ? saved : e)));
                    showToast('success', `Đã gia hạn +${minutes} phút cho "${ev.title}"`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Gia hạn thất bại: ${getErrorMessage(err)}`);
                    }
                });
        },
        [endpoints, events, showToast, vmrs]
    );

    const duplicateMeeting = useCallback(
        (ev: PexipMeetingEvent) => {
            const dur = Math.max(30 * MS_PER_MINUTE, ev.endAt - ev.startAt);
            const nextStart = ev.startAt + 86_400_000;
            const draft: Omit<PexipMeetingEvent, 'id' | 'status' | 'liveParticipantCount'> = {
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
                    showToast('success', `Đã nhân bản cuộc họp sang ngày hôm sau`);
                })
                .catch((err: unknown) => {
                    if (mountedRef.current) {
                        showToast('error', `Nhân bản thất bại: ${getErrorMessage(err)}`);
                    }
                });
        },
        [endpoints, showToast, vmrs]
    );

    const toggleVmrVisibility = useCallback((vmrId: string) => {
        setFilters((prev) => {
            const has = prev.visibleVmrIds.includes(vmrId);
            return {
                ...prev,
                visibleVmrIds: has
                    ? prev.visibleVmrIds.filter((id) => id !== vmrId)
                    : [...prev.visibleVmrIds, vmrId],
            };
        });
    }, []);

    const soloVmr = useCallback((vmrId: string) => {
        setFilters((prev) => ({
            ...prev,
            visibleVmrIds: [vmrId],
            visibleEndpointIds: [],
        }));
    }, []);

    const toggleEndpointVisibility = useCallback((epId: string) => {
        setFilters((prev) => {
            const has = prev.visibleEndpointIds.includes(epId);
            return {
                ...prev,
                visibleEndpointIds: has
                    ? prev.visibleEndpointIds.filter((id) => id !== epId)
                    : [...prev.visibleEndpointIds, epId],
            };
        });
    }, []);

    const updateVmrResource = useCallback((vmrId: string, patch: Partial<VmrResource>) => {
        pexipSchedulerApi.saveVmrPreference(vmrId, patch);
        setVmrs((prev) => prev.map((v) => (v.id === vmrId ? { ...v, ...patch } : v)));
    }, []);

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
                    .catch(() => {
                        // Màu đã được giữ cục bộ; bỏ qua lỗi tạm thời
                    });
            }
        },
        [backendOnline, endpoints, events, vmrs]
    );

    const toggleHolidays = useCallback(() => {
        setShowHolidays((v) => !v);
    }, []);

    return {
        events,
        expandedEvents,
        visibleEvents,
        vmrs: liveVmrs,
        endpoints,
        systemLocations,
        settings,
        filters,
        nowMs,
        showHolidays,
        toggleHolidays,
        toast,
        setToast,
        setFilters,
        updateSettings,
        validateConflicts,
        createMeeting,
        updateMeeting,
        deleteMeeting,
        moveOrResizeMeeting,
        openRoomNow,
        extendMeeting,
        duplicateMeeting,
        toggleVmrVisibility,
        soloVmr,
        toggleEndpointVisibility,
        updateVmrResource,
        updateMeetingColor,
    };
}
