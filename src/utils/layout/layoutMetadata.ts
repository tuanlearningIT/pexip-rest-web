import { isInternalCallTag } from '@contracts/constants';
import type { LayoutGeometry, PexipParticipant, RequestedLayoutObject } from '../../types/layout';
import { safeTrim } from '../formatters';
import { getCustomLayoutMaxSlots, resolveCustomLayoutModeGeometry } from './customLayoutModes';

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

// Pexip MCU thường trả về tên layout dạng tỉ lệ (`4:0`, `9:0`, `16:0`, `25:0`) trong SSE `layout`
// khi có WebRTC Live Monitor, trong khi `layout_svgs` lại dùng tên lưới (`2x2`, `3x3`, `4x4`, `5x5`).
const LAYOUT_ALIAS_GROUPS: ReadonlyArray<readonly string[]> = [
    ['1:0', 'one_main_zero_pips'],
    ['1:1', 'two_mains_zero_pips'],
    ['4:0', '2x2', 'four_mains_zero_pips'],
    ['9:0', '3x3', 'nine_mains_zero_pips'],
    ['16:0', '4x4', 'sixteen_mains_zero_pips'],
    ['25:0', '5x5', 'twentyfive_mains_zero_pips'],
    ['1:7', 'one_main_seven_pips'],
    ['1:21', 'one_main_twentyone_pips'],
    ['2:21', 'two_mains_twentyone_pips'],
    ['1:33', 'one_main_thirtythree_pips'],
];

const LAYOUT_ALIASES_MAP: ReadonlyMap<string, readonly string[]> = (() => {
    const map = new Map<string, readonly string[]>();
    for (const group of LAYOUT_ALIAS_GROUPS) {
        for (const name of group) {
            map.set(name, group);
        }
    }
    return map;
})();

const CANONICAL_LAYOUT_CODE: Readonly<Record<string, string>> = {
    one_main_zero_pips: '1:0',
    two_mains_zero_pips: '1:1',
    four_mains_zero_pips: '2x2',
    '4:0': '2x2',
    nine_mains_zero_pips: '3x3',
    '9:0': '3x3',
    sixteen_mains_zero_pips: '4x4',
    '16:0': '4x4',
    twentyfive_mains_zero_pips: '5x5',
    '25:0': '5x5',
    one_main_seven_pips: '1:7',
    one_main_twentyone_pips: '1:21',
    two_mains_twentyone_pips: '2:21',
    one_main_thirtythree_pips: '1:33',
    five_mains_seven_pips: '5:7',
    adaptive_composition: 'ac',
};

export function normalizePexipLayoutCode(raw?: string | null): string {
    const trimmed = safeTrim(raw);
    if (!trimmed) return '';
    return CANONICAL_LAYOUT_CODE[trimmed.toLowerCase()] ?? trimmed;
}

const FALLBACK_GRID_DIMS: Readonly<Record<string, [cols: number, rows: number]>> = {
    '1:0': [1, 1],
    one_main_zero_pips: [1, 1],
    '1:1': [2, 1],
    two_mains_zero_pips: [2, 1],
    '4:0': [2, 2],
    '2x2': [2, 2],
    four_mains_zero_pips: [2, 2],
    '9:0': [3, 3],
    '3x3': [3, 3],
    nine_mains_zero_pips: [3, 3],
    '16:0': [4, 4],
    '4x4': [4, 4],
    sixteen_mains_zero_pips: [4, 4],
    '25:0': [5, 5],
    '5x5': [5, 5],
    twentyfive_mains_zero_pips: [5, 5],
};

interface MainPipLayoutSpec {
    mainCols: number;
    pipCols: number;
    pipRows: number;
    mainHeightRatio: number;
}

