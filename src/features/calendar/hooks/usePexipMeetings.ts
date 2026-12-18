import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Conference, OpsParticipant } from '@contracts/cluster';
import { useOpsAlerts, useOpsAuth, useOpsDirectory, useOpsRoomStore } from '@/context/OpsBackendContext';
import { useSchedulesQuery } from '@/queries/useSchedulesQuery';
import { opsApi } from '@/services/opsApi';
import {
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
    VmrResource,
} from '@/types/pexipCalendar';
import { coerceAliasList, getErrorMessage, safeTrim } from '@/utils/formatters';
import { useCalendarEventViews } from './useCalendarEventViews';
import { useMeetingMutations } from './useMeetingMutations';

const EMPTY_WS_CONFERENCES: Conference[] = [];
const EMPTY_WS_PARTICIPANTS: OpsParticipant[] = [];

export function usePexipMeetings(rangeStartMs: number, rangeEndMs: number) {
    const { backendOnline } = useOpsAuth();
    const { addressEntries } = useOpsDirectory();
    const { wsConnected } = useOpsAlerts();
    const roomStore = useOpsRoomStore();
    const schedulesQuery = useSchedulesQuery(backendOnline);

    const subscribeWsConfs = useCallback(
        (listener: () => void) => (backendOnline && wsConnected ? roomStore.subscribe(listener) : () => {}),
        [backendOnline, roomStore, wsConnected]
    );
    const wsConferences = useSyncExternalStore(
        subscribeWsConfs,
        () => (backendOnline && wsConnected ? roomStore.getConferences() : EMPTY_WS_CONFERENCES),
        () => EMPTY_WS_CONFERENCES
    );
    const wsParticipants = useSyncExternalStore(
        subscribeWsConfs,
        () => (backendOnline && wsConnected ? roomStore.getParticipants() : EMPTY_WS_PARTICIPANTS),
        () => EMPTY_WS_PARTICIPANTS
    );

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
    const metaLoadedRef = useRef(false);
    const latestSchedulesRef = useRef(schedulesQuery.data);
    const latestMetaRef = useRef<{
        vmrs: VmrResource[];
        endpoints: EndpointResource[];
        defaultLocation: string;
    }>({
        vmrs: INITIAL_VMR_RESOURCES,
        endpoints: INITIAL_ENDPOINT_RESOURCES,
        defaultLocation: 'Default',
    });

    useEffect(() => { settingsRef.current = settings; }, [settings]);
    useEffect(() => { latestSchedulesRef.current = schedulesQuery.data; }, [schedulesQuery.data]);
    useEffect(() => {
        mountedRef.current = true;
        return () => { mountedRef.current = false; };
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

    // Tải siêu dữ liệu VMR, điểm cầu, locations một lần theo vòng đời kết nối / danh bạ
    useEffect(() => {
        let alive = true;
        metaLoadedRef.current = false;
        void pexipSchedulerApi
            .loadSnapshot({
                backendOnline,
                addressEntries,
                clusterRooms: [],
                schedules: schedulesQuery.data ?? [],
            })
            .then((snap) => {
                if (!alive) return;
                const defaultLocation = snap.systemLocations[0] ?? 'Default';
                latestMetaRef.current = {
                    vmrs: snap.vmrs,
                    endpoints: snap.endpoints,
                    defaultLocation,
                };
                metaLoadedRef.current = true;
                setVmrs(snap.vmrs);
                setEndpoints(snap.endpoints);
                setSystemLocations(snap.systemLocations);
                const freshSchedules = latestSchedulesRef.current;
                if (freshSchedules !== undefined || !backendOnline) {
                    setEvents(
                        backendOnline
                            ? pexipSchedulerApi.mapSchedulesToEvents(
                                  freshSchedules ?? [],
                                  snap.vmrs,
                                  snap.endpoints,
                                  defaultLocation
                              )
                            : snap.events
                    );
                }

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
                    return { ...prev, visibleVmrIds, visibleEndpointIds };
                });
            })
            .catch((err: unknown) => {
                if (alive) showToast('error', `Không tải được lịch họp: ${getErrorMessage(err)}`);
            });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [addressEntries, backendOnline, showToast]);

    // Đồng bộ tức thì danh sách lịch từ TanStack Query (không gọi lại VMR/Locations thừa)
    useEffect(() => {
        if (!backendOnline || !metaLoadedRef.current || schedulesQuery.data === undefined) return;
        const { vmrs: curVmrs, endpoints: curEndpoints, defaultLocation } = latestMetaRef.current;
        setEvents(
            pexipSchedulerApi.mapSchedulesToEvents(
                schedulesQuery.data,
                curVmrs,
                curEndpoints,
                defaultLocation
            )
        );
    }, [backendOnline, schedulesQuery.data, schedulesQuery.dataUpdatedAt]);

    // Đồng bộ trạng thái VMR đang họp trực tiếp từ WebSocket /ws (0 HTTP polling khi WS sống)
    const wsSyncedVmrs = useMemo(() => {
        if (!backendOnline || !wsConnected) return vmrs;
        const countByConfId = new Map<string, number>();
        for (const p of wsParticipants) {
            if (p.state === 'connected' && !p.isControlSession) {
                countByConfId.set(p.conferenceId, (countByConfId.get(p.conferenceId) ?? 0) + 1);
            }
        }
        const byAlias = new Map<string, Conference>();
        for (const conf of wsConferences) {
            for (const raw of [conf.name, conf.alias]) {
                if (!raw) continue;
                byAlias.set(raw.toLowerCase(), conf);
                const core = extractCoreAlias(raw);
                if (core) byAlias.set(core, conf);
            }
        }
        return vmrs.map((v) => {
            if (v.type === 'dynamic_pool') return v;
            const live =
                byAlias.get(v.alias.toLowerCase()) ??
                byAlias.get(extractCoreAlias(v.alias));
            const nextStatus: VmrResource['liveStatus'] = live ? 'live' : 'idle';
            const nextCount = live ? (countByConfId.get(live.id) ?? 0) : 0;
            if (v.liveStatus === nextStatus && v.activeParticipants === nextCount) return v;
            return {
                ...v,
                liveStatus: nextStatus,
                activeParticipants: nextCount,
            };
        });
    }, [backendOnline, vmrs, wsConferences, wsConnected, wsParticipants]);

    // Đồng hồ cập nhật trạng thái sự kiện (tạm dừng khi tab ẩn) + fallback polling 60s chỉ khi WS đứt
    useEffect(() => {
        const clockTimer = window.setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            setNowMs(Date.now());
        }, 15_000);
        if (!backendOnline || wsConnected) {
            return () => window.clearInterval(clockTimer);
        }
        const roomTimer = window.setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
            void opsApi
                .fetchClusterRooms()
                .then((res) => {
                    if (!mountedRef.current) return;
                    const byAlias = new Map<string, (typeof res.rooms)[number]>();
                    for (const r of res.rooms) {
                        const pAlias = safeTrim(r.primaryAlias);
                        if (pAlias) byAlias.set(pAlias.toLowerCase(), r);
                        const core = extractCoreAlias(pAlias);
                        if (core) byAlias.set(core, r);
                        for (const a of coerceAliasList(r.aliases)) {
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
                .catch(() => {});
        }, 60_000);
        return () => {
            window.clearInterval(clockTimer);
            window.clearInterval(roomTimer);
        };
    }, [backendOnline, wsConnected]);

    const updateSettings = useCallback((patch: Partial<CalendarSettings>) => {
        const next = { ...settingsRef.current, ...patch };
        settingsRef.current = next;
        setSettingsState(next);
        pexipSchedulerApi.saveSettings(next);
    }, []);

    const { expandedEvents, liveVmrs, visibleEvents, validateConflicts } = useCalendarEventViews({
        events,
        vmrs: wsSyncedVmrs,
        endpoints,
        filters,
        settings,
        nowMs,
        rangeStartMs,
        rangeEndMs,
        showHolidays,
    });

    const mutations = useMeetingMutations({
        backendOnline,
        mountedRef,
        events,
        setEvents,
        vmrs: wsSyncedVmrs,
        endpoints,
        bufferMinutes: settings.bufferMinutes,
        validateConflicts,
        showToast,
    });

    const toggleVmrVisibility = useCallback((vmrId: string) => {
        setFilters((prev) => ({
            ...prev,
            visibleVmrIds: prev.visibleVmrIds.includes(vmrId)
                ? prev.visibleVmrIds.filter((id) => id !== vmrId)
                : [...prev.visibleVmrIds, vmrId],
        }));
    }, []);

    const soloVmr = useCallback((vmrId: string) => {
        setFilters((prev) => ({ ...prev, visibleVmrIds: [vmrId], visibleEndpointIds: [] }));
    }, []);

    const toggleEndpointVisibility = useCallback((epId: string) => {
        setFilters((prev) => ({
            ...prev,
            visibleEndpointIds: prev.visibleEndpointIds.includes(epId)
                ? prev.visibleEndpointIds.filter((id) => id !== epId)
                : [...prev.visibleEndpointIds, epId],
        }));
    }, []);

    const setAllEndpointsVisibility = useCallback(
        (visible: boolean) => {
            setFilters((prev) => ({
                ...prev,
                visibleEndpointIds: visible ? endpoints.map((e) => e.id) : [],
            }));
        },
        [endpoints]
    );

    const setAllStaticVmrsVisibility = useCallback(
        (visible: boolean) => {
            const staticIds = wsSyncedVmrs.filter((v) => v.type === 'static').map((v) => v.id);
            const staticSet = new Set(staticIds);
            setFilters((prev) => ({
                ...prev,
                visibleVmrIds: visible
                    ? Array.from(new Set([...prev.visibleVmrIds, ...staticIds]))
                    : prev.visibleVmrIds.filter((id) => !staticSet.has(id)),
            }));
        },
        [wsSyncedVmrs]
    );

    const updateVmrResource = useCallback((vmrId: string, patch: Partial<VmrResource>) => {
        pexipSchedulerApi.saveVmrPreference(vmrId, patch);
        setVmrs((prev) => prev.map((v) => (v.id === vmrId ? { ...v, ...patch } : v)));
    }, []);

    const toggleHolidays = useCallback(() => setShowHolidays((v) => !v), []);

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
        ...mutations,
        toggleVmrVisibility,
        setAllStaticVmrsVisibility,
        soloVmr,
        toggleEndpointVisibility,
        setAllEndpointsVisibility,
        updateVmrResource,
    };
}
