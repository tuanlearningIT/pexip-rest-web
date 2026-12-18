import type {
    PexipCustomLayoutDefinition,
    PexipCustomLayoutMode,
    PexipCustomLayoutSlot,
} from '@contracts/cluster';
import { opsApi } from '@/services/opsApi';
import type { LayoutGeometry, SvgSlotRect } from '../../types/layout';
import { safeTrim } from '../formatters';
import { isBuiltInStaticLayout } from './layoutMetadata';

export type { PexipCustomLayoutDefinition, PexipCustomLayoutMode, PexipCustomLayoutSlot };

const SYNC_TTL_MS = 5 * 60_000;
const UNKNOWN_LAYOUT_RETRY_COOLDOWN_MS = 30_000;
const CANVAS_WIDTH = 1600;
const CANVAS_HEIGHT = 900;

let syncedCustomLayoutMap = new Map<string, PexipCustomLayoutDefinition>();
let registryVersion = 0;
let lastSyncedAt = 0;
let inFlightSync: Promise<void> | null = null;
const unknownLayoutLastProbe = new Map<string, number>();
const listeners = new Set<() => void>();

function notifyListeners(): void {
    registryVersion += 1;
    for (const listener of listeners) {
        listener();
    }
}

export function subscribeCustomLayouts(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function getCustomLayoutsVersion(): number {
    return registryVersion;
}

function setSyncedCustomLayouts(layouts: readonly PexipCustomLayoutDefinition[]): void {
    const next = new Map<string, PexipCustomLayoutDefinition>();
    for (const def of layouts) {
        const key = safeTrim(def.name).toLowerCase();
        if (key && Array.isArray(def.modes) && def.modes.length > 0) {
            next.set(key, def);
        }
    }
    syncedCustomLayoutMap = next;
    lastSyncedAt = Date.now();
    notifyListeners();
}

export async function syncCustomLayoutsFromBackend(forceRefresh = false): Promise<void> {
    if (!forceRefresh && lastSyncedAt > 0 && Date.now() - lastSyncedAt < SYNC_TTL_MS) {
        return;
    }
    if (inFlightSync) return inFlightSync;

    inFlightSync = (async () => {
        try {
            const res = await opsApi.fetchCustomLayouts(forceRefresh);
            if (res && Array.isArray(res.layouts)) {
                setSyncedCustomLayouts(res.layouts);
            }
        } catch {
            // Bỏ qua nếu backend chưa kết nối — fallback tự động về SVG từ layout_svgs
        } finally {
            inFlightSync = null;
        }
    })();

    return inFlightSync;
}

export function ensureCustomLayoutSynced(layoutName: string): void {
    const key = safeTrim(layoutName).toLowerCase();
    if (!key || isBuiltInStaticLayout(key)) return;
    if (syncedCustomLayoutMap.has(key)) return;

    const now = Date.now();
    const lastProbe = unknownLayoutLastProbe.get(key) ?? 0;
    if (now - lastProbe < UNKNOWN_LAYOUT_RETRY_COOLDOWN_MS) return;

    unknownLayoutLastProbe.set(key, now);
    void syncCustomLayoutsFromBackend(false);
}

function selectModeForParticipantCount(
    modes: readonly PexipCustomLayoutMode[],
    participantCount: number
): PexipCustomLayoutMode | null {
    if (modes.length === 0) return null;

    const sorted = [...modes].sort((a, b) => a.constraints.max_slots - b.constraints.max_slots);

    if (participantCount <= 0) {
        return sorted[sorted.length - 1];
    }

    const exact = sorted.find(
        (m) =>
            participantCount >= m.constraints.min_slots &&
            participantCount <= m.constraints.max_slots
    );
    if (exact) return exact;

    if (participantCount < sorted[0].constraints.min_slots) {
        return sorted[0];
    }
    return sorted[sorted.length - 1];
}

function buildGeometryFromMode(mode: PexipCustomLayoutMode): LayoutGeometry {
    const [cols, rows] = mode.grid_size;
    const cellW = CANVAS_WIDTH / cols;
    const cellH = CANVAS_HEIGHT / rows;
    const padRatio = mode.slot_padding ?? 0.005;
    const padX = CANVAS_WIDTH * padRatio;
    const padY = CANVAS_HEIGHT * padRatio;

    const rects: SvgSlotRect[] = mode.slots.map((slot, idx) => ({
        slot: idx,
        x: Math.round(slot.start_x * cellW + padX),
        y: Math.round(slot.start_y * cellH + padY),
        width: Math.max(1, Math.round(slot.width * cellW - padX * 2)),
        height: Math.max(1, Math.round(slot.width * cellH - padY * 2)),
    }));

    return {
        maxSlots: rects.length,
        canvasX: 0,
        canvasY: 0,
        canvasWidth: CANVAS_WIDTH,
        canvasHeight: CANVAS_HEIGHT,
        rects,
    };
}

export function resolveCustomLayoutModeGeometry(
    layoutName: string,
    activeParticipantCount?: number
): LayoutGeometry | null {
    if (!layoutName || typeof activeParticipantCount !== 'number') return null;
    const def = syncedCustomLayoutMap.get(safeTrim(layoutName).toLowerCase());
    if (!def) return null;
    const mode = selectModeForParticipantCount(def.modes, activeParticipantCount);
    if (!mode) return null;
    return buildGeometryFromMode(mode);
}

export const STANDARD_SELECTABLE_LAYOUTS = [
    '1:7',
    '2:21',
    '1:21',
    '1:33',
    '2x2',
    '3x3',
    '4x4',
    '1:0',
    'ac',
] as const;

export function getSelectableLayoutOptions(currentLayout?: string): string[] {
    const out: string[] = [...STANDARD_SELECTABLE_LAYOUTS];
    const seen = new Set<string>(out);
    for (const def of syncedCustomLayoutMap.values()) {
        if (!seen.has(def.name)) {
            seen.add(def.name);
            out.push(def.name);
        }
    }
    const trimmed = safeTrim(currentLayout);
    if (trimmed && !seen.has(trimmed)) {
        out.push(trimmed);
    }
    return out;
}

export function getCustomLayoutMaxSlots(layoutName: string): number | null {
    const def = syncedCustomLayoutMap.get(safeTrim(layoutName).toLowerCase());
    if (!def || def.modes.length === 0) return null;
    return Math.max(...def.modes.map((m) => m.constraints.max_slots));
}
