import type { OpsParticipant } from '@contracts/cluster';
import type { ActiveSlotItem, PexipParticipant } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';
import { resolveParticipantQuality } from './participantQuality';
import type { FilterChip, ParticipantCounts } from './participantTableTypes';

interface ParticipantLowerCache {
    nameLower: string;
    uriLower: string;
    protoLower: string;
    sortLabel: string;
}

const participantLowerCache = new WeakMap<PexipParticipant, ParticipantLowerCache>();

function getParticipantLower(p: PexipParticipant): ParticipantLowerCache {
    let cached = participantLowerCache.get(p);
    if (!cached) {
        const nameLower = (p.overlay_text || p.display_name || '').toLowerCase();
        const uriLower = (p.uri || '').toLowerCase();
        const protoLower = (p.protocol || '').toLowerCase();
        const sortLabel = nameLower || uriLower || (p.uuid || '').toLowerCase();
        cached = { nameLower, uriLower, protoLower, sortLabel };
        participantLowerCache.set(p, cached);
    }
    return cached;
}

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
    selectedSet?: ReadonlySet<string>;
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
            if (Boolean(slot?.is_speaking) || Number(p.vad ?? 0) > 0) speaking++;
        }
        if (slot !== undefined) onstage++;
        if (selectedSet && selectedSet.has(p.uuid)) selected++;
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

    const q = safeTrim(searchText).toLowerCase();
    const keyed: Array<{ p: PexipParticipant; tier: number; slotOrder: number; label: string }> = [];

    for (let i = 0; i < participants.length; i++) {
        const p = participants[i];
        const slot = slotByUuid.get(p.uuid);
        const isMuted = isParticipantAudioMuted(p);
        const speaking = !isMuted && (Boolean(slot?.is_speaking) || Number(p.vad ?? 0) > 0);

        if (filterChip === 'selected' && !selectedSet.has(p.uuid)) continue;
        if (filterChip === 'onstage' && slot === undefined) continue;
        if (filterChip === 'speaking' && !speaking) continue;
        if (filterChip === 'unmuted' && isMuted) continue;
        if (filterChip === 'muted' && !isMuted) continue;
        if (filterChip === 'poor' && !isParticipantPoorQuality(p, qosByUuid, opsMetaById)) continue;

        const cached = getParticipantLower(p);
        if (q) {
            const nameHit = cached.nameLower.includes(q);
            const uriHit = !nameHit && cached.uriLower.includes(q);
            const protoHit = !nameHit && !uriHit && cached.protoLower.includes(q);
            if (!nameHit && !uriHit && !protoHit) {
                const op = opsMetaById.get(p.uuid);
                if (!(op?.node || '').toLowerCase().includes(q)) continue;
            }
        }

        const hasSlot = slot !== undefined;
        const isWaiting = p.service_type === 'waiting_room' || String(p.service_type ?? '').toLowerCase() === 'waiting_room';
        const isHost = p.role === 'chair';

        const tier = hasSlot
            ? 0
            : isWaiting
                ? 1
                : isHost
                    ? 2
                    : speaking
                        ? 3
                        : 4;
        keyed.push({
            p,
            tier,
            slotOrder: hasSlot ? slot.slot : 999999,
            label: cached.sortLabel,
        });
    }

    keyed.sort((a, b) => {
        if (a.tier !== b.tier) return a.tier - b.tier;
        if (a.slotOrder !== b.slotOrder) return a.slotOrder - b.slotOrder;
        if (a.label < b.label) return -1;
        if (a.label > b.label) return 1;
        return 0;
    });

    const result = new Array<PexipParticipant>(keyed.length);
    for (let i = 0; i < keyed.length; i++) {
        result[i] = keyed[i].p;
    }
    return result;
}
