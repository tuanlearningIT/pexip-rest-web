import type {
    ActiveSlotItem,
    LayoutGeometry,
    PexipParticipant,
    PexipStageItem,
    RoomSlotsSnapshot,
    SlotType,
    SpotlightState,
} from '../../types/layout';
import {
    getMainSlotCount,
    getSpotlightTimestamp,
    isAdaptiveLayout,
    isEligibleParticipant,
    isParticipantVideoOff,
} from './layoutMetadata';

export interface CalculateRoomSlotsParams {
    conferenceAlias: string;
    participants: Iterable<PexipParticipant>;
    stageList: PexipStageItem[];
    currentView: string;
    geometry: LayoutGeometry;
    pinnedSlotMap?: Record<number, string> | null;
    layoutParticipants?: string[];
    restoredOrderUuids?: string[];
    videoDemotedUuids?: string[];
    stickyRecencyMap?: Record<string, number>;
    selfUuid?: string | null;
    botDisplayName?: string;
    layoutTriggerCount?: number;
    isSameLayout?: boolean;
    lastLayoutTriggeredAt?: string | null;
    lastLayoutTriggeredBy?: string | null;
}

/**
 * Ánh xạ trực tiếp vị trí hiển thị cho mọi layout có từ 1 đến N ô chính (`mainSlotCount`):
 * - Tuyệt đối KHÔNG đoán vị trí hay dùng cache spotlight cục bộ.
 * - Vị trí ô (`slotIndex`) bám trực tiếp theo nguồn thật từ Pexip MCU:
 *   1. Pinning (`set_pinning_config` / `get_pinning_config`) khi có pin cố định trên layout không-adaptive.
 *   2. SSE `layout.participants` khi có luồng media WebRTC (Live Monitor).
 *   3. SSE `stage` (`stage.slice(0, N)` = Main Slots 1..N, `stage.slice(N)` = PiP Slots).
 * - Tách bạch hoàn toàn vị trí ô (`slot`) với trạng thái Spotlight (`spotlight_state`):
 *   - Ở Main Slot + `spotlight > 0` -> `active_main`
 *   - Ở Main Slot + không spotlight -> `none` (VAD / Speaker tự do)
 *   - Ở PiP Slot (hoặc ngoài khung) + `spotlight > 0` -> `queued_pip` (Hàng đợi Spotlight)
 */
