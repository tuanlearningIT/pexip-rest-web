import { useEffect, useMemo, useRef } from 'react';
import type { DialTarget, OpsParticipant } from '@contracts/cluster';
import { isSameEndpointAlias, normalizeEndpointAlias } from '@contracts/constants';
import type { PexipParticipant } from '@/types/layout';
import { buildAliasLookup, matchesAliasLookup } from './dialingHelpers';

interface UseDialingAliasesParams {
    participants: PexipParticipant[];
    opsParticipants: OpsParticipant[];
    optimisticDialing: DialTarget[];
    cancellingAliases: string[];
    optimisticCancelled: OpsParticipant[];
}

export function useDialingAliases({
    participants,
    opsParticipants,
    optimisticDialing,
    cancellingAliases,
    optimisticCancelled,
}: UseDialingAliasesParams) {
    const visibleParticipants = useMemo(() => {
        if (cancellingAliases.length === 0) {
            let hasConnecting = false;
            for (let i = 0; i < participants.length; i++) {
                if (participants[i].service_type === 'connecting') {
                    hasConnecting = true;
                    break;
                }
            }
            if (!hasConnecting) return participants;
        }
        return participants.filter((p) => {
            if (p.service_type === 'connecting') return false;
            if (
                cancellingAliases.length > 0 &&
                cancellingAliases.some(
                    (a) => isSameEndpointAlias(p.uri, a) || isSameEndpointAlias(p.display_name, a)
                )
            ) {
                return false;
            }
            return true;
        });
    }, [cancellingAliases, participants]);

    const connectedAliasesKey = useMemo(() => {
        const list: string[] = [];
        const seen = new Set<string>();
        for (const p of visibleParticipants) {
            const raw = p.uri || p.display_name;
            if (raw && !seen.has(raw)) {
                seen.add(raw);
                list.push(raw);
            }
        }
        for (const op of opsParticipants) {
            if (op.state === 'connected' && op.alias && !seen.has(op.alias)) {
                seen.add(op.alias);
                list.push(op.alias);
            }
        }
        return list.join('\u0001');
    }, [opsParticipants, visibleParticipants]);

    const connectedAliases = useMemo(
        () => (connectedAliasesKey ? connectedAliasesKey.split('\u0001') : []),
        [connectedAliasesKey]
    );

    const connectedAliasLookup = useMemo(() => buildAliasLookup(connectedAliases), [connectedAliases]);

    const visibleOpsParticipants = useMemo(() => {
        const mapped =
            cancellingAliases.length === 0
                ? opsParticipants
                : opsParticipants.map((op) =>
                      op.state === 'connecting' &&
                      cancellingAliases.some((a) => isSameEndpointAlias(op.alias, a))
                          ? { ...op, state: 'disconnected' as const, failReason: 'Operator ngắt' }
                          : op
                  );
        if (optimisticCancelled.length === 0) return mapped;
        const extra = optimisticCancelled.filter(
            (c) => !mapped.some((op) => isSameEndpointAlias(op.alias, c.alias))
        );
        return extra.length > 0 ? [...mapped, ...extra] : mapped;
    }, [cancellingAliases, opsParticipants, optimisticCancelled]);

    const dialingAliasesKey = useMemo(() => {
        const list: string[] = [];
        const seenNorm = new Set<string>();
        for (const op of visibleOpsParticipants) {
            if (op.state === 'connecting' && op.alias && !matchesAliasLookup(op.alias, connectedAliasLookup)) {
                const n = normalizeEndpointAlias(op.alias);
                if (n && !seenNorm.has(n)) {
                    seenNorm.add(n);
                    list.push(op.alias);
                }
            }
        }
        for (const target of optimisticDialing) {
            if (!matchesAliasLookup(target.alias, connectedAliasLookup)) {
                const n = normalizeEndpointAlias(target.alias);
                if (n && !seenNorm.has(n)) {
                    seenNorm.add(n);
                    list.push(target.alias);
                }
            }
        }
        return list.join('\u0001');
    }, [connectedAliasLookup, optimisticDialing, visibleOpsParticipants]);

    const dialingAliases = useMemo(
        () => (dialingAliasesKey ? dialingAliasesKey.split('\u0001') : []),
        [dialingAliasesKey]
    );

    const disconnectedAliasesKey = useMemo(() => {
        const dialingLookup = buildAliasLookup(dialingAliases);
        const seenNorm = new Set<string>();
        const list: string[] = [];
        for (const op of visibleOpsParticipants) {
            if (
                (op.state === 'disconnected' || op.state === 'failed') &&
                !matchesAliasLookup(op.alias, connectedAliasLookup) &&
                !matchesAliasLookup(op.alias, dialingLookup)
            ) {
                const n = normalizeEndpointAlias(op.alias);
                if (n && seenNorm.has(n)) continue;
                if (n) seenNorm.add(n);
                list.push(op.alias);
            }
        }
        return list.join('\u0001');
    }, [connectedAliasLookup, dialingAliases, visibleOpsParticipants]);

    const disconnectedAliases = useMemo(
        () => (disconnectedAliasesKey ? disconnectedAliasesKey.split('\u0001') : []),
        [disconnectedAliasesKey]
    );

    const connectedAliasesRef = useRef(connectedAliases);
    const dialingAliasesRef = useRef(dialingAliases);
    useEffect(() => {
        connectedAliasesRef.current = connectedAliases;
        dialingAliasesRef.current = dialingAliases;
    }, [connectedAliases, dialingAliases]);

    return {
        visibleParticipants,
        visibleOpsParticipants,
        connectedAliases,
        dialingAliases,
        disconnectedAliases,
        disconnectedCount: disconnectedAliases.length,
        connectedAliasesRef,
        dialingAliasesRef,
    };
}
