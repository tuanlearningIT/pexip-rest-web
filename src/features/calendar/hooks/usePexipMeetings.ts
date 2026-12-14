import { useCallback, useEffect, useRef, useState } from 'react';
import { useOpsAuth, useOpsDirectory } from '@/context/OpsBackendContext';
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
import { getErrorMessage } from '@/utils/formatters';
import { useCalendarEventViews } from './useCalendarEventViews';
import { useMeetingMutations } from './useMeetingMutations';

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

    useEffect(() => { settingsRef.current = settings; }, [settings]);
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
                    return { ...prev, visibleVmrIds, visibleEndpointIds };
                });
            })
            .catch((err: unknown) => {
                if (alive) showToast('error', `Không tải được lịch họp: ${getErrorMessage(err)}`);
            });
        return () => { alive = false; };
    }, [addressEntries, backendOnline, showToast]);

    useEffect(() => {
        const clockTimer = window.setInterval(() => setNowMs(Date.now()), 15_000);
        if (!backendOnline) return () => window.clearInterval(clockTimer);
        const roomTimer = window.setInterval(() => {
            void opsApi
                .fetchClusterRooms()
                .then((res) => {
                    if (!mountedRef.current) return;
                    const byAlias = new Map<string, (typeof res.rooms)[number]>();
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
                .catch(() => {});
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

    const { expandedEvents, liveVmrs, visibleEvents, validateConflicts } = useCalendarEventViews({
        events,
        vmrs,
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
        vmrs,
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
        soloVmr,
        toggleEndpointVisibility,
        updateVmrResource,
    };
}