export function calculateRoomSlots({
    conferenceAlias,
    participants,
    stageList,
    currentView,
    geometry,
    pinnedSlotMap,
    layoutParticipants = [],
    restoredOrderUuids = [],
    videoDemotedUuids = [],
    stickyRecencyMap = {},
    selfUuid,
    botDisplayName,
    layoutTriggerCount,
    isSameLayout,
    lastLayoutTriggeredAt,
    lastLayoutTriggeredBy,
}: CalculateRoomSlotsParams): RoomSlotsSnapshot {
    const maxSlots = geometry.maxSlots || 8;
    const allParticipants = Array.from(participants);
    const adaptive = isAdaptiveLayout(currentView);
    const mainSlotCount = Math.min(maxSlots, getMainSlotCount(currentView, geometry));

    const eligible = allParticipants.filter((p) =>
        isEligibleParticipant(p, selfUuid, botDisplayName)
    );

    const eligibleByUuid = new Map<string, PexipParticipant>();
    const eligibleByLowerUuid = new Map<string, PexipParticipant>();
    for (const p of eligible) {
        eligibleByUuid.set(p.uuid, p);
        eligibleByLowerUuid.set(p.uuid.toLowerCase(), p);
    }

    // Chuẩn hóa mảng `stage` thật từ SSE theo đúng `stage_index` tăng dần (0 -> N-1 -> N...)
    const sortedStage = [...stageList]
        .filter((item) => eligibleByLowerUuid.has(item.participant_uuid.trim().toLowerCase()))
        .sort((a, b) => (a.stage_index ?? Number.MAX_SAFE_INTEGER) - (b.stage_index ?? Number.MAX_SAFE_INTEGER));

    const stageMap = new Map<string, { item: PexipStageItem; rank: number }>();
    sortedStage.forEach((item, idx) => {
        const matched = eligibleByLowerUuid.get(item.participant_uuid.trim().toLowerCase());
        if (matched && !stageMap.has(matched.uuid)) {
            stageMap.set(matched.uuid, {
                item,
                rank: item.stage_index ?? idx,
            });
        }
    });

    const demotedRankMap = new Map<string, number>();
    videoDemotedUuids.forEach((uuid, idx) => {
        demotedRankMap.set(uuid, idx);
    });

    const restoredRankMap = new Map<string, number>();
    restoredOrderUuids.forEach((rawUuid, idx) => {
        const lower = rawUuid.trim().toLowerCase();
        if (!lower) return;
        const matched = eligibleByLowerUuid.get(lower);
        if (matched && !restoredRankMap.has(matched.uuid)) {
            restoredRankMap.set(matched.uuid, idx);
        }
    });

    // Thứ tự nền từ MCU: `stage` live -> `demoted` -> vị trí MCU đã lưu của phòng (`restoredOrderUuids`) -> `last_spoken_time` (>= 0) -> `start_time` mới nhất
    const sortByMcuStageOrder = (a: PexipParticipant, b: PexipParticipant): number => {
        const rankA = stageMap.get(a.uuid)?.rank ?? Number.MAX_SAFE_INTEGER;
        const rankB = stageMap.get(b.uuid)?.rank ?? Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) return rankA - rankB;

        const aDemoted = demotedRankMap.get(a.uuid);
        const bDemoted = demotedRankMap.get(b.uuid);
        if (aDemoted !== undefined || bDemoted !== undefined) {
            if (aDemoted === undefined) return -1;
            if (bDemoted === undefined) return 1;
            if (aDemoted !== bDemoted) return aDemoted - bDemoted;
        }

        const restoredA = restoredRankMap.get(a.uuid);
        const restoredB = restoredRankMap.get(b.uuid);
        if (restoredA !== undefined || restoredB !== undefined) {
            if (restoredA === undefined) return 1;
            if (restoredB === undefined) return -1;
            if (restoredA !== restoredB) return restoredA - restoredB;
        }

        const spokenA =
            typeof a.last_spoken_time === 'number' &&
                Number.isFinite(a.last_spoken_time) &&
                a.last_spoken_time >= 0
                ? a.last_spoken_time
                : Number.POSITIVE_INFINITY;
        const spokenB =
            typeof b.last_spoken_time === 'number' &&
                Number.isFinite(b.last_spoken_time) &&
                b.last_spoken_time >= 0
                ? b.last_spoken_time
                : Number.POSITIVE_INFINITY;
        if (spokenA !== spokenB) return spokenA - spokenB;

        return (b.start_time ?? 0) - (a.start_time ?? 0);
    };

    const mcuOrderedParticipants: PexipParticipant[] = [];
    const seenMcuUuids = new Set<string>();
    for (const rawUuid of layoutParticipants) {
        const lower = rawUuid.trim().toLowerCase();
        if (!lower) continue;
        const p = eligibleByLowerUuid.get(lower);
        if (!p || seenMcuUuids.has(p.uuid)) continue;
        seenMcuUuids.add(p.uuid);
        mcuOrderedParticipants.push(p);
    }

    const allValidPinnedEntries = adaptive
        ? []
        : Object.entries(pinnedSlotMap ?? {})
            .map(([idxStr, uuid]) => [Number(idxStr), uuid] as const)
            .filter(([idx, uuid]) => Number.isInteger(idx) && idx >= 0 && eligibleByUuid.has(uuid));

    // Bước 1: Xác định vị trí từng ô (`slotIndex -> { participant, baseSource }`) thuần từ dữ liệu MCU
    const assignedSlots = new Map<
        number,
        { participant: PexipParticipant; baseSource: 'pinned' | 'mcu_layout' | 'stage' | 'participant_order' }
    >();
    const empty_slots: number[] = [];

    if (allValidPinnedEntries.length > 0) {
        const pinnedUuidSet = new Set<string>();
        let maxPinnedIdx = -1;

        for (const [idx, uuid] of allValidPinnedEntries) {
            const p = eligibleByUuid.get(uuid);
            if (!p || pinnedUuidSet.has(uuid)) continue;
            pinnedUuidSet.add(uuid);
            if (idx > maxPinnedIdx) maxPinnedIdx = idx;
            if (idx < maxSlots) {
                assignedSlots.set(idx, { participant: p, baseSource: 'pinned' });
            }
        }

        const unpinned = eligible
            .filter((p) => !pinnedUuidSet.has(p.uuid))
            .sort(sortByMcuStageOrder);

        let unpinnedCursor = 0;
        for (let idx = 0; idx < maxSlots; idx++) {
            if (assignedSlots.has(idx)) continue;
            if (idx > maxPinnedIdx && unpinnedCursor < unpinned.length) {
                const newcomer = unpinned[unpinnedCursor++];
                assignedSlots.set(idx, {
                    participant: newcomer,
                    baseSource: stageMap.has(newcomer.uuid) ? 'stage' : 'participant_order',
                });
            } else {
                empty_slots.push(idx);
            }
        }
    } else if (mcuOrderedParticipants.length > 0) {
        const remaining = eligible
            .filter((p) => !seenMcuUuids.has(p.uuid))
            .sort(sortByMcuStageOrder);
        const combined = [...mcuOrderedParticipants, ...remaining];

        for (let idx = 0; idx < maxSlots; idx++) {
            const p = combined[idx];
            if (!p) {
                empty_slots.push(idx);
                continue;
            }
            assignedSlots.set(idx, {
                participant: p,
                baseSource: seenMcuUuids.has(p.uuid) ? 'mcu_layout' : 'participant_order',
            });
        }
    } else {
        // Realtime 0ms cho mọi layout có 1..N ô chính khi chạy API-only (chưa bật Live Monitor WebRTC):
        // - Khởi tạo vị trí gốc từ SSE `stage` (và `last_spoken_time` / `start_time`).
        // - Khi có Spotlight (theo thứ tự thời điểm bật cũ -> mới):
        //   1. Nếu người đó ĐANG nằm ở 1 ô chính chưa khóa (0 .. N-1) -> giữ nguyên ô chính đó và khóa lại.
        //   2. Nếu người đó đang ở ô phụ (>= N):
        //      - Còn ô chính chưa khóa -> chọn ô chính "sạch" (không sticky) có chỉ số NHỎ NHẤT (Slot 1 -> Slot 2 -> ... -> Slot N);
        //        nếu mọi ô chính chưa khóa đều đang sticky thì chọn ô sticky cũ nhất.
        //        Giữ yên các ô chính khác và đẩy người bị thay xuống đầu vùng ô phụ (index N).
        //      - Cả N ô chính đã kín Spotlight -> KHÔNG đẩy người cũ ra theo FIFO;
        //        đưa người thứ N+1 lên đầu vùng ô phụ (N, N+1...) với trạng thái "Đang chờ Spotlight (Queued)".
        const baseOrder = [...eligible].sort(sortByMcuStageOrder);
        const currentSlots: PexipParticipant[] = [...baseOrder];

        if (!adaptive) {
            const lockedSlotIndices = new Set<number>();
            const spotlitInOrder = eligible
                .filter((p) => getSpotlightTimestamp(p) > 0)
                .sort((a, b) => getSpotlightTimestamp(a) - getSpotlightTimestamp(b));

            for (const sp of spotlitInOrder) {
                const curIdx = currentSlots.findIndex((p) => p.uuid === sp.uuid);
                if (curIdx === -1) continue;

                // Đã nằm sẵn ở ô chính chưa khóa -> giữ nguyên ô chính đó
                if (curIdx < mainSlotCount && !lockedSlotIndices.has(curIdx)) {
                    lockedSlotIndices.add(curIdx);
                    continue;
                }

                const unlockedMainIndices: number[] = [];
                const mainLimit = Math.min(mainSlotCount, currentSlots.length);
                for (let i = 0; i < mainLimit; i++) {
                    if (!lockedSlotIndices.has(i)) unlockedMainIndices.push(i);
                }

                if (unlockedMainIndices.length > 0) {
                    // Ưu tiên ô chính "sạch" (stickySeq === 0) có chỉ số nhỏ nhất (Slot 1 -> Slot 2 -> ... -> Slot N);
                    // nếu tất cả đều sticky thì chọn ô có stickySeq nhỏ nhất (sticky cũ nhất), tie-break theo chỉ số nhỏ nhất.
                    let targetIdx = unlockedMainIndices[0];
                    let bestSticky = stickyRecencyMap[currentSlots[targetIdx].uuid] ?? 0;

                    for (let k = 1; k < unlockedMainIndices.length; k++) {
                        const candIdx = unlockedMainIndices[k];
                        const candSticky = stickyRecencyMap[currentSlots[candIdx].uuid] ?? 0;
                        if (candSticky < bestSticky) {
                            targetIdx = candIdx;
                            bestSticky = candSticky;
                        }
                    }

                    const displaced = currentSlots[targetIdx];
                    currentSlots[targetIdx] = sp;
                    currentSlots.splice(curIdx, 1);
                    const insertThumbIdx = Math.min(mainSlotCount, currentSlots.length);
                    currentSlots.splice(insertThumbIdx, 0, displaced);
                    lockedSlotIndices.add(targetIdx);
                } else {
                    // Cả N ô chính đều đã kín Spotlight -> giữ nguyên N ô chính (không FIFO),
                    // xếp người thứ N+1 vào hàng đợi ở ô phụ đầu tiên chưa khóa (N, N+1...)
                    let targetIdx = mainSlotCount;
                    while (lockedSlotIndices.has(targetIdx)) {
                        targetIdx += 1;
                    }
                    if (curIdx !== targetIdx) {
                        currentSlots.splice(curIdx, 1);
                        currentSlots.splice(Math.min(targetIdx, currentSlots.length), 0, sp);
                    }
                    lockedSlotIndices.add(targetIdx);
                }
            }
        }

        for (let idx = 0; idx < maxSlots; idx++) {
            const p = currentSlots[idx];
            if (!p) {
                empty_slots.push(idx);
                continue;
            }
            assignedSlots.set(idx, {
                participant: p,
                baseSource: stageMap.has(p.uuid) ? 'stage' : 'participant_order',
            });
        }
    }

    // Bước 2: Tách bạch vị trí ô với trạng thái Spotlight & tính hàng đợi Spotlight (Queued Spotlight)
    // Chỉ coi điểm cầu ở ô phụ/ngoài khung có `spotlight > 0` là "Hàng đợi Spotlight (Queued)"
    // KHI VÀ CHỈ KHI cả N ô chính (0 .. mainSlotCount - 1) đều thực sự đang có Spotlight chiếm chỗ.
    const mainSlotUuidSet = new Set<string>();
    let mainSpotlitCount = 0;
    for (let idx = 0; idx < mainSlotCount; idx++) {
        const entry = assignedSlots.get(idx);
        if (entry) {
            mainSlotUuidSet.add(entry.participant.uuid);
            if (getSpotlightTimestamp(entry.participant) > 0) {
                mainSpotlitCount += 1;
            }
        }
    }

    const allMainSlotsSpotlit =
        !adaptive && mainSlotCount > 0 && mainSpotlitCount >= mainSlotCount;

    const queuedSpotlitParticipants = allMainSlotsSpotlit
        ? eligible
            .filter((p) => getSpotlightTimestamp(p) > 0 && !mainSlotUuidSet.has(p.uuid))
            .sort((a, b) => getSpotlightTimestamp(a) - getSpotlightTimestamp(b))
        : [];

    const queuedSpotlightUuids = queuedSpotlitParticipants.map((p) => p.uuid);
    const queuedSpotlightPosByUuid = new Map<string, number>();
    queuedSpotlitParticipants.forEach((p, idx) => {
        queuedSpotlightPosByUuid.set(p.uuid, idx + 1);
    });

    // Bước 3: Dựng danh sách `active_slots`, `main_slots`, `pip_slots`
    const active_slots: ActiveSlotItem[] = [];
    const main_slots: ActiveSlotItem[] = [];
    const pip_slots: ActiveSlotItem[] = [];

    for (let idx = 0; idx < maxSlots; idx++) {
        const entry = assignedSlots.get(idx);
        if (!entry) continue;

        const { participant: p, baseSource } = entry;
        const stageEntry = stageMap.get(p.uuid)?.item;
        const slot_type: SlotType = idx < mainSlotCount ? 'main' : 'pip';
        const isSpotlit = getSpotlightTimestamp(p) > 0;
        const spotlight_state: SpotlightState =
            adaptive || !isSpotlit
                ? 'none'
                : slot_type === 'main'
                    ? 'active_main'
                    : allMainSlotsSpotlit
                        ? 'queued_pip'
                        : 'none';

        let reason: ActiveSlotItem['reason'];
        if (baseSource === 'pinned') {
            reason = 'pinned';
        } else if (spotlight_state === 'active_main') {
            reason = 'spotlight';
        } else if (spotlight_state === 'queued_pip') {
            reason = 'spotlight_queued';
        } else if (baseSource === 'mcu_layout') {
            reason = 'mcu_layout';
        } else if (baseSource === 'stage') {
            reason = 'active_speaker';
        } else {
            reason = 'participant_order';
        }

        const isMuted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
        const item: ActiveSlotItem = {
            slot: idx,
            slot_type,
            uuid: p.uuid,
            name: p.overlay_text || p.display_name,
            address: p.uri || p.local_alias || null,
            protocol: p.protocol ?? null,
            role: p.role,
            reason,
            is_speaking:
                !isMuted &&
                ((stageEntry ? Number(stageEntry.vad ?? 0) > 0 : false) || Number(p.vad ?? 0) > 0),
            is_muted: isMuted,
            is_video_muted: isParticipantVideoOff(p),
            is_spotlighted: isSpotlit,
            spotlight_state,
            spotlight_queue_position:
                spotlight_state === 'queued_pip'
                    ? queuedSpotlightPosByUuid.get(p.uuid)
                    : undefined,
            is_presenting: p.is_presenting === 'YES',
            hand_raised: (p.buzz_time ?? 0) > 0,
            start_time: p.start_time,
        };

        active_slots.push(item);
        if (slot_type === 'main') main_slots.push(item);
        else pip_slots.push(item);
    }

    return {
        room: conferenceAlias,
        layout: currentView,
        total_slots: maxSlots,
        main_slot_count: mainSlotCount,
        active_slots,
        main_slots,
        pip_slots,
        empty_slots,
        queued_spotlight_uuids: queuedSpotlightUuids,
        layout_trigger_count: layoutTriggerCount,
        is_same_layout: isSameLayout,
        last_layout_triggered_at: lastLayoutTriggeredAt,
        last_layout_triggered_by: lastLayoutTriggeredBy,
    };
}
