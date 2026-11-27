import type { ParticipantQosSummary, QosQualityLevel } from '@/types/pexip';

export function resolveParticipantQuality(
    qos?: ParticipantQosSummary,
    packetLoss?: number
): QosQualityLevel | null {
    if (qos) return qos.quality;
    if (typeof packetLoss === 'number') {
        if (packetLoss >= 5) return 'terrible';
        if (packetLoss >= 3) return 'bad';
        if (packetLoss >= 1) return 'ok';
        return 'good';
    }
    return null;
}
