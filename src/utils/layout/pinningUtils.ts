import type { PexipParticipant } from '../../types/layout';

export interface ReflowPinnedResult {
    changed: boolean;
    nextSlotMap: Record<number, string>;
    relocated: Array<{ uuid: string; fromSlot: number; toSlot: number }>;
    overflowed: Array<{ uuid: string; fromSlot: number }>;
}

function indexToLetters(n: number): string {
    let num = n;
    let result = '';
    do {
        result = String.fromCharCode(97 + (num % 26)) + result;
        num = Math.floor(num / 26) - 1;
    } while (num >= 0);
    return result;
}

/**
 * Co cụm (Auto-Reflow) danh sách slot đang pin khi đổi sang layout ít ô hơn:
 * - Giữ nguyên UUID nằm trong phạm vi `0 .. maxSlots - 1`.
 * - Các UUID bị tràn (`slot >= maxSlots`) được dồn vào các ô trống đầu tiên.
 */
export function reflowPinnedSlotMapForLayout(
    pinnedSlotMap: Record<number, string>,
    maxSlots: number,
    eligibleUuidSet?: ReadonlySet<string>
): ReflowPinnedResult {
    if (!Number.isInteger(maxSlots) || maxSlots <= 0) {
        return { changed: false, nextSlotMap: {}, relocated: [], overflowed: [] };
    }

    const sortedValid: Array<[number, string]> = [];
    const seenUuids = new Set<string>();

    const entries = Object.entries(pinnedSlotMap)
        .map(([idxStr, uuid]) => [Number(idxStr), uuid] as const)
        .filter(([idx, uuid]) => Number.isInteger(idx) && idx >= 0 && Boolean(uuid))
        .sort((a, b) => a[0] - b[0]);

    for (const [idx, uuid] of entries) {
        if (seenUuids.has(uuid)) continue;
        if (eligibleUuidSet && !eligibleUuidSet.has(uuid)) continue;
        seenUuids.add(uuid);
        sortedValid.push([idx, uuid]);
    }

    if (!sortedValid.some(([idx]) => idx >= maxSlots)) {
        return { changed: false, nextSlotMap: pinnedSlotMap, relocated: [], overflowed: [] };
    }

    const nextSlotMap: Record<number, string> = {};
    const outOfRange: Array<[number, string]> = [];

    for (const [idx, uuid] of sortedValid) {
        if (idx < maxSlots) {
            nextSlotMap[idx] = uuid;
        } else {
            outOfRange.push([idx, uuid]);
        }
    }

    const freeSlots: number[] = [];
    for (let i = 0; i < maxSlots; i++) {
        if (!(i in nextSlotMap)) freeSlots.push(i);
    }

    const relocated: Array<{ uuid: string; fromSlot: number; toSlot: number }> = [];
    const overflowed: Array<{ uuid: string; fromSlot: number }> = [];
    let freeCursor = 0;

    for (const [fromSlot, uuid] of outOfRange) {
        if (freeCursor < freeSlots.length) {
            const toSlot = freeSlots[freeCursor++];
            nextSlotMap[toSlot] = uuid;
            relocated.push({ uuid, fromSlot, toSlot });
        } else {
            overflowed.push({ uuid, fromSlot });
        }
    }

    return { changed: true, nextSlotMap, relocated, overflowed };
}

export function buildDynamicPinningPayload(
    slotMap: Record<number, string>,
    minMaxSlotIdx = 0
): {
    dynamic_pinning_config: {
        name: string;
        slots: Array<{ layout_groups: string[]; show_reserved: boolean }>;
        backfill: boolean;
        remove_self: boolean;
    };
} {
    const assignedIndices = Object.keys(slotMap).map(Number);
    const maxAssignedIdx = Math.max(...assignedIndices, minMaxSlotIdx, 0);

    // Regex Pexip layout_groups: ^(!<uuid>|[a-z_]{1,50})$
    const slots = Array.from({ length: maxAssignedIdx + 1 }, (_, idx) => {
        const uuidAtSlot = slotMap[idx];
        return {
            layout_groups: [
                uuidAtSlot ? `!${uuidAtSlot.toLowerCase()}` : `empty_slot_${indexToLetters(idx)}`,
            ],
            show_reserved: true,
        };
    });

    return {
        dynamic_pinning_config: {
            name: 'custom_slot_pinning',
            slots,
            backfill: true,
            remove_self: false,
        },
    };
}

export function parsePinningConfigToSlotMap(
    pinningConfig: unknown,
    participants?: Iterable<PexipParticipant>
): Record<number, string> {
    if (!pinningConfig || typeof pinningConfig !== 'object') return {};
    const cfg = pinningConfig as {
        slots?: Array<{ layout_groups?: string[] }>;
        pinning_config_dict?: { slots?: Array<{ layout_groups?: string[] }> } | null;
        dynamic_pinning_config?: { slots?: Array<{ layout_groups?: string[] }> } | null;
    };

    // Pexip Infinity Client REST API v2 (v42, trang 23): GET /get_pinning_config -> result.pinning_config_dict.slots
    const slots = Array.isArray(cfg.pinning_config_dict?.slots)
        ? cfg.pinning_config_dict.slots
        : Array.isArray(cfg.dynamic_pinning_config?.slots)
            ? cfg.dynamic_pinning_config.slots
            : Array.isArray(cfg.slots)
                ? cfg.slots
                : [];

    const participantsList = participants ? Array.from(participants) : [];
    const usedUuids = new Set<string>();
    const map: Record<number, string> = {};

    slots.forEach((slotObj, idx) => {
        const groups = slotObj?.layout_groups;
        if (!Array.isArray(groups)) return;
        const uuidEntry = groups.find(
            (g) => typeof g === 'string' && g.startsWith('!') && g.length > 1
        );
        if (uuidEntry) {
            const rawUuid = uuidEntry.slice(1);
            map[idx] = rawUuid;
            usedUuids.add(rawUuid.toLowerCase());
            return;
        }
        if (participantsList.length > 0) {
            const namedGroups = groups.filter(
                (g): g is string =>
                    typeof g === 'string' &&
                    g.length > 0 &&
                    !g.startsWith('empty_slot_') &&
                    g !== 'reserved_empty'
            );
            if (namedGroups.length === 0) return;
            const matched = participantsList.find(
                (p) =>
                    p.layout_group &&
                    namedGroups.includes(p.layout_group) &&
                    !usedUuids.has(p.uuid.toLowerCase())
            );
            if (matched) {
                map[idx] = matched.uuid;
                usedUuids.add(matched.uuid.toLowerCase());
            }
        }
    });
    return map;
}
