import { useCallback, useMemo } from 'react';
import { computeLiveRoomStatus, extractCoreAlias } from '@/services/pexipSchedulerApi';
import type {
    CalendarFilterState,
    CalendarSettings,
    EndpointResource,
    PexipMeetingEvent,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import { checkResourceConflicts } from '@/utils/conflictChecker';
import { parseDateKey } from '@/utils/dateGrid';
import { expandEventsInRange } from '@/utils/recurrence';
import { safeTrim } from '@/utils/formatters';
import { buildVietnamHolidaysInRange, isHolidayEvent } from '@/utils/vietnamHolidays';

interface UseCalendarEventViewsParams {
    events: PexipMeetingEvent[];
    vmrs: VmrResource[];
    endpoints: EndpointResource[];
    filters: CalendarFilterState;
    settings: CalendarSettings;
    nowMs: number;
    rangeStartMs: number;
    rangeEndMs: number;
    showHolidays: boolean;
}

export function useCalendarEventViews({
    events,
    vmrs,
    endpoints,
    filters,
    settings,
    nowMs,
    rangeStartMs,
    rangeEndMs,
    showHolidays,
}: UseCalendarEventViewsParams) {
    const expandedEvents = useMemo(() => {
        const occurrences = expandEventsInRange(events, rangeStartMs, rangeEndMs);
        const mapped = occurrences.map((ev) => ({
            ...ev,
            ...computeLiveRoomStatus(ev, nowMs),
        }));
        if (!showHolidays) return mapped;
        return [...mapped, ...buildVietnamHolidaysInRange(rangeStartMs, rangeEndMs)];
    }, [events, nowMs, rangeEndMs, rangeStartMs, showHolidays]);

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
            const eventAlias = safeTrim(e.vmrAlias);
            recordStatus(statusByVmrId, e.vmrId, st, count);
            recordStatus(statusByAlias, eventAlias.toLowerCase(), st, count);
            recordStatus(statusByCore, extractCoreAlias(eventAlias), st, count);
        }

        return vmrs.map((vmr) => {
            if (vmr.type === 'dynamic_pool') return vmr;
            const vmrAlias = safeTrim(vmr.alias);
            const hit =
                statusByVmrId.get(vmr.id) ??
                statusByAlias.get(vmrAlias.toLowerCase()) ??
                statusByCore.get(extractCoreAlias(vmrAlias));
            if (hit) {
                return { ...vmr, liveStatus: hit.status, activeParticipants: hit.count };
            }
            return vmr;
        });
    }, [expandedEvents, vmrs]);

    const visibleEvents = useMemo(() => {
        const q = safeTrim(filters.searchQuery).toLowerCase();
        const fromMs = filters.dateFrom ? parseDateKey(filters.dateFrom).getTime() : null;
        const toMs = filters.dateTo ? parseDateKey(filters.dateTo).getTime() + 86_399_999 : null;
        const visibleVmrSet = new Set(filters.visibleVmrIds);
        const visibleEpSet = new Set(filters.visibleEndpointIds);
        const endpointNameById = q ? new Map(endpoints.map((e) => [e.id, e.name])) : null;

        return expandedEvents.filter((ev) => {
            if (!settings.showCancelled && (ev.cancelled || ev.status === 'cancelled')) return false;
            if (filters.statusFilter !== 'all' && ev.status !== filters.statusFilter) return false;
            if (filters.vmrFilterId !== 'all' && ev.vmrId !== filters.vmrFilterId) return false;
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
                const epNames = ev.endpointIds.map((id) => endpointNameById.get(id) ?? '').join(' ');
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

    return { expandedEvents, liveVmrs, visibleEvents, validateConflicts };
}
