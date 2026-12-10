/**
 * Shared responsive breakpoints, resize bounds, thresholds & UI zoom helpers.
 * Keep in sync with @media queries in src/styles/tokens.css and src/styles/base.css.
 */
export const BREAKPOINTS = {
    mobileMax: 639,
    narrowMax: 767,
    compactMax: 1024,
    compactLaptopMax: 1366,
    ultrawideMin: 2048,
} as const;

export const POPOVER_BOUNDS = {
    viewportMargin: 8,
    pinMenuWidth: 210,
    pinMenuHeight: 230,
    batchMenuHeight: 250,
} as const;

export const STAGE_RESIZE_BOUNDS = {
    defaultHeight: 245,
    minHeight: 150,
    maxHeight: 520,
} as const;

/** Vertical pane splitters inside sidebars (MCUS / Conferences / Giám sát / Danh bạ). */
export const PANE_RESIZE_BOUNDS = {
    minHeight: 60,
    maxHeight: 2000,
    siblingReserve: 80,
} as const;

/** Hierarchy tree column inside Address Book drawer. */
export const HIERARCHY_RESIZE_BOUNDS = {
    defaultWidth: 104,
    minWidth: 48,
    maxWidth: 260,
    siblingReserve: 60,
} as const;

export const LOAD_THRESHOLDS = {
    warningPct: 55,
    criticalPct: 80,
    licenseDangerPct: 85,
} as const;

export function getCurrentUiZoom(): number {
    if (typeof document === 'undefined') return 1;
    const raw = document.documentElement.style.getPropertyValue('--ui-zoom');
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}
