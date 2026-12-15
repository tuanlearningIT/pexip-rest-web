import { useDeferredValue, useMemo } from 'react';
import type { DialTarget, OpsParticipant } from '@contracts/cluster';
import { buildAliasIndex, matchesAliasIndex } from '@contracts/constants';
import type { ActiveSlotItem, PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';
import { resolveParticipantQuality } from './participantQuality';
import type {
    FilterChip,
    ParticipantCounts,
    ParticipantQuickStats,
    VirtualTableRow,
} from './participantTableTypes';

interface UseParticipantFilteringParams {
    participants: PexipParticipant[];
    opsParticipants: OpsParticipant[];
    optimisticDialing: readonly DialTarget[];
    snapshot: RoomSlotsSnapshot | null;
    qosByUuid: Record<string, ParticipantQosSummary>;
    currentAlias: string;
    selectedSet: ReadonlySet<string>;
    filterChip: FilterChip;
    searchText: string;
    embedded: boolean;
}

export function useParticipantFiltering({
    participants,
    opsParticipants,
    optimisticDialing,
    snapshot,
    qosByUuid,
    currentAlias,
    selectedSet,
    filterChip,
    searchText,
    embedded,
}: UseParticipantFilteringParams) {
    const deferredSearchText = useDeferredValue(searchText);

    const slotByUuid = useMemo(() => {
        const map = new Map<string, ActiveSlotItem>();
        if (snapshot) {
            for (const item of snapshot.active_slots) {
                map.set(item.uuid, item);
            }
        }
        return map;
    }, [snapshot]);

    const opsMetaById = useMemo(() => {
        const m = new Map<string, OpsParticipant>();
        for (const op of opsParticipants) m.set(op.id, op);
        return m;
    }, [opsParticipants]);

    const liveParticipantLookup = useMemo(() => {
        const ids = new Set<string>();
        const aliases: string[] = [];
        for (const p of participants) {
            ids.add(p.uuid);
            const raw = p.uri || p.display_name;
            if (raw) aliases.push(raw);
        }
        return { ids, aliasIndex: buildAliasIndex(aliases) };
    }, [participants]);

    const connectingRows = useMemo(() => {
        const backendConnecting = opsParticipants.filter(
            (op) =>
                op.state === 'connecting' &&
                !liveParticipantLookup.ids.has(op.id) &&
                !matchesAliasIndex(op.alias, liveParticipantLookup.aliasIndex)
        );
        if (optimisticDialing.length === 0) return backendConnecting;
        const existingIndex = buildAliasIndex(backendConnecting.map((c) => c.alias));
        const seenOptKeys = new Set<string>();
        const extra: OpsParticipant[] = [];
        for (const t of optimisticDialing) {
            const normKey = t.alias.trim().toLowerCase();
            if (
                !normKey ||
                seenOptKeys.has(normKey) ||
                matchesAliasIndex(t.alias, liveParticipantLookup.aliasIndex) ||
                matchesAliasIndex(t.alias, existingIndex)
            ) {
                continue;
            }
            seenOptKeys.add(normKey);
            extra.push({
                id: `opt:${t.alias}`,
                conferenceId: currentAlias,
                alias: t.alias,
                displayName: t.displayName || t.alias,
                protocol: t.protocol || 'sip',
                role: t.role === 'chair' ? 'chair' : 'guest',
                state: 'connecting',
                direction: 'out',
                audioMuted: false,
                videoMuted: false,
                presenting: false,
                isStreaming: false,
                connectTime: 0,
                rxBitrate: 0,
                txBitrate: 0,
                packetLoss: 0,
                vendor: '',
                node: '',
            });
        }
        return extra.length > 0 ? [...backendConnecting, ...extra] : backendConnecting;
    }, [currentAlias, liveParticipantLookup, opsParticipants, optimisticDialing]);

    const disconnectedRows = useMemo(() => {
        const connectingAliasIndex = buildAliasIndex(connectingRows.map((c) => c.alias));
        const seenAliases = new Set<string>();
        const out: OpsParticipant[] = [];
        for (const op of opsParticipants) {
            if (
                (op.state !== 'disconnected' && op.state !== 'failed') ||
                liveParticipantLookup.ids.has(op.id) ||
                matchesAliasIndex(op.alias, liveParticipantLookup.aliasIndex) ||
                matchesAliasIndex(op.alias, connectingAliasIndex)
            ) {
                continue;
            }
            const norm = op.alias.trim().toLowerCase();
            if (norm && seenAliases.has(norm)) continue;
            if (norm) seenAliases.add(norm);
            out.push(op);
        }
        return out;
    }, [connectingRows, liveParticipantLookup, opsParticipants]);

    const counts = useMemo<ParticipantCounts>(() => {
        let muted = 0;
        let poor = 0;
        let selected = 0;
        for (const p of participants) {
            if (p.is_muted === 'YES' || p.is_client_muted) muted++;
            if (selectedSet.has(p.uuid)) selected++;
            const quality = resolveParticipantQuality(
                qosByUuid[p.uuid],
                opsMetaById.get(p.uuid)?.packetLoss
            );
            if (quality === 'bad' || quality === 'terrible') poor++;
        }
        return {
            all: participants.length + connectingRows.length + disconnectedRows.length,
            connected: participants.length,
            disconnected: disconnectedRows.length,
            muted,
            poor,
            selected,
        };
    }, [connectingRows.length, disconnectedRows.length, opsMetaById, participants, qosByUuid, selectedSet]);

    const filteredLive = useMemo(() => {
        if (filterChip === 'disconnected') return [];
        const q = deferredSearchText.trim().toLowerCase();
        return participants.filter((p) => {
            if (filterChip === 'selected' && !selectedSet.has(p.uuid)) return false;
            if (filterChip === 'muted' && p.is_muted !== 'YES' && !p.is_client_muted) return false;
            if (filterChip === 'poor') {
                const quality = resolveParticipantQuality(
                    qosByUuid[p.uuid],
                    opsMetaById.get(p.uuid)?.packetLoss
                );
                if (quality !== 'bad' && quality !== 'terrible') return false;
            }
            if (!q) return true;
            const op = opsMetaById.get(p.uuid);
            return (
                (p.overlay_text || p.display_name || '').toLowerCase().includes(q) ||
                (p.uri || '').toLowerCase().includes(q) ||
                (op?.node || '').toLowerCase().includes(q)
            );
        });
    }, [deferredSearchText, filterChip, opsMetaById, participants, qosByUuid, selectedSet]);

    const filteredConnecting = useMemo(() => {
        if (filterChip !== 'all') return [];
        const q = deferredSearchText.trim().toLowerCase();
        if (!q) return connectingRows;
        return connectingRows.filter(
            (c) =>
                c.displayName.toLowerCase().includes(q) ||
                c.alias.toLowerCase().includes(q) ||
                (c.node || '').toLowerCase().includes(q)
        );
    }, [connectingRows, deferredSearchText, filterChip]);

    const filteredDisconnected = useMemo(() => {
        if (filterChip !== 'all' && filterChip !== 'disconnected') return [];
        const q = deferredSearchText.trim().toLowerCase();
        if (!q) return disconnectedRows;
        return disconnectedRows.filter(
            (p) =>
                p.displayName.toLowerCase().includes(q) ||
                p.alias.toLowerCase().includes(q) ||
                (p.failReason || '').toLowerCase().includes(q)
        );
    }, [deferredSearchText, disconnectedRows, filterChip]);

    const quickStats = useMemo<ParticipantQuickStats>(() => {
        let guests = 0;
        let hosts = 0;
        let unmuted = 0;
        let poor = 0;
        let raisedHand = 0;
        for (const p of filteredLive) {
            if (p.role === 'chair') hosts++;
            else guests++;
            if (p.is_muted !== 'YES' && !p.is_client_muted) unmuted++;
            const quality = resolveParticipantQuality(
                qosByUuid[p.uuid],
                opsMetaById.get(p.uuid)?.packetLoss
            );
            if (quality === 'bad' || quality === 'terrible') poor++;
            if ((p.buzz_time ?? 0) > 0 || Boolean(slotByUuid.get(p.uuid)?.hand_raised)) {
                raisedHand++;
            }
        }
        return { filteredCount: filteredLive.length, guests, hosts, unmuted, poor, raisedHand };
    }, [filteredLive, opsMetaById, qosByUuid, slotByUuid]);

    const tableRows = useMemo<VirtualTableRow[]>(() => {
        const list: VirtualTableRow[] = [];
        for (const p of filteredLive) list.push({ kind: 'live', key: p.uuid, participant: p });
        for (const c of filteredConnecting) list.push({ kind: 'connecting', key: c.id, row: c });
        for (const d of filteredDisconnected) list.push({ kind: 'disconnected', key: d.id, row: d });
        return list;
    }, [filteredConnecting, filteredDisconnected, filteredLive]);

    const waitingCount = useMemo(() => {
        if (embedded) return 0;
        return participants.filter(
            (p) => String(p.service_type ?? '').toLowerCase() === 'waiting_room'
        ).length;
    }, [embedded, participants]);

    return {
        slotByUuid,
        opsMetaById,
        connectingRows,
        disconnectedRows,
        counts,
        filteredLive,
        quickStats,
        tableRows,
        waitingCount,
    };
}
