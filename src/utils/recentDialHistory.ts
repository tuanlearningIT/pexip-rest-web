import type { DialTarget, Protocol, Role } from '@contracts/cluster';
import { safeTrim } from './formatters';

const STORAGE_KEY = 'pexip_ops_recent_dial_history_v1';
const MAX_ITEMS = 60;

export interface RecentDialEntry {
    alias: string;
    displayName: string;
    protocol: Protocol;
    role: Role;
    dtmf?: string;
    lastDialedAt: number;
}

function normalizeAliasKey(alias: string): string {
    return safeTrim(alias).toLowerCase();
}

export function loadRecentDialHistory(): RecentDialEntry[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed: unknown = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        const items: RecentDialEntry[] = [];
        for (const row of parsed) {
            if (!row || typeof row !== 'object') continue;
            const r = row as Record<string, unknown>;
            const alias = typeof r.alias === 'string' ? safeTrim(r.alias) : '';
            if (!alias) continue;
            items.push({
                alias,
                displayName:
                    typeof r.displayName === 'string' && safeTrim(r.displayName)
                        ? safeTrim(r.displayName)
                        : alias,
                protocol:
                    r.protocol === 'h323' ||
                    r.protocol === 'mssip' ||
                    r.protocol === 'rtmp' ||
                    r.protocol === 'auto'
                        ? r.protocol
                        : 'sip',
                role: r.role === 'chair' ? 'chair' : 'guest',
                dtmf: typeof r.dtmf === 'string' && safeTrim(r.dtmf) ? safeTrim(r.dtmf) : undefined,
                lastDialedAt:
                    typeof r.lastDialedAt === 'number' && Number.isFinite(r.lastDialedAt)
                        ? r.lastDialedAt
                        : Date.now(),
            });
        }
        return items.slice(0, MAX_ITEMS);
    } catch {
        return [];
    }
}

export const RECENT_DIAL_UPDATED_EVENT = 'ops:recent-dial-updated';

function emitRecentDialUpdated(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(RECENT_DIAL_UPDATED_EVENT));
}

function saveRecentDialHistory(items: RecentDialEntry[]): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
    } catch {
        // ignore storage quota errors
    }
    emitRecentDialUpdated();
}

export function recordRecentDialTarget(
    target: DialTarget,
    now = Date.now()
): RecentDialEntry[] {
    const alias = safeTrim(target.alias);
    if (!alias) return loadRecentDialHistory();
    const key = normalizeAliasKey(alias);
    const prev = loadRecentDialHistory().filter((item) => normalizeAliasKey(item.alias) !== key);
    const entry: RecentDialEntry = {
        alias,
        displayName: safeTrim(target.displayName) || alias,
        protocol: target.protocol || 'sip',
        role: target.role === 'chair' ? 'chair' : 'guest',
        dtmf: safeTrim(target.dtmf) || undefined,
        lastDialedAt: now,
    };
    const next: RecentDialEntry[] = [entry, ...prev].slice(0, MAX_ITEMS);
    saveRecentDialHistory(next);
    return next;
}

export function removeRecentDialEntry(alias: string): RecentDialEntry[] {
    const key = normalizeAliasKey(alias);
    const next = loadRecentDialHistory().filter((item) => normalizeAliasKey(item.alias) !== key);
    saveRecentDialHistory(next);
    return next;
}

export function clearRecentDialHistory(): RecentDialEntry[] {
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
        emitRecentDialUpdated();
    }
    return [];
}

export function formatRecentDialTime(ts: number): string {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const day = d.getDate();
    const month = d.getMonth() + 1;
    return `${hh}:${mm} ${day}/${month}`;
}
