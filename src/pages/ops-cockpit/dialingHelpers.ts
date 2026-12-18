import type { DialTarget, OpsParticipant } from '@contracts/cluster';
import { normalizeEndpointAlias } from '@contracts/constants';
import { safeTrim } from '@/utils/formatters';

export const OPTIMISTIC_DIAL_TTL_MS = 10_000;
export const CANCEL_SUPPRESS_TTL_MS = 15_000;
export const CANCEL_BADGE_TTL_MS = 8_000;
export const PENDING_SLOT_PIN_TTL_MS = 30_000;

export interface AliasLookup {
    fullSet: Set<string>;
    shortSet: Set<string>;
}

export function buildAliasLookup(aliases: readonly string[]): AliasLookup {
    const fullSet = new Set<string>();
    const shortSet = new Set<string>();
    for (const raw of aliases) {
        const n = normalizeEndpointAlias(raw);
        if (!n) continue;
        fullSet.add(n);
        const atIdx = n.indexOf('@');
        shortSet.add(atIdx >= 0 ? n.slice(0, atIdx) : n);
    }
    return { fullSet, shortSet };
}

export function matchesAliasLookup(alias: string, lookup: AliasLookup): boolean {
    const n = normalizeEndpointAlias(alias);
    if (!n) return false;
    if (lookup.fullSet.has(n)) return true;
    if (!n.includes('@') && lookup.shortSet.has(n)) return true;
    const atIdx = n.indexOf('@');
    return atIdx >= 0 && lookup.fullSet.has(n.slice(0, atIdx));
}

export function opsToDialTarget(op: OpsParticipant): DialTarget {
    return {
        alias: op.alias,
        displayName: op.displayName || op.alias,
        protocol: op.protocol || 'sip',
        role: op.role === 'chair' ? 'chair' : 'guest',
    };
}

export function buildSyntheticCancelledParticipant(
    alias: string,
    conferenceAlias: string,
    optMatch?: DialTarget
): OpsParticipant {
    return {
        id: `cancel:${alias}`,
        conferenceId: conferenceAlias,
        alias,
        displayName: optMatch?.displayName || alias,
        protocol: optMatch?.protocol || 'sip',
        role: optMatch?.role === 'chair' ? 'chair' : 'guest',
        state: 'disconnected',
        direction: 'out',
        audioMuted: false,
        videoMuted: false,
        presenting: false,
        isStreaming: false,
        connectTime: 0,
        endedAt: Date.now(),
        failReason: 'Operator ngắt',
        rxBitrate: 0,
        txBitrate: 0,
        packetLoss: 0,
        vendor: '',
        node: '',
    };
}

export function parseDialDropPayload(
    parsed: unknown
): { kind: 'group'; targets: DialTarget[] } | { kind: 'single'; target: DialTarget } | null {
    if (!parsed || typeof parsed !== 'object') return null;
    if (
        (parsed as { kind?: unknown }).kind === 'group' &&
        Array.isArray((parsed as { targets?: unknown }).targets)
    ) {
        const targets = (parsed as { targets: unknown[] }).targets.filter(
            (t): t is DialTarget =>
                Boolean(
                    t &&
                        typeof t === 'object' &&
                        typeof (t as { alias?: unknown }).alias === 'string' &&
                        safeTrim((t as { alias: string }).alias)
                )
        );
        return targets.length > 0 ? { kind: 'group', targets } : null;
    }
    if (
        typeof (parsed as { alias?: unknown }).alias === 'string' &&
        safeTrim((parsed as { alias: string }).alias)
    ) {
        return { kind: 'single', target: parsed as DialTarget };
    }
    return null;
}
