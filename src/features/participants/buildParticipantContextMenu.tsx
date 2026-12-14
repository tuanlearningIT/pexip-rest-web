import {
    ArrowRightLeft,
    Copy,
    Hand,
    Info,
    MessageSquareOff,
    Mic,
    MicOff,
    Monitor,
    MonitorOff,
    PhoneOff,
    Pin,
    RotateCw,
    ShieldCheck,
    Star,
    Trash2,
    Unlock,
    User,
    UserPlus,
    Video,
    VideoOff,
    VolumeX,
    X,
} from 'lucide-react';
import type { OpsParticipant, Role } from '@contracts/cluster';
import type { ParticipantSelectionFlags } from '@/components/context-menu/contextMenuActions';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import type { PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction, ClusterRoomOverview } from '@/types/pexip';

export type ParticipantMenuTarget =
    | { kind: 'empty' }
    | { kind: 'connecting'; row: OpsParticipant }
    | { kind: 'disconnected'; row: OpsParticipant }
    | { kind: 'live'; clickedUuid: string };

interface BuildParticipantMenuParams {
    target: ParticipantMenuTarget;
    selectedParticipants: PexipParticipant[];
    flags: ParticipantSelectionFlags;
    canControl: boolean;
    canDragToSlot: boolean;
    totalSlots: number;
    busy: boolean;
    otherRooms: ClusterRoomOverview[];
    onOpenInvite?: () => void;
    onGrantFloor?: (uuid: string) => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onRequestDisconnect: (uuids: string[]) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onQuickPinSlot?: (uuid: string, slotIndex: number) => void;
    onCancelDialing?: (alias: string) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onOpenProperties: (participant: PexipParticipant) => void;
}

