import {
    ArrowRightLeft,
    Copy,
    Hand,
    Info,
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
    X,
} from 'lucide-react';
import type { TFunction } from 'i18next';
import type { OpsParticipant, Role } from '@contracts/cluster';
import type { ParticipantSelectionFlags } from '@/components/context-menu/contextMenuActions';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { StatusDot } from '@/components/StatusDot';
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
    t: TFunction;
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

export function opsRowToFallbackParticipant(row: OpsParticipant): PexipParticipant {
    return {
        uuid: row.id,
        display_name: row.displayName,
        overlay_text: row.displayName,
        uri: row.alias,
        role: row.role,
        service_type: row.state === 'connecting' ? 'connecting' : 'disconnected',
        protocol: row.protocol,
        call_direction: row.direction,
        is_muted: row.audioMuted ? 'YES' : 'NO',
        is_client_muted: row.audioMuted,
        is_video_muted: row.videoMuted,
        is_presenting: row.presenting ? 'YES' : 'NO',
        is_streaming_conference: row.isStreaming,
        spotlight: 0,
        start_time: row.connectTime ? Math.floor(row.connectTime / 1000) : undefined,
        vendor: row.vendor,
    };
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
    t,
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
                label: t('participants.ctx.inviteNew'),
                icon: <UserPlus size={13} className="text-[var(--badge-emerald-text)]" />,
                hint: 'Ctrl+I',
                disabled: !canControl || !onOpenInvite,
                onSelect: () => onOpenInvite?.(),
            },
        ];
    }

    if (target.kind === 'connecting') {
        const c = target.row;
        return [
            { kind: 'header', id: 'hdr-conn', label: t('participants.ctx.dialingHeader', { name: c.displayName }) },
            {
                id: 'cancel-dial',
                label: t('participants.ctx.cancelDialing'),
                icon: <X size={13} className="text-[var(--badge-red-text)]" />,
                danger: true,
                disabled: !canControl || !onCancelDialing,
                onSelect: () => onCancelDialing?.(c.alias),
            },
            {
                id: 'participant-props',
                label: t('participants.ctx.properties'),
                icon: <Info size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => onOpenProperties(opsRowToFallbackParticipant(c)),
            },
            {
                id: 'copy-conn-alias',
                label: t('participants.ctx.copyAlias'),
                icon: <Copy size={13} className="text-[var(--text-muted)]" />,
                onSelect: () => void navigator.clipboard?.writeText(c.alias),
            },
        ];
    }

    if (target.kind === 'disconnected') {
        const d = target.row;
        return [
            { kind: 'header', id: 'hdr-disc', label: t('participants.ctx.disconnectedHeader', { name: d.displayName }) },
            {
                id: 'reconnect',
                label: t('participants.ctx.reconnect'),
                icon: <RotateCw size={13} className="text-[var(--badge-emerald-text)]" />,
                disabled: !canControl || busy || !onReconnectParticipants,
                onSelect: () => onReconnectParticipants?.([d.id]),
            },
            {
                id: 'participant-props',
                label: t('participants.ctx.properties'),
                icon: <Info size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => onOpenProperties(opsRowToFallbackParticipant(d)),
            },
            {
                id: 'copy-disc-alias',
                label: t('participants.ctx.copyAlias'),
                icon: <Copy size={13} className="text-[var(--text-muted)]" />,
                onSelect: () => void navigator.clipboard?.writeText(d.alias),
            },
            { kind: 'divider', id: 'div-disc' },
            {
                id: 'remove-kept',
                label: t('participants.ctx.deleteFromList'),
                icon: <Trash2 size={13} className="text-[var(--badge-red-text)]" />,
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

    const slotChildren: ContextMenuEntry[] =
        single && canDragToSlot && totalSlots > 0 && onQuickPinSlot
            ? Array.from({ length: totalSlots }, (_, idx) => ({
                  id: `pin-slot-${idx}`,
                  label: t('participants.ctx.slotLabel', { slot: idx + 1 }),
                  icon: <Pin size={12} className="text-[var(--text-accent)]" />,
                  onSelect: () => onQuickPinSlot(single.uuid, idx),
              }))
            : [];

    const sortedOtherRooms = [...otherRooms].sort((a, b) => {
        if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
        if (a.participantCount !== b.participantCount) return b.participantCount - a.participantCount;
        return a.name.localeCompare(b.name);
    });

    const transferChildren: ContextMenuEntry[] = sortedOtherRooms.map((r) => {
        const liveLabel = t('participants.ctx.roomStatusLive');
        const standbyLabel = t('participants.ctx.roomStatusStandby');
        const statusHint = r.isActive
            ? r.participantCount > 0
                ? `${liveLabel} · ${r.participantCount}`
                : liveLabel
            : standbyLabel;
        const targetRole: 'guest' | 'chair' = r.allowGuests === false ? 'chair' : 'guest';
        return {
            id: `tx-${r.key}`,
            label: `${r.name} (${r.primaryAlias})`,
            icon: (
                <StatusDot
                    state={r.isActive ? 'online' : 'disconnected'}
                    size={7}
                    title={r.isActive ? liveLabel : standbyLabel}
                />
            ),
            hint: statusHint,
            hintClassName: r.isActive
                ? 'text-[var(--badge-emerald-text)] font-semibold'
                : 'text-[var(--text-dim)]',
            tooltip:
                r.allowGuests === false
                    ? `${r.name} (${r.primaryAlias}) · ${statusHint} · ${t('participants.transferHostOnlyBadge')}`
                    : `${r.name} (${r.primaryAlias}) · ${statusHint}`,
            onSelect: () => onBatchTransfer(uuids, r.primaryAlias, targetRole),
        };
    });

    const items: ContextMenuEntry[] = [
        {
            id: 'disconnect-live',
            label: t('participants.ctx.disconnect', { suffix: countSuffix }),
            icon: <PhoneOff size={14} className="text-[var(--badge-amber-text)]" />,
            danger: true,
            disabled: !canControl || busy,
            onSelect: () => onRequestDisconnect(uuids),
        },
        { kind: 'divider', id: 'div-media' },
    ];

    if (flags.hasWaiting) {
        items.push({
            id: 'admit-waiting',
            label: t('participants.ctx.admitWaiting', { suffix: countSuffix }),
            icon: <Unlock size={13} className="text-[var(--badge-emerald-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'unlock'),
        });
    }

    if (single && flags.hasRaisedHand && onGrantFloor) {
        items.push({
            id: 'grant-floor',
            label: t('participants.ctx.grantFloor'),
            icon: <Hand size={13} className="text-[var(--badge-amber-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onGrantFloor(single.uuid),
        });
    }

    // Merged Audio Mic toggle (shows single contextual action for 1/uniform selection, both only for mixed multi-select)
    if (flags.canUnmute) {
        items.push({
            id: 'unmute-audio',
            label: t('participants.ctx.unmuteAudio', { suffix: countSuffix }),
            icon: <Mic size={13} className="text-[var(--badge-emerald-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'unmute'),
        });
    }
    if (flags.canMute) {
        items.push({
            id: 'mute-audio',
            label: t('participants.ctx.muteAudio', { suffix: countSuffix }),
            icon: <MicOff size={13} className="text-[var(--badge-red-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'mute'),
        });
    }

    // Merged Video Camera toggle
    if (flags.canUnmuteVideo) {
        items.push({
            id: 'resume-video',
            label: t('participants.ctx.resumeVideo', { suffix: countSuffix }),
            icon: <Video size={13} className="text-[var(--badge-emerald-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'video_unmuted'),
        });
    }
    if (flags.canMuteVideo) {
        items.push({
            id: 'suspend-video',
            label: t('participants.ctx.suspendVideo', { suffix: countSuffix }),
            icon: <VideoOff size={13} className="text-[var(--badge-red-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'video_muted'),
        });
    }

    const isSingleSpotlighted = Boolean(single && (single.spotlight ?? 0) > 0);
    items.push(
        { kind: 'divider', id: 'div-role' },
        {
            id: 'spotlight-toggle',
            label: isSingleSpotlighted
                ? t('participants.ctx.cancelSpotlight')
                : t('participants.ctx.setSpotlight', { suffix: countSuffix }),
            icon: (
                <Star
                    size={13}
                    className="text-[var(--badge-amber-text)]"
                    fill="none"
                />
            ),
            disabled: !canControl || busy || !onToggleSpotlight,
            onSelect: () => {
                if (!onToggleSpotlight) return;
                const turnOn = flags.anyUnspotlighted;
                for (const id of uuids) onToggleSpotlight(id, turnOn);
            },
        }
    );

    // Merged Rx Presentation toggle
    if (flags.canAllowRxPresentation) {
        items.push({
            id: 'allow-rx-pres',
            label: t('participants.ctx.allowRxPres', { suffix: countSuffix }),
            icon: <Monitor size={13} className="text-[var(--text-accent)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'allowrxpresentation'),
        });
    }
    if (flags.canDenyRxPresentation) {
        items.push({
            id: 'deny-rx-pres',
            label: t('participants.ctx.denyRxPres', { suffix: countSuffix }),
            icon: <MonitorOff size={13} className="text-[var(--badge-amber-text)]" />,
            disabled: !canControl || busy,
            onSelect: () => onBatchAction(uuids, 'denyrxpresentation'),
        });
    }

    // Merged Role toggle (Chủ tọa <-> Khách)
    if (onSetRoleParticipants) {
        if (flags.canPromoteHost) {
            items.push({
                id: 'role-chair',
                label: t('participants.ctx.roleChair', { suffix: countSuffix }),
                icon: <ShieldCheck size={13} className="text-[var(--text-accent)]" />,
                disabled: !canControl || busy,
                onSelect: () => onSetRoleParticipants(uuids, 'chair'),
            });
        }
        if (flags.canDemoteGuest) {
            items.push({
                id: 'role-guest',
                label: t('participants.ctx.roleGuest', { suffix: countSuffix }),
                icon: <User size={13} className="text-[var(--text-secondary)]" />,
                disabled: !canControl || busy,
                onSelect: () => onSetRoleParticipants(uuids, 'guest'),
            });
        }
    }

    items.push(
        { kind: 'divider', id: 'div-move' },
        {
            id: 'pin-slot-sub',
            label: t('participants.ctx.pinSlotSub'),
            icon: <Pin size={13} className="text-[var(--text-accent)]" />,
            disabled: slotChildren.length === 0 || busy,
            tooltip: !single
                ? t('participants.ctx.pinSlotSingleTip')
                : slotChildren.length === 0
                  ? t('participants.ctx.pinSlotAdaptiveTip')
                  : undefined,
            children: slotChildren.length > 0 ? slotChildren : undefined,
        },
        {
            id: 'move-conf-sub',
            label: t('participants.ctx.moveConfSub', { suffix: countSuffix }),
            icon: <ArrowRightLeft size={13} className="text-[var(--text-accent)]" />,
            disabled: !canControl || busy || transferChildren.length === 0,
            tooltip:
                transferChildren.length === 0
                    ? t('participants.ctx.moveConfEmptyTip')
                    : undefined,
            children: transferChildren.length > 0 ? transferChildren : undefined,
        },
        {
            id: 'participant-props',
            label: t('participants.ctx.properties'),
            icon: <Info size={13} className="text-[var(--text-accent)]" />,
            disabled: !single,
            tooltip: !single ? t('participants.ctx.propertiesTip') : undefined,
            onSelect: () => {
                if (single) onOpenProperties(single);
            },
        },
        { kind: 'divider', id: 'div-extra' },
        {
            id: 'copy-uri',
            label: t('participants.ctx.copyUri', { suffix: countSuffix }),
            icon: <Copy size={13} className="text-[var(--text-muted)]" />,
            onSelect: () => {
                const text = selectedParticipants
                    .map((p) => p.uri || p.display_name || p.uuid)
                    .join('\n');
                void navigator.clipboard?.writeText(text);
            },
        }
    );

    return items;
}