const FALLBACK_MAIN_PIP_SPECS: Readonly<Record<string, MainPipLayoutSpec>> = {
    '1:7': { mainCols: 1, pipCols: 7, pipRows: 1, mainHeightRatio: 0.78 },
    one_main_seven_pips: { mainCols: 1, pipCols: 7, pipRows: 1, mainHeightRatio: 0.78 },
    one_main_nine_around: { mainCols: 1, pipCols: 9, pipRows: 1, mainHeightRatio: 0.78 },
    two_mains_eight_around: { mainCols: 2, pipCols: 8, pipRows: 1, mainHeightRatio: 0.76 },
    one_main_twelve_around: { mainCols: 1, pipCols: 6, pipRows: 2, mainHeightRatio: 0.64 },
    '1:21': { mainCols: 1, pipCols: 7, pipRows: 3, mainHeightRatio: 0.56 },
    one_main_twentyone_pips: { mainCols: 1, pipCols: 7, pipRows: 3, mainHeightRatio: 0.56 },
    '2:21': { mainCols: 2, pipCols: 7, pipRows: 3, mainHeightRatio: 0.54 },
    two_mains_twentyone_pips: { mainCols: 2, pipCols: 7, pipRows: 3, mainHeightRatio: 0.54 },
    '1:33': { mainCols: 1, pipCols: 11, pipRows: 3, mainHeightRatio: 0.52 },
    one_main_thirtythree_pips: { mainCols: 1, pipCols: 11, pipRows: 3, mainHeightRatio: 0.52 },
};

export function getLayoutAliasNames(layoutName: string): readonly string[] {
    const normalized = safeTrim(layoutName).toLowerCase();
    return LAYOUT_ALIASES_MAP.get(normalized) ?? [layoutName];
}

export function buildDefaultEmptyStageGeometry(): LayoutGeometry {
    // Bố cục sân khấu mặc định 3 ô cân đối (#1, #2 hàng trên; #3 căn giữa hàng dưới)
    return {
        maxSlots: 3,
        canvasX: 0,
        canvasY: 0,
        canvasWidth: 1600,
        canvasHeight: 900,
        rects: [
            { slot: 0, x: 0, y: 0, width: 782, height: 428 },
            { slot: 1, x: 818, y: 0, width: 782, height: 428 },
            { slot: 2, x: 409, y: 472, width: 782, height: 428 },
        ],
    };
}

function buildFallbackLayoutGeometry(layoutName: string): LayoutGeometry | null {
    const key = safeTrim(layoutName).toLowerCase();
    const canvasWidth = 1600;
    const canvasHeight = 900;
    const padX = 40;
    const padY = 30;
    const gap = 14;
    const usableW = canvasWidth - padX * 2;
    const usableH = canvasHeight - padY * 2;

    if (key === '1:7' || key === 'one_main_seven_pips' || key === 'ac') {
        const colW = usableW / 4;
        const rowH = usableH / 4;
        const rects = [
            { slot: 0, x: Math.round(padX), y: Math.round(padY), width: Math.round(colW * 3), height: Math.round(rowH * 3) },
            { slot: 1, x: Math.round(padX), y: Math.round(padY + rowH * 3), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 2, x: Math.round(padX + colW), y: Math.round(padY + rowH * 3), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 3, x: Math.round(padX + colW * 2), y: Math.round(padY + rowH * 3), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 4, x: Math.round(padX + colW * 3), y: Math.round(padY + rowH * 3), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 5, x: Math.round(padX + colW * 3), y: Math.round(padY + rowH * 2), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 6, x: Math.round(padX + colW * 3), y: Math.round(padY + rowH), width: Math.round(colW), height: Math.round(rowH) },
            { slot: 7, x: Math.round(padX + colW * 3), y: Math.round(padY), width: Math.round(colW), height: Math.round(rowH) },
        ];
        return {
            maxSlots: 8,
            canvasX: 0,
            canvasY: 0,
            canvasWidth,
            canvasHeight,
            rects,
        };
    }

    const dims = FALLBACK_GRID_DIMS[key];
    if (dims) {
        const [cols, rows] = dims;
        const cellW = (usableW - gap * (cols - 1)) / cols;
        const cellH = (usableH - gap * (rows - 1)) / rows;
        const rects = [];
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                rects.push({
                    slot: r * cols + c,
                    x: Math.round(padX + c * (cellW + gap)),
                    y: Math.round(padY + r * (cellH + gap)),
                    width: Math.round(cellW),
                    height: Math.round(cellH),
                });
            }
        }
        return {
            maxSlots: cols * rows,
            canvasX: 0,
            canvasY: 0,
            canvasWidth,
            canvasHeight,
            rects,
        };
    }

    const spec = FALLBACK_MAIN_PIP_SPECS[key];
    if (!spec) return null;

    const mainH = Math.round((usableH - gap) * spec.mainHeightRatio);
    const pipAreaY = padY + mainH + gap;
    const pipAreaH = usableH - mainH - gap;
    const mainW = (usableW - gap * (spec.mainCols - 1)) / spec.mainCols;
    const pipGap = spec.pipCols >= 10 ? 8 : 12;
    const pipW = (usableW - pipGap * (spec.pipCols - 1)) / spec.pipCols;
    const pipH = (pipAreaH - pipGap * (spec.pipRows - 1)) / spec.pipRows;

    const rects = [];
    let slotIdx = 0;
    for (let m = 0; m < spec.mainCols; m++) {
        rects.push({
            slot: slotIdx++,
            x: Math.round(padX + m * (mainW + gap)),
            y: padY,
            width: Math.round(mainW),
            height: mainH,
        });
    }
    for (let r = 0; r < spec.pipRows; r++) {
        for (let c = 0; c < spec.pipCols; c++) {
            rects.push({
                slot: slotIdx++,
                x: Math.round(padX + c * (pipW + pipGap)),
                y: Math.round(pipAreaY + r * (pipH + pipGap)),
                width: Math.round(pipW),
                height: Math.round(pipH),
            });
        }
    }
    return {
        maxSlots: slotIdx,
        canvasX: 0,
        canvasY: 0,
        canvasWidth,
        canvasHeight,
        rects,
    };
}

