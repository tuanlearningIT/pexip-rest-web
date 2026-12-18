import type {
    OverflowParticipantItem,
    PexipParticipant,
    PexipStageItem,
    RoomSlotsSnapshot,
} from '@/types/layout';
import { getSpotlightTimestamp, isEligibleParticipant } from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';

/** Tạo mảng `PexipStageItem[]` theo đúng thứ tự `order`, giữ lại giá trị `vad` hiện có từ `prevStage`. */
export function buildStageListFromOrder(
    order: readonly string[],
    prevStage: readonly PexipStageItem[]
): PexipStageItem[] {
    const vadByUuid = new Map(
        prevStage.map((item) => [safeTrim(item.participant_uuid).toLowerCase(), item.vad ?? 0])
    );
    return order.map((u, idx) => ({
        participant_uuid: u,
        stage_index: idx,
        vad: vadByUuid.get(safeTrim(u).toLowerCase()) ?? 0,
    }));
}

/**
 * Hợp nhất sự kiện SSE `stage` vào thứ tự sân khấu hiện tại:
 * - Khi không có ai đang nói (`vad === 100`): giữ nguyên thứ tự hiện tại, chỉ cập nhật `vad` (và trả về `prev` nếu không đổi).
 * - Khi có người đang nói ở PiP (`>= mainSlotCount`): đẩy lên Main Slot tự do (không Spotlight, không đang nói).
 */
export function mergeIncomingStageEvent(
    prev: PexipStageItem[],
    nextStage: PexipStageItem[],
    activeSpeakerUuids: readonly string[],
    vadByUuid: ReadonlyMap<string, number>,
    mainSlotCount: number,
    partMap: Readonly<Record<string, PexipParticipant>>
): PexipStageItem[] {
    if (prev.length === 0) {
        return nextStage;
    }

    const ordered: string[] = prev.map((item) => item.participant_uuid);
    const seen = new Set(ordered.map((u) => safeTrim(u).toLowerCase()));
    for (const item of nextStage) {
        const lower = safeTrim(item.participant_uuid).toLowerCase();
        if (lower && !seen.has(lower)) {
            seen.add(lower);
            ordered.push(item.participant_uuid);
        }
    }

    if (activeSpeakerUuids.length === 0) {
        const unchanged =
            ordered.length === prev.length &&
            prev.every(
                (item, idx) =>
                    item.participant_uuid === ordered[idx] &&
                    item.stage_index === idx &&
                    (item.vad ?? 0) === (vadByUuid.get(safeTrim(ordered[idx]).toLowerCase()) ?? 0)
            );
        if (unchanged) return prev;
        return ordered.map((u, idx) => ({
            participant_uuid: u,
            stage_index: idx,
            vad: vadByUuid.get(safeTrim(u).toLowerCase()) ?? 0,
        }));
    }

    for (const speakerUuid of activeSpeakerUuids) {
        const curIdx = ordered.findIndex((u) => safeTrim(u).toLowerCase() === speakerUuid);
        if (curIdx === -1 || curIdx < mainSlotCount) continue;

        const mainLimit = Math.min(mainSlotCount, ordered.length);
        let targetMainIdx = -1;
        for (let i = 0; i < mainLimit; i++) {
            const occUuid = ordered[i];
            const occPart = partMap[occUuid];
            const isOccSpotlit = occPart ? getSpotlightTimestamp(occPart) > 0 : false;
            const isOccSpeaking = Number(vadByUuid.get(safeTrim(occUuid).toLowerCase()) ?? 0) > 0;
            if (!isOccSpotlit && !isOccSpeaking) {
                targetMainIdx = i;
                break;
            }
        }

        if (targetMainIdx !== -1) {
            const displaced = ordered[targetMainIdx];
            const speakerActualUuid = ordered[curIdx];
            ordered[targetMainIdx] = speakerActualUuid;
            ordered.splice(curIdx, 1);
            ordered.splice(Math.min(mainSlotCount, ordered.length), 0, displaced);
        }
    }

    return ordered.map((u, idx) => ({
        participant_uuid: u,
        stage_index: idx,
        vad: vadByUuid.get(safeTrim(u).toLowerCase()) ?? 0,
    }));
}

export function computeParticipantSyncDiff(
    prevMap: Readonly<Record<string, PexipParticipant>>,
    synced: Readonly<Record<string, PexipParticipant>>
): { total: number; added: number; removed: number; updated: number } {
    const syncedUuids = new Set(Object.keys(synced));
    const prevUuids = new Set(Object.keys(prevMap));

    let added = 0;
    let updated = 0;
    for (const [uuid, p] of Object.entries(synced)) {
        if (!prevUuids.has(uuid)) {
            added += 1;
        } else {
            const oldP = prevMap[uuid];
            if (
                oldP.display_name !== p.display_name ||
                oldP.overlay_text !== p.overlay_text ||
                oldP.role !== p.role ||
                oldP.is_muted !== p.is_muted ||
                oldP.is_video_muted !== p.is_video_muted ||
                oldP.spotlight !== p.spotlight ||
                oldP.is_presenting !== p.is_presenting ||
                oldP.buzz_time !== p.buzz_time
            ) {
                updated += 1;
            }
        }
    }

    let removed = 0;
    for (const uuid of prevUuids) {
        if (!syncedUuids.has(uuid)) removed += 1;
    }

    return { total: syncedUuids.size, added, removed, updated };
}

export function prunePinnedSlotMap(
    prev: Record<number, string>,
    keepPredicate: (uuid: string) => boolean
): Record<number, string> {
    const cleaned: Record<number, string> = {};
    let changed = false;
    for (const [idxStr, pinnedUuid] of Object.entries(prev)) {
        if (keepPredicate(pinnedUuid)) cleaned[Number(idxStr)] = pinnedUuid;
        else changed = true;
    }
    return changed ? cleaned : prev;
}

export function deriveOverflowParticipants(
    snapshot: RoomSlotsSnapshot | null,
    participantList: readonly PexipParticipant[],
    pinnedSlotMap: Readonly<Record<number, string>>,
    selfUuid: string,
    botDisplayName: string
): OverflowParticipantItem[] {
    if (!snapshot) return [];
    const activeSet = new Set(snapshot.active_slots.map((s) => s.uuid));
    const pinnedSlotByUuid = new Map<string, number>();
    for (const [idxStr, uuid] of Object.entries(pinnedSlotMap)) {
        const idx = Number(idxStr);
        if (Number.isInteger(idx) && idx >= 0 && !pinnedSlotByUuid.has(uuid)) {
            pinnedSlotByUuid.set(uuid, idx);
        }
    }
    const queuedPosByUuid = new Map<string, number>();
    for (let idx = 0; idx < snapshot.queued_spotlight_uuids.length; idx++) {
        queuedPosByUuid.set(snapshot.queued_spotlight_uuids[idx], idx + 1);
    }
    const result: OverflowParticipantItem[] = [];
    for (let i = 0; i < participantList.length; i++) {
        const p = participantList[i];
        if (activeSet.has(p.uuid) || !isEligibleParticipant(p, selfUuid, botDisplayName)) {
            continue;
        }
        result.push({
            uuid: p.uuid,
            name: p.overlay_text || p.display_name,
            role: p.role,
            protocol: p.protocol ?? null,
            pinnedSlot: pinnedSlotByUuid.get(p.uuid),
            is_spotlighted: getSpotlightTimestamp(p) > 0,
            spotlight_queue_position: queuedPosByUuid.get(p.uuid),
        });
    }
    return result;
}
