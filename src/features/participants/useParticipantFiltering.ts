import { useDeferredValue, useMemo } from 'react';
import type { DialTarget, OpsParticipant } from '@contracts/cluster';
import { buildAliasIndex, matchesAliasIndex } from '@contracts/constants';
import type { ActiveSlotItem, PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type { ParticipantQosSummary } from '@/types/pexip';
import { safeTrim } from '@/utils/formatters';
import { resolveParticipantQuality } from './participantQuality';
import {
    computeParticipantCounts,
    filterAndSortLiveParticipants,
} from './participantSorting';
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

const EMPTY_SELECTED_SET: ReadonlySet<string> = new Set();
const EMPTY_QOS_RECORD: Readonly<Record<string, ParticipantQosSummary>> = {};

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

    const { participantByUuid, liveParticipantLookup, waitingCount } = useMemo(() => {
        const byUuid = new Map<string, PexipParticipant>();
        const ids = new Set<string>();
        const aliases: string[] = [];
        let waiting = 0;
        for (let i = 0; i < participants.length; i++) {
            const p = participants[i];
            byUuid.set(p.uuid, p);
            ids.add(p.uuid);
            const raw = p.uri || p.display_name;
            if (raw) aliases.push(raw);
            if (
                !embedded &&
                (p.service_type === 'waiting_room' ||
                    String(p.service_type ?? '').toLowerCase() === 'waiting_room')
            ) {
                waiting += 1;
            }
        }
        return {
            participantByUuid: byUuid,
            liveParticipantLookup: { ids, aliasIndex: buildAliasIndex(aliases) },
            waitingCount: waiting,
        };
    }, [embedded, participants]);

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
            const normKey = safeTrim(t.alias).toLowerCase();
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
            const norm = safeTrim(op.alias).toLowerCase();
            if (norm && seenAliases.has(norm)) continue;
            if (norm) seenAliases.add(norm);
            out.push(op);
        }
        return out;
    }, [connectingRows, liveParticipantLookup, opsParticipants]);

    const baseCounts = useMemo<ParticipantCounts>(
        () =>
            computeParticipantCounts({
                participants,
                connectingCount: connectingRows.length,
                disconnectedCount: disconnectedRows.length,
                slotByUuid,
                qosByUuid,
                opsMetaById,
            }),
        [
            connectingRows.length,
            disconnectedRows.length,
            opsMetaById,
            participants,
            qosByUuid,
            slotByUuid,
        ]
    );

    const selectedCount = useMemo(() => {
        if (selectedSet.size === 0 || participants.length === 0) return 0;
        let count = 0;
        if (selectedSet.size <= participants.length) {
            for (const id of selectedSet) {
                if (participantByUuid.has(id)) count += 1;
            }
        } else {
            for (let i = 0; i < participants.length; i++) {
                if (selectedSet.has(participants[i].uuid)) count += 1;
            }
        }
        return count;
    }, [participantByUuid, participants, selectedSet]);

    const counts = useMemo<ParticipantCounts>(
        () =>
            selectedCount === baseCounts.selected
                ? baseCounts
                : { ...baseCounts, selected: selectedCount },
        [baseCounts, selectedCount]
    );

    const effectiveSelectedSet = filterChip === 'selected' ? selectedSet : EMPTY_SELECTED_SET;
    const effectiveQosForFilter = filterChip === 'poor' ? qosByUuid : EMPTY_QOS_RECORD;

    const filteredLive = useMemo(
        () =>
            filterAndSortLiveParticipants({
                participants,
                filterChip,
                searchText: deferredSearchText,
                selectedSet: effectiveSelectedSet,
                slotByUuid,
                qosByUuid: effectiveQosForFilter,
                opsMetaById,
            }),
        [
            deferredSearchText,
            effectiveQosForFilter,
            effectiveSelectedSet,
            filterChip,
            opsMetaById,
            participants,
            slotByUuid,
        ]
    );

    const filteredConnecting = useMemo(() => {
        if (filterChip !== 'all') return [];
        const q = safeTrim(deferredSearchText).toLowerCase();
        if (!q) return connectingRows;
        return connectingRows.filter(
            (c) =>
                safeTrim(c.displayName).toLowerCase().includes(q) ||
                safeTrim(c.alias).toLowerCase().includes(q) ||
                safeTrim(c.node).toLowerCase().includes(q)
        );
    }, [connectingRows, deferredSearchText, filterChip]);

    const filteredDisconnected = useMemo(() => {
        if (filterChip !== 'all' && filterChip !== 'disconnected') return [];
        const q = safeTrim(deferredSearchText).toLowerCase();
        if (!q) return disconnectedRows;
        return disconnectedRows.filter(
            (p) =>
                safeTrim(p.displayName).toLowerCase().includes(q) ||
                safeTrim(p.alias).toLowerCase().includes(q) ||
                safeTrim(p.failReason).toLowerCase().includes(q)
        );
    }, [deferredSearchText, disconnectedRows, filterChip]);

    const quickStats = useMemo<ParticipantQuickStats>(() => {
        let guests = 0;
        let hosts = 0;
        let unmuted = 0;
        let poor = 0;
        let raisedHand = 0;
        for (let i = 0; i < filteredLive.length; i++) {
            const p = filteredLive[i];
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

    return {
        participantByUuid,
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
