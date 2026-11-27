import type { LayoutGeometry } from '@/types/layout';
import type { ConferenceStatusState } from '@/types/pexip';
import { parseSvgGeometry } from '@/utils/layout';

const LAYOUT_ASSETS_CACHE_TTL_MS = 10 * 60 * 1000;

export interface CachedNodeLayoutAssets {
    geometries: Record<string, LayoutGeometry>;
    availableLayouts: string[];
    cachedAt: number;
}

const nodeLayoutAssetsCache = new Map<string, CachedNodeLayoutAssets>();

export function getFreshNodeLayoutAssets(node: string): CachedNodeLayoutAssets | null {
    const cacheKey = node.trim().toLowerCase();
    const cached = nodeLayoutAssetsCache.get(cacheKey);
    if (!cached) return null;
    if (Date.now() - cached.cachedAt >= LAYOUT_ASSETS_CACHE_TTL_MS) return null;
    return cached;
}

export function cacheNodeLayoutAssets(
    node: string,
    geometries: Record<string, LayoutGeometry>,
    availableLayouts: string[]
): void {
    if (Object.keys(geometries).length === 0) return;
    nodeLayoutAssetsCache.set(node.trim().toLowerCase(), {
        geometries,
        availableLayouts,
        cachedAt: Date.now(),
    });
}

export function parseLayoutSvgsResult(raw: Record<string, string>): Record<string, LayoutGeometry> {
    const parsed: Record<string, LayoutGeometry> = {};
    for (const [name, xml] of Object.entries(raw)) {
        parsed[name] = parseSvgGeometry(xml, name);
    }
    return parsed;
}

export function parseAvailableLayoutsResult(raw: unknown[]): string[] {
    return raw.map((item) => (typeof item === 'string' ? item : '')).filter(Boolean);
}

export function mergeConferenceStatus(
    prev: ConferenceStatusState,
    raw: {
        locked?: unknown;
        guests_muted?: unknown;
        guests_can_present?: unknown;
    },
    useBooleansOnly = false
): ConferenceStatusState {
    const nextLocked = useBooleansOnly
        ? typeof raw.locked === 'boolean'
            ? raw.locked
            : prev.locked
        : Boolean(raw.locked);
    const nextGuestsMuted = useBooleansOnly
        ? typeof raw.guests_muted === 'boolean'
            ? raw.guests_muted
            : prev.guestsMuted
        : Boolean(raw.guests_muted);
    const nextGuestsCanPresent = useBooleansOnly
        ? typeof raw.guests_can_present === 'boolean'
            ? raw.guests_can_present
            : prev.guestsCanPresent
        : raw.guests_can_present !== false;

    if (
        prev.locked === nextLocked &&
        prev.guestsMuted === nextGuestsMuted &&
        prev.guestsCanPresent === nextGuestsCanPresent
    ) {
        return prev;
    }
    return {
        locked: nextLocked,
        guestsMuted: nextGuestsMuted,
        guestsCanPresent: nextGuestsCanPresent,
    };
}
