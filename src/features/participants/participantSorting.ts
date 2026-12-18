import type { OpsParticipant } from '@contracts/cluster';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';
import { resolveParticipantQuality } from './participantQuality';
import type { FilterChip, ParticipantCounts } from './participantTableTypes';

export function isParticipantAudioMuted(p: PexipParticipant): boolean {
    return p.is_muted === 'YES' || Boolean(p.is_client_muted);
}

export function isParticipantSpeaking(
    p: PexipParticipant,
    slotItem?: ActiveSlotItem
): boolean {
    if (isParticipantAudioMuted(p)) return false;
    return Boolean(slotItem?.is_speaking) || Number(p.vad ?? 0) > 0;
}

export function isParticipantPoorQuality(
    p: PexipParticipant,
    qosByUuid: Readonly<Record<string, ParticipantQosSummary>>,
    opsMetaById: ReadonlyMap<string, OpsParticipant>
): boolean {
    const quality = resolveParticipantQuality(
        qosByUuid[p.uuid],
        opsMetaById.get(p.uuid)?.packetLoss
    );
    return quality === 'bad' || quality === 'terrible';
}

export function computeParticipantCounts(params: {
    participants: readonly PexipParticipant[];
    connectingCount: number;
    disconnectedCount: number;
    slotByUuid: ReadonlyMap<string, ActiveSlotItem>;
    qosByUuid: Readonly<Record<string, ParticipantQosSummary>>;
    opsMetaById: ReadonlyMap<string, OpsParticipant>;
    selectedSet: ReadonlySet<string>;
}): ParticipantCounts {
    const {
        participants,
        connectingCount,
        disconnectedCount,
        slotByUuid,
        qosByUuid,
        opsMetaById,
        selectedSet,
    } = params;

    let muted = 0;
    let unmuted = 0;
    let poor = 0;
    let selected = 0;
    let onstage = 0;
    let speaking = 0;

    for (let i = 0; i < participants.length; i++) {
        const p = participants[i];
        const slot = slotByUuid.get(p.uuid);
        const isMuted = isParticipantAudioMuted(p);
        if (isMuted) {
            muted++;
        } else {
            unmuted++;
            if (isParticipantSpeaking(p, slot)) speaking++;
        }
        if (slot !== undefined) onstage++;
        if (selectedSet.has(p.uuid)) selected++;
        if (isParticipantPoorQuality(p, qosByUuid, opsMetaById)) poor++;
    }

    return {
        all: participants.length + connectingCount + disconnectedCount,
        connected: participants.length,
        onstage,
        speaking,
        unmuted,
        disconnected: disconnectedCount,
        muted,
        poor,
        selected,
    };
}

/**
 * Sorts and filters live participants using Vinteo's stage-first Schwartzian transform:
 * 0 = on stage in exact slot order (#1..#N),
 * 1 = waiting room (so operators spot pending guests immediately),
 * 2 = off-stage Host/Chair,
 * 3 = off-stage currently speaking,
 * 4 = remaining connected endpoints (alphabetical).
 */
export function filterAndSortLiveParticipants(params: {
    participants: readonly PexipParticipant[];
    filterChip: FilterChip;
    searchText: string;
    selectedSet: ReadonlySet<string>;
    slotByUuid: ReadonlyMap<string, ActiveSlotItem>;
    qosByUuid: Readonly<Record<string, ParticipantQosSummary>>;
    opsMetaById: ReadonlyMap<string, OpsParticipant>;
}): PexipParticipant[] {
    const {
        participants,
        filterChip,
        searchText,
        selectedSet,
        slotByUuid,
        qosByUuid,
        opsMetaById,
    } = params;

    if (filterChip === 'disconnected') return [];

    const q = searchText.trim().toLowerCase();
    const filtered: PexipParticipant[] = [];

    for (let i = 0; i < participants.length; i++) {
        const p = participants[i];
        const slot = slotByUuid.get(p.uuid);
        const isMuted = isParticipantAudioMuted(p);

        if (filterChip === 'selected' && !selectedSet.has(p.uuid)) continue;
        if (filterChip === 'onstage' && slot === undefined) continue;
        if (filterChip === 'speaking' && !isParticipantSpeaking(p, slot)) continue;
        if (filterChip === 'unmuted' && isMuted) continue;
        if (filterChip === 'muted' && !isMuted) continue;
        if (filterChip === 'poor' && !isParticipantPoorQuality(p, qosByUuid, opsMetaById)) continue;

        if (q) {
            const op = opsMetaById.get(p.uuid);
            const nameHit = (p.overlay_text || p.display_name || '').toLowerCase().includes(q);
            const uriHit = !nameHit && (p.uri || '').toLowerCase().includes(q);
            const protoHit = !nameHit && !uriHit && (p.protocol || '').toLowerCase().includes(q);
            const nodeHit = !nameHit && !uriHit && !protoHit && (op?.node || '').toLowerCase().includes(q);
            if (!nameHit && !uriHit && !protoHit && !nodeHit) continue;
        }

        filtered.push(p);
    }

    const keyed = filtered.map((p) => {
        const slotItem = slotByUuid.get(p.uuid);
        const hasSlot = slotItem !== undefined;
        const isWaiting = String(p.service_type ?? '').toLowerCase() === 'waiting_room';
        const isHost = p.role === 'chair';
        const speaking = isParticipantSpeaking(p, slotItem);

        const tier = hasSlot
            ? 0
            : isWaiting
                ? 1
                : isHost
                    ? 2
                    : speaking
                        ? 3
                        : 4;
        const slotOrder = hasSlot ? slotItem.slot : 999999;
        const label = (p.overlay_text || p.display_name || p.uri || p.uuid || '').toLowerCase();
        return { p, tier, slotOrder, label };
    });

    keyed.sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.slotOrder !== b.slotOrder) return a.slotOrder - b.slotOrder;
        if (a.label < b.label) return -1;
        if (a.label > b.label) return 1;
        return 0;
    });

    return keyed.map((k) => k.p);
}
