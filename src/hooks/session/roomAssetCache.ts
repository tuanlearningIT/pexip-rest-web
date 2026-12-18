import type { LayoutGeometry } from '@/types/layout';
import type { ConferenceStatusState } from '@/types/pexip';
import { getLayoutAliasNames, parseSvgGeometry } from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';

const LAYOUT_ASSETS_CACHE_TTL_MS = 10 * 60 * 1000;

export interface CachedNodeLayoutAssets {
    geometries: Record<string, LayoutGeometry>;
    availableLayouts: string[];
    cachedAt: number;
}

const nodeLayoutAssetsCache = new Map<string, CachedNodeLayoutAssets>();

export function getFreshNodeLayoutAssets(node: string): CachedNodeLayoutAssets | null {
    const cacheKey = safeTrim(node).toLowerCase();
    const cached = nodeLayoutAssetsCache.get(cacheKey);
    if (!cached) return null;
    if (Date.now() - cached.cachedAt >= LAYOUT_ASSETS_CACHE_TTL_MS) {
        nodeLayoutAssetsCache.delete(cacheKey);
        return null;
    }
    return cached;
}

export function cacheNodeLayoutAssets(
    node: string,
    geometries: Record<string, LayoutGeometry>,
    availableLayouts: string[]
): void {
    if (Object.keys(geometries).length === 0) return;
    const now = Date.now();
    for (const [k, v] of nodeLayoutAssetsCache) {
        if (now - v.cachedAt >= LAYOUT_ASSETS_CACHE_TTL_MS) nodeLayoutAssetsCache.delete(k);
    }
    nodeLayoutAssetsCache.set(safeTrim(node).toLowerCase(), {
        geometries,
        availableLayouts,
        cachedAt: now,
    });
}

export function parseLayoutSvgsResult(raw: Record<string, string>): Record<string, LayoutGeometry> {
    const parsed: Record<string, LayoutGeometry> = {};
    for (const [name, xml] of Object.entries(raw)) {
        parsed[name] = parseSvgGeometry(xml, name);
    }
    // Ánh xạ chéo các alias layout tương đương (VD: `2x2` <-> `4:0`, `3x3` <-> `9:0`, `4x4` <-> `16:0`)
    // để khi Pexip SSE trả `view: "4:0"` lúc bật Live Monitor, Sân khấu SVG & Layout Picker vẫn tìm thấy geometry.
    for (const [name, geom] of Object.entries(parsed)) {
        if (geom.rects.length === 0) continue;
        for (const alias of getLayoutAliasNames(name)) {
            if (!parsed[alias] || parsed[alias].rects.length === 0) {
                parsed[alias] = geom;
            }
        }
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
