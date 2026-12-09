import type {
    EndpointResource,
    PexipMeetingEvent,
    ResourceConflict,
    VmrResource,
} from '@/types/pexipCalendar';
import { MS_PER_MINUTE } from './dateGrid';

export interface ConflictCandidate {
    id?: string;
    seriesId?: string;
    startAt: number;
    endAt: number;
    vmrMode: 'static' | 'dynamic';
    vmrId: string;
    endpointIds: string[];
}

/**
 * Checks whether a proposed meeting time overlaps with any existing non-cancelled meeting
 * on the same Static VMR or any shared Hardware Endpoint, taking bufferMinutes into account.
 */
export function checkResourceConflicts(
    candidate: ConflictCandidate,
    existingEvents: readonly PexipMeetingEvent[],
    vmrs: readonly VmrResource[],
    endpoints: readonly EndpointResource[],
    bufferMinutes: number
): ResourceConflict[] {
    const conflicts: ResourceConflict[] = [];
    const bufferMs = Math.max(0, bufferMinutes) * MS_PER_MINUTE;
    const vmrMap = new Map(vmrs.map((v) => [v.id, v]));
    const epMap = new Map(endpoints.map((e) => [e.id, e]));

    for (const ev of existingEvents) {
        if (ev.cancelled || ev.status === 'cancelled') continue;
        if (candidate.id && ev.id === candidate.id) continue;
        if (candidate.seriesId && (ev.id === candidate.seriesId || ev.seriesId === candidate.seriesId)) {
            continue;
        }

        const directOverlap = candidate.startAt < ev.endAt && candidate.endAt > ev.startAt;
        const bufferedOverlap =
            candidate.startAt < ev.endAt + bufferMs && candidate.endAt + bufferMs > ev.startAt;

        if (!bufferedOverlap) continue;
        const reason: 'direct' | 'buffer' = directOverlap ? 'direct' : 'buffer';

        // Check Static VMR collision
        if (
            candidate.vmrMode === 'static' &&
            ev.vmrMode === 'static' &&
            candidate.vmrId &&
            candidate.vmrId === ev.vmrId
        ) {
            const vmr = vmrMap.get(candidate.vmrId);
            conflicts.push({
                resourceType: 'vmr',
                resourceId: candidate.vmrId,
                resourceName: vmr ? `${vmr.name} (${vmr.alias})` : ev.vmrName,
                conflictingEventId: ev.id,
                conflictingEventTitle: ev.title,
                conflictingStartAt: ev.startAt,
                conflictingEndAt: ev.endAt,
                reason,
            });
        }

        // Check Hardware Endpoint collisions
        for (const epId of candidate.endpointIds) {
            if (ev.endpointIds.includes(epId)) {
                const ep = epMap.get(epId);
                conflicts.push({
                    resourceType: 'endpoint',
                    resourceId: epId,
                    resourceName: ep ? `${ep.name} (${ep.address})` : epId,
                    conflictingEventId: ev.id,
                    conflictingEventTitle: ev.title,
                    conflictingStartAt: ev.startAt,
                    conflictingEndAt: ev.endAt,
                    reason,
                });
            }
        }
    }

    return conflicts;
}
