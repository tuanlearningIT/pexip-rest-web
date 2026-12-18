import type { ParticipantQosSummary } from '../types/pexip';

function isQosSummaryEqual(a: ParticipantQosSummary, b: ParticipantQosSummary): boolean {
    return (
        a.uuid === b.uuid &&
        a.quality === b.quality &&
        a.txBitrateKbps === b.txBitrateKbps &&
        a.rxBitrateKbps === b.rxBitrateKbps &&
        a.maxPacketLossPct === b.maxPacketLossPct &&
        a.maxJitterMs === b.maxJitterMs &&
        a.videoResolution === b.videoResolution &&
        a.videoCodec === b.videoCodec &&
        a.streamCount === b.streamCount
    );
}

/**
 * Merges incoming QoS data with structural sharing:
 * - Reuses `prev[uuid]` reference for every participant whose metrics did not change,
 *   preventing memoized table rows from re-rendering unnecessarily on every poll.
 * - Returns `prev` unchanged when zero participants changed.
 */
export function mergeQosMaps(
    prev: Record<string, ParticipantQosSummary>,
    next: Record<string, ParticipantQosSummary>
): Record<string, ParticipantQosSummary> {
    const prevKeys = Object.keys(prev);
    const nextKeys = Object.keys(next);
    let changed = prevKeys.length !== nextKeys.length;
    const merged: Record<string, ParticipantQosSummary> = {};

    for (let i = 0; i < nextKeys.length; i++) {
        const key = nextKeys[i];
        const prevItem = prev[key];
        const nextItem = next[key];
        if (prevItem && isQosSummaryEqual(prevItem, nextItem)) {
            merged[key] = prevItem;
        } else {
            merged[key] = nextItem;
            changed = true;
        }
    }

    return changed ? merged : prev;
}
