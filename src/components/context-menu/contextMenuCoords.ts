export const MENU_MIN_W = 186;
export const SUBMENU_MIN_W = 172;

export function computeContextMenuCoords(params: {
    x: number;
    y: number;
    zoom: number;
    viewportWidth: number;
    viewportHeight: number;
    menuWidth: number;
    menuHeight: number;
    margin: number;
    submenuWidth?: number;
}): { left: number; top: number; flipLeft: boolean } {
    const safeZoom = params.zoom > 0 ? params.zoom : 1;
    const vw = params.viewportWidth / safeZoom;
    const vh = params.viewportHeight / safeZoom;
    const margin = params.margin;
    const w = params.menuWidth;
    const h = params.menuHeight;
    const rawX = params.x / safeZoom;
    const rawY = params.y / safeZoom;

    const left =
        rawX + w <= vw - margin
            ? Math.max(margin, Math.round(rawX))
            : rawX - w >= margin
              ? Math.round(rawX - w)
              : Math.max(margin, Math.round(vw - w - margin));

    // Lật lên trên nếu đủ chỗ; nếu viewport hẹp thì neo sát đáy (vh - h - margin) thay vì bật lên mép trên
    const top =
        rawY + h <= vh - margin
            ? Math.max(margin, Math.round(rawY))
            : rawY - h >= margin
              ? Math.round(rawY - h)
              : Math.max(margin, Math.round(vh - h - margin));

    const flipLeft = left + w + (params.submenuWidth ?? SUBMENU_MIN_W) > vw - margin;
    return { left, top, flipLeft };
}
