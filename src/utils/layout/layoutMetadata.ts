import { isInternalCallTag, PEXIP_OPS_CALL_TAG } from '../../../shared/constants';
import type { LayoutGeometry, PexipParticipant, RequestedLayoutObject } from '../../types/layout';

const KNOWN_LAYOUT_MAX_SLOTS: Readonly<Record<string, number>> = {
    '1:0': 1,
    '1:1': 2,
    '4:0': 4,
    '2x2': 4,
    '1:7': 8,
    '9:0': 9,
    '3x3': 9,
    one_main_nine_around: 10,
    two_mains_eight_around: 10,
    '5:7': 12,
    ac: 12,
    one_main_twelve_around: 13,
    '16:0': 16,
    '4x4': 16,
    '1:21': 22,
    '2:21': 23,
    '25:0': 25,
    '5x5': 25,
    '1:33': 34,
};

const KNOWN_MAIN_SLOT_COUNTS: Readonly<Record<string, number>> = {
    '1:0': 1,
    '1:7': 1,
    '1:21': 1,
    '1:33': 1,
    one_main_nine_around: 1,
    one_main_twelve_around: 1,
    '1:1': 2,
    '2:21': 2,
    two_mains_eight_around: 2,
    '4:0': 4,
    '2x2': 4,
    '9:0': 9,
    '3x3': 9,
    '16:0': 16,
    '4x4': 16,
    '25:0': 25,
    '5x5': 25,
};

const ADAPTIVE_LAYOUTS = new Set([
    'ac',
    '5:7',
    'adaptive',
    'ac_presentation_in_mix',
    'ac_presentation_in_mix_group',
    'teams',
    'teams_focus',
]);

const ELIGIBLE_SERVICE_TYPES = new Set(['conference', 'lecture', 'gateway']);

export { PEXIP_OPS_CALL_TAG };

export function isAdaptiveLayout(layoutName: string): boolean {
    return ADAPTIVE_LAYOUTS.has(layoutName.trim().toLowerCase());
}

export function getMainSlotCount(layoutName: string, geometry?: LayoutGeometry): number {
    const normalized = layoutName.trim().toLowerCase();
    const known = KNOWN_MAIN_SLOT_COUNTS[normalized];
    if (typeof known === 'number' && known > 0) return known;

    if (geometry && geometry.rects.length > 0) {
        const areas = geometry.rects.map((r) => Math.max(0, r.width * r.height));
        const maxArea = Math.max(...areas);
        if (maxArea > 0) {
            const count = areas.filter((area) => area >= maxArea * 0.85).length;
            if (count > 0) return count;
        }
    }

    return 1;
}

export function isMultiMainLayout(layoutName: string, geometry?: LayoutGeometry): boolean {
    return getMainSlotCount(layoutName, geometry) > 1;
}

export function getMaxSlotsForLayout(
    layoutName: string,
    layoutGeometries?: Record<string, LayoutGeometry>
): number | null {
    const geom = layoutGeometries?.[layoutName];
    if (geom && geom.maxSlots > 0) return geom.maxSlots;
    const known = KNOWN_LAYOUT_MAX_SLOTS[layoutName];
    return typeof known === 'number' && known > 0 ? known : null;
}

export function extractRequestedLayouts(requestedLayout: unknown): {
    chairLayout?: string;
    guestLayout?: string;
} {
    if (typeof requestedLayout === 'string' && requestedLayout.trim()) {
        return { chairLayout: requestedLayout.trim() };
    }
    if (typeof requestedLayout === 'object' && requestedLayout !== null) {
        const obj = requestedLayout as RequestedLayoutObject;
        return {
            chairLayout: obj.primary_screen?.chair_layout,
            guestLayout: obj.primary_screen?.guest_layout,
        };
    }
    return {};
}

export function getSpotlightTimestamp(
    participant: Pick<PexipParticipant, 'spotlight'>
): number {
    const raw = participant.spotlight as unknown;
    if (typeof raw === 'number') {
        return Number.isFinite(raw) && raw > 0 ? raw : 0;
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = Number(raw);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    return 0;
}

export function isParticipantVideoOff(participant: PexipParticipant): boolean {
    return (
        Boolean(participant.is_video_muted) ||
        (participant.is_video_call !== undefined && participant.is_video_call !== 'YES')
    );
}

export function isInternalApiBot(
    participant: Pick<
        PexipParticipant,
        | 'uuid'
        | 'display_name'
        | 'protocol'
        | 'service_type'
        | 'call_tag'
        | 'has_media'
        | 'is_video_call'
        | 'is_audio_only_call'
    >,
    selfUuid?: string | null,
    botDisplayName?: string
): boolean {
    const protocol = String(participant.protocol ?? '').toLowerCase();
    const serviceType = String(participant.service_type ?? '').toLowerCase();
    const callTag = String(participant.call_tag ?? '').trim();
    const hasActiveMedia =
        participant.has_media === true ||
        participant.is_video_call === 'YES' ||
        participant.is_audio_only_call === 'YES';
    // Chỉ coi là bot điều khiển API khi thực sự dùng protocol/service_type = 'api' và hoàn toàn không có media
    const isApiOnlyNoMedia = (protocol === 'api' || serviceType === 'api') && !hasActiveMedia;

    return (
        (Boolean(selfUuid) && participant.uuid === selfUuid) ||
        (Boolean(botDisplayName) && participant.display_name === botDisplayName) ||
        isInternalCallTag(callTag) ||
        isApiOnlyNoMedia
    );
}

export function isEligibleParticipant(
    participant: PexipParticipant,
    selfUuid?: string | null,
    botDisplayName?: string
): boolean {
    if (isInternalApiBot(participant, selfUuid, botDisplayName)) return false;
    const hasNoMediaAtAll =
        participant.has_media === false &&
        participant.is_video_call !== 'YES' &&
        participant.is_audio_only_call !== 'YES';
    if (hasNoMediaAtAll) return false;
    if (participant.is_streaming_conference || participant.is_on_hold) return false;
    const serviceType = String(participant.service_type ?? '').toLowerCase();
    return ELIGIBLE_SERVICE_TYPES.has(serviceType);
}
