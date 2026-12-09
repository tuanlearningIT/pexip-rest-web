import type { OverlapSlot, PexipMeetingEvent } from '@/types/pexipCalendar';

/**
 * Computes side-by-side column positions for overlapping timed events on a single day column
 * (Google Calendar sweep-line clustering algorithm).
 */
export function computeOverlapLayout(
    events: readonly PexipMeetingEvent[]
): Map<string, OverlapSlot> {
    const layout = new Map<string, OverlapSlot>();
    if (events.length === 0) return layout;

    const sorted = [...events].sort((a, b) => {
        if (a.startAt !== b.startAt) return a.startAt - b.startAt;
        return b.endAt - b.startAt - (a.endAt - a.startAt);
    });

    // Partition into connected overlapping clusters
    const clusters: PexipMeetingEvent[][] = [];
    let currentCluster: PexipMeetingEvent[] = [];
    let clusterEnd = -Infinity;

    for (const ev of sorted) {
        if (currentCluster.length === 0 || ev.startAt < clusterEnd) {
            currentCluster.push(ev);
            clusterEnd = Math.max(clusterEnd, ev.endAt);
        } else {
            clusters.push(currentCluster);
            currentCluster = [ev];
            clusterEnd = ev.endAt;
        }
    }
    if (currentCluster.length > 0) clusters.push(currentCluster);

    // Greedy column assignment within each cluster
    for (const cluster of clusters) {
        const colEnds: number[] = [];
        const assigned: Array<{ id: string; column: number }> = [];

        for (const ev of cluster) {
            let placedCol = -1;
            for (let c = 0; c < colEnds.length; c += 1) {
                if (colEnds[c] <= ev.startAt) {
                    placedCol = c;
                    colEnds[c] = ev.endAt;
                    break;
                }
            }
            if (placedCol === -1) {
                placedCol = colEnds.length;
                colEnds.push(ev.endAt);
            }
            assigned.push({ id: ev.id, column: placedCol });
        }

        const totalColumns = Math.max(1, colEnds.length);
        for (const item of assigned) {
            layout.set(item.id, { column: item.column, totalColumns });
        }
    }

    return layout;
}
