export interface PersonalLayoutPresetOption {
    value: string;
    label: string;
    slots: number;
    cols: number;
}

export const PERSONAL_LAYOUT_OPTIONS: readonly PersonalLayoutPresetOption[] = [
    { value: '1:0', label: '1:0 (Toàn màn hình)', slots: 1, cols: 1 },
    { value: '1:1', label: '1:1 (2 ô ngang)', slots: 2, cols: 2 },
    { value: '2x2', label: '2x2 (4 ô đều)', slots: 4, cols: 2 },
    { value: '1:7', label: '1:7 (1 chính + 7 phụ)', slots: 8, cols: 4 },
    { value: '3x3', label: '3x3 (9 ô đều)', slots: 9, cols: 3 },
];

export function assignUniquePersonalSlot(
    currentMap: Record<number, string>,
    slotIndex: number,
    participantUuid: string
): Record<number, string> {
    const next: Record<number, string> = {};
    for (const [idxStr, existingUuid] of Object.entries(currentMap)) {
        const idx = Number(idxStr);
        if (idx === slotIndex) continue;
        if (participantUuid && existingUuid === participantUuid) continue;
        next[idx] = existingUuid;
    }
    if (participantUuid) {
        next[slotIndex] = participantUuid;
    }
    return next;
}

export function sanitizeSlotMapForHideSelf(
    currentMap: Record<number, string>,
    selfUuid: string,
    hideSelf: boolean
): Record<number, string> {
    if (!hideSelf) return currentMap;
    const next: Record<number, string> = {};
    for (const [idxStr, uuid] of Object.entries(currentMap)) {
        if (uuid !== selfUuid) next[Number(idxStr)] = uuid;
    }
    return next;
}