export function resolveLayoutGeometry(
    layoutName: string,
    layoutGeometries?: Record<string, LayoutGeometry>,
    activeParticipantCount?: number
): LayoutGeometry | null {
    if (!layoutName) return null;

    const customModeGeometry = resolveCustomLayoutModeGeometry(layoutName, activeParticipantCount);
    if (customModeGeometry && customModeGeometry.maxSlots > 0 && customModeGeometry.rects.length > 0) {
        return customModeGeometry;
    }

    if (layoutGeometries) {
        const direct = layoutGeometries[layoutName];
        if (direct && direct.maxSlots > 0 && direct.rects.length > 0) return direct;

        for (const alias of getLayoutAliasNames(layoutName)) {
            const candidate = layoutGeometries[alias];
            if (candidate && candidate.maxSlots > 0 && candidate.rects.length > 0) {
                return candidate;
            }
        }
    }
    return buildFallbackLayoutGeometry(layoutName);
}

export function isAdaptiveLayout(layoutName: string): boolean {
    return ADAPTIVE_LAYOUTS.has(safeTrim(layoutName).toLowerCase());
}

export function isBuiltInStaticLayout(layoutName: string): boolean {
    const normalized = safeTrim(layoutName).toLowerCase();
    if (!normalized) return false;
    return (
        ADAPTIVE_LAYOUTS.has(normalized) ||
        LAYOUT_ALIASES_MAP.has(normalized) ||
        Object.prototype.hasOwnProperty.call(KNOWN_LAYOUT_MAX_SLOTS, normalized)
    );
}

export function getMainSlotCount(layoutName: string, geometry?: LayoutGeometry): number {
    for (const alias of getLayoutAliasNames(layoutName)) {
        const known = KNOWN_MAIN_SLOT_COUNTS[safeTrim(alias).toLowerCase()];
        if (typeof known === 'number' && known > 0) return known;
    }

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
    const geom = resolveLayoutGeometry(layoutName, layoutGeometries);
    if (geom && geom.maxSlots > 0) return geom.maxSlots;
    const customMax = getCustomLayoutMaxSlots(layoutName);
    if (customMax && customMax > 0) return customMax;
    for (const alias of getLayoutAliasNames(layoutName)) {
        const known = KNOWN_LAYOUT_MAX_SLOTS[safeTrim(alias).toLowerCase()];
        if (typeof known === 'number' && known > 0) return known;
    }
    return null;
}

export function extractRequestedLayouts(requestedLayout: unknown): {
    chairLayout?: string;
    guestLayout?: string;
} {
    if (typeof requestedLayout === 'string' && safeTrim(requestedLayout)) {
        return { chairLayout: safeTrim(requestedLayout) };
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
    if (typeof raw === 'string' && safeTrim(raw) !== '') {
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
    const callTag = safeTrim(participant.call_tag);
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