export function buildParticipantContextMenu({
    target,
    selectedParticipants,
    flags,
    canControl,
    canDragToSlot,
    totalSlots,
    busy,
    otherRooms,
    onOpenInvite,
    onGrantFloor,
    onBatchAction,
    onRequestDisconnect,
    onBatchTransfer,
    onSetRoleParticipants,
    onToggleSpotlight,
    onQuickPinSlot,
    onCancelDialing,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onOpenProperties,
}: BuildParticipantMenuParams): ContextMenuEntry[] {
    if (target.kind === 'empty') {
        return [
            {
                id: 'new-participant',
                label: 'Mời điểm cầu mới (New Participant)...',
                icon: <UserPlus size={13} />,
                hint: 'Ctrl+I',
                disabled: !canControl || !onOpenInvite,
                onSelect: () => onOpenInvite?.(),
            },
        ];
    }

    if (target.kind === 'connecting') {
        const c = target.row;
        return [
            { kind: 'header', id: 'hdr-conn', label: `Đang gọi: ${c.displayName}` },
            {
                id: 'cancel-dial',
                label: 'Hủy cuộc gọi đang quay số',
                icon: <X size={13} />,
                danger: true,
                disabled: !canControl || !onCancelDialing,
                onSelect: () => onCancelDialing?.(c.alias),
            },
            {
                id: 'copy-conn-alias',
                label: 'Sao chép Địa chỉ (Copy Alias)',
                icon: <Copy size={13} />,
                onSelect: () => void navigator.clipboard?.writeText(c.alias),
            },
        ];
    }

    if (target.kind === 'disconnected') {
        const d = target.row;
        return [
            { kind: 'header', id: 'hdr-disc', label: `Đã ngắt: ${d.displayName}` },
            {
                id: 'reconnect',
                label: 'Kết nối lại (Connect / Dial-out)',
                icon: <RotateCw size={13} />,
                disabled: !canControl || busy || !onReconnectParticipants,
                onSelect: () => onReconnectParticipants?.([d.id]),
            },
            {
                id: 'copy-disc-alias',
                label: 'Sao chép Địa chỉ (Copy Alias)',
                icon: <Copy size={13} />,
                onSelect: () => void navigator.clipboard?.writeText(d.alias),
            },
            { kind: 'divider', id: 'div-disc' },
            {
                id: 'remove-kept',
                label: 'Xóa khỏi danh sách (Delete)',
                icon: <Trash2 size={13} />,
                danger: true,
                disabled: !canControl || !onRemoveKeptParticipants,
                onSelect: () => onRemoveKeptParticipants?.([d.id]),
            },
        ];
    }

    if (selectedParticipants.length === 0) return [];
    const uuids = selectedParticipants.map((p) => p.uuid);
    const single = selectedParticipants.length === 1 ? selectedParticipants[0] : null;
    const countSuffix = uuids.length > 1 ? ` (${uuids.length})` : '';
    const headerTitle = single
        ? single.overlay_text || single.display_name || single.uri || 'Điểm cầu'
        : `Đang chọn ${uuids.length} điểm cầu`;

    const slotChildren: ContextMenuEntry[] =
        single && canDragToSlot && totalSlots > 0 && onQuickPinSlot
            ? Array.from({ length: totalSlots }, (_, idx) => ({
                  id: `pin-slot-${idx}`,
                  label: `Ô hiển thị #${idx + 1}`,
                  onSelect: () => onQuickPinSlot(single.uuid, idx),
              }))
            : [];

    const transferChildren: ContextMenuEntry[] = otherRooms.map((r) => ({
        id: `tx-${r.key}`,
        label: `${r.name} (${r.primaryAlias})`,
        onSelect: () => onBatchTransfer(uuids, r.primaryAlias, 'guest'),
    }));

    const items: ContextMenuEntry[] = [
        { kind: 'header', id: 'hdr-live', label: headerTitle },
    ];

    if (flags.hasWaiting) {
        items.push(
            {
                id: 'admit-waiting',
                label: `Duyệt vào phòng họp${countSuffix}`,
                icon: <Unlock size={13} />,
                disabled: !canControl || busy,
                onSelect: () => onBatchAction(uuids, 'unlock'),
            },
            { kind: 'divider', id: 'div-wait' }
        );
    }

    if (single && flags.hasRaisedHand && onGrantFloor) {
        items.push({
            id: 'grant-floor',
            label: 'Cho phát biểu (Mở mic + Spotlight + Hạ tay)',
            icon: <Hand size={13} />,
            disabled: !canControl || busy,
            onSelect: () => onGrantFloor(single.uuid),
        });
    }

    items.push(
        {
            id: 'mute-audio',
            label: `Tắt tiếng (Mute Audio)${countSuffix}`,
            icon: <MicOff size={13} />,
            disabled: !canControl || busy || !flags.canMute,
            onSelect: () => onBatchAction(uuids, 'mute'),
        },
        {
            id: 'unmute-audio',
            label: `Mở tiếng (Unmute Audio)${countSuffix}`,
            icon: <Mic size={13} />,
            disabled: !canControl || busy || !flags.canUnmute,
            onSelect: () => onBatchAction(uuids, 'unmute'),
        },
        {
            id: 'block-audio',
            label: 'Chặn chiều nghe (Block Audio)',
            icon: <VolumeX size={13} />,
            disabled: true,
            tooltip: 'Pexip Client API chỉ hỗ trợ Tắt/Mở micro (Mute/Unmute)',
        },
        {
            id: 'suspend-video',
            label: `Tắt hình (Suspend Video)${countSuffix}`,
            icon: <VideoOff size={13} />,
            disabled: !canControl || busy || !flags.canMuteVideo,
            onSelect: () => onBatchAction(uuids, 'video_muted'),
        },
        {
            id: 'resume-video',
            label: `Mở hình (Resume Video)${countSuffix}`,
            icon: <Video size={13} />,
            disabled: !canControl || busy || !flags.canUnmuteVideo,
            onSelect: () => onBatchAction(uuids, 'video_unmuted'),
        },
        { kind: 'divider', id: 'div-role' },
        {
            id: 'role-chair',
            label: `Chuyển thành Chủ tọa (Host)${countSuffix}`,
            icon: <ShieldCheck size={13} />,
            disabled: !canControl || busy || !onSetRoleParticipants || !flags.canPromoteHost,
            onSelect: () => onSetRoleParticipants?.(uuids, 'chair'),
        },
        {
            id: 'role-guest',
            label: `Chuyển thành Thành viên (Guest)${countSuffix}`,
            icon: <User size={13} />,
            disabled: !canControl || busy || !onSetRoleParticipants || !flags.canDemoteGuest,
            onSelect: () => onSetRoleParticipants?.(uuids, 'guest'),
        },
        {
            id: 'spotlight-toggle',
            label:
                single && (single.spotlight ?? 0) > 0
                    ? 'Hủy Spotlight (Cancel Lecturer)'
                    : `Đặt làm Tiêu điểm / Spotlight${countSuffix}`,
            icon: <Star size={13} />,
            disabled: !canControl || busy || !onToggleSpotlight,
            onSelect: () => {
                if (!onToggleSpotlight) return;
                const turnOn = flags.anyUnspotlighted;
                for (const id of uuids) onToggleSpotlight(id, turnOn);
            },
        },
        {
            id: 'allow-rx-pres',
            label: `Cho phép nhận Trình chiếu${countSuffix}`,
            icon: <Monitor size={13} />,
            disabled: !canControl || busy || !flags.canAllowRxPresentation,
            onSelect: () => onBatchAction(uuids, 'allowrxpresentation'),
        },
        {
            id: 'deny-rx-pres',
            label: `Chặn nhận Trình chiếu${countSuffix}`,
            icon: <MonitorOff size={13} />,
            disabled: !canControl || busy || !flags.canDenyRxPresentation,
            onSelect: () => onBatchAction(uuids, 'denyrxpresentation'),
        },
        { kind: 'divider', id: 'div-move' },
        {
            id: 'pin-slot-sub',
            label: 'Ấn định Ô hiển thị (Video Forcing)',
            icon: <Pin size={13} />,
            disabled: slotChildren.length === 0 || busy,
            tooltip: !single
                ? 'Chỉ ghim ô layout khi chọn 1 điểm cầu'
                : slotChildren.length === 0
                  ? 'Bố cục Adaptive tự động sắp xếp ô'
                  : undefined,
            children: slotChildren.length > 0 ? slotChildren : undefined,
        },
        {
            id: 'move-conf-sub',
            label: `Điều chuyển sang phòng khác${countSuffix}`,
            icon: <ArrowRightLeft size={13} />,
            disabled: !canControl || busy || transferChildren.length === 0,
            tooltip:
                transferChildren.length === 0
                    ? 'Chưa có phòng VMR khác trong danh sách để điều chuyển'
                    : undefined,
            children: transferChildren.length > 0 ? transferChildren : undefined,
        },
        ...(onOpenInvite
            ? [
                  {
                      id: 'invite-more',
                      label: 'Mời điểm cầu mới (New Participant)...',
                      icon: <UserPlus size={13} />,
                      hint: 'Ctrl+I',
                      disabled: !canControl,
                      onSelect: () => onOpenInvite(),
                  } satisfies ContextMenuEntry,
              ]
            : []),
        {
            id: 'copy-uri',
            label: `Sao chép Địa chỉ / URI${countSuffix}`,
            icon: <Copy size={13} />,
            onSelect: () => {
                const text = selectedParticipants
                    .map((p) => p.uri || p.display_name || p.uuid)
                    .join('\n');
                void navigator.clipboard?.writeText(text);
            },
        },
        {
            id: 'send-dm',
            label: 'Gửi tin nhắn riêng tới Điểm cầu',
            icon: <MessageSquareOff size={13} />,
            disabled: true,
            tooltip: 'Pexip chỉ hỗ trợ gửi Tin nhắn / Banner tới toàn bộ phòng họp',
        },
        {
            id: 'participant-props',
            label: 'Thông số kỹ thuật (Participant Properties)...',
            icon: <Info size={13} />,
            disabled: !single,
            tooltip: !single ? 'Chọn 1 điểm cầu để xem thông số kênh truyền chi tiết' : undefined,
            onSelect: () => {
                if (single) onOpenProperties(single);
            },
        },
        { kind: 'divider', id: 'div-disc-live' },
        {
            id: 'disconnect-live',
            label: `Ngắt kết nối (Disconnect)${countSuffix}`,
            icon: <PhoneOff size={13} />,
            danger: true,
            disabled: !canControl || busy,
            onSelect: () => onRequestDisconnect(uuids),
        }
    );

    return items;
}
