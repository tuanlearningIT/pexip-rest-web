import { PEXIP_DEVICES_GROUP_ID } from '@contracts/constants';
import type { AddressEntry } from '@contracts/cluster';
import type { RoomLifecycleStatus } from '@/types/pexipCalendar';
import type { PexipParticipant } from '@/types/layout';
import { safeTrim } from '@/utils/formatters';

export interface ParticipantSelectionFlags {
    count: number;
    hasWaiting: boolean;
    canMute: boolean;
    canUnmute: boolean;
    canMuteVideo: boolean;
    canUnmuteVideo: boolean;
    canAllowRxPresentation: boolean;
    canDenyRxPresentation: boolean;
    canPromoteHost: boolean;
    canDemoteGuest: boolean;
    hasRaisedHand: boolean;
    anySpotlighted: boolean;
    anyUnspotlighted: boolean;
}

/**
 * Tính toán đồng nhất 1-1 trạng thái enabled/disabled cho cả Toolbar (BatchActionsBar)
 * và Context Menu khi chọn 1 hoặc nhiều điểm cầu (Multi-selection):
 * - Nếu chọn nhiều người có trạng thái Mute/Unmute lẫn lộn -> cả canMute và canUnmute đều true.
 * - Nếu tất cả đều đã Mute -> canMute = false, canUnmute = true.
 */
export function resolveParticipantSelectionFlags(
    selected: ReadonlyArray<PexipParticipant>
): ParticipantSelectionFlags {
    let hasWaiting = false;
    let canMute = false;
    let canUnmute = false;
    let canMuteVideo = false;
    let canUnmuteVideo = false;
    let canAllowRxPresentation = false;
    let canDenyRxPresentation = false;
    let canPromoteHost = false;
    let canDemoteGuest = false;
    let hasRaisedHand = false;
    let anySpotlighted = false;
    let anyUnspotlighted = false;

    for (const p of selected) {
        if (String(p.service_type ?? '').toLowerCase() === 'waiting_room') {
            hasWaiting = true;
        }
        const muted = p.is_muted === 'YES' || Boolean(p.is_client_muted);
        if (muted) canUnmute = true;
        else canMute = true;

        if (p.is_video_muted) canUnmuteVideo = true;
        else canMuteVideo = true;

        const rxPolicy = String(p.rx_presentation_policy ?? 'ALLOW').toUpperCase();
        if (rxPolicy === 'DENY') canAllowRxPresentation = true;
        else canDenyRxPresentation = true;

        if (p.role === 'chair') canDemoteGuest = true;
        else canPromoteHost = true;

        if ((p.buzz_time ?? 0) > 0) hasRaisedHand = true;
        if ((p.spotlight ?? 0) > 0) anySpotlighted = true;
        else anyUnspotlighted = true;
    }

    return {
        count: selected.length,
        hasWaiting,
        canMute,
        canUnmute,
        canMuteVideo,
        canUnmuteVideo,
        canAllowRxPresentation,
        canDenyRxPresentation,
        canPromoteHost,
        canDemoteGuest,
        hasRaisedHand,
        anySpotlighted,
        anyUnspotlighted,
    };
}

/**
 * Quy tắc chọn dòng khi click chuột phải vào bảng hỗ trợ Multi-selection:
 * - Nếu dòng được chuột phải đã nằm trong tập đang chọn -> giữ nguyên tập chọn nhiều dòng.
 * - Nếu dòng chưa được chọn -> chuyển sang chọn riêng dòng đó.
 */
export function resolveRightClickSelection(
    currentSelected: ReadonlySet<string>,
    rightClickedUuid: string
): string[] {
    if (currentSelected.has(rightClickedUuid)) {
        return Array.from(currentSelected);
    }
    return [rightClickedUuid];
}

export interface CalendarEventMenuFlags {
    isCompleted: boolean;
    canOpenNow: boolean;
    canExtend: boolean;
    canOpenOpsConsole: boolean;
}

/**
 * Tính trạng thái bật/tắt đồng nhất cho menu ngữ cảnh sự kiện Lịch họp Pexip.
 */
export function resolveCalendarEventMenuFlags(
    status: RoomLifecycleStatus,
    vmrAlias?: string
): CalendarEventMenuFlags {
    const isCompleted = status === 'ended' || status === 'cancelled';
    return {
        isCompleted,
        canOpenNow: !isCompleted && status !== 'live',
        canExtend: !isCompleted,
        canOpenOpsConsole: Boolean(safeTrim(vmrAlias)) && status !== 'cancelled',
    };
}

/**
 * Xác định mục danh bạ chỉ đọc (đồng bộ từ Pexip Management Node) để đồng bộ
 * trạng thái khóa Sửa/Xóa giữa thanh công cụ dòng và Context Menu.
 */
export function isReadOnlyAddressEntry(
    entry: Pick<AddressEntry, 'source' | 'groupId'>
): boolean {
    return entry.source === 'pexip' || entry.groupId === PEXIP_DEVICES_GROUP_ID;
}
