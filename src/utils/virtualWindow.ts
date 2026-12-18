export interface VirtualWindowRange {
    start: number;
    end: number;
}

export interface ComputeVirtualWindowParams {
    total: number;
    scrollTop: number;
    viewportHeight: number;
    rowHeight: number;
    overscan: number;
    /** Minimum rows of buffer to keep ahead/behind viewport before shifting window. */
    hysteresis?: number;
    prevRange?: VirtualWindowRange | null;
}

/**
 * Pure virtual-window calculator with hysteresis buffering.
 * Prevents React from re-rendering on every scroll pixel by keeping an overscan
 * buffer around the viewport and only advancing the window when the visible
 * region approaches within `hysteresis` rows of the rendered boundary.
 */
export function computeVirtualWindow({
    total,
    scrollTop,
    viewportHeight,
    rowHeight,
    overscan,
    hysteresis = Math.max(1, Math.floor(overscan / 2)),
    prevRange = null,
}: ComputeVirtualWindowParams): VirtualWindowRange {
    if (total <= 0 || rowHeight <= 0) {
        return { start: 0, end: 0 };
    }

    const safeViewport = Math.max(rowHeight, viewportHeight);
    const totalHeight = total * rowHeight;
    const maxScrollTop = Math.max(0, totalHeight - safeViewport);
    const effectiveTop = Math.max(0, Math.min(scrollTop, maxScrollTop));

    const visibleStart = Math.floor(effectiveTop / rowHeight);
    const visibleEnd = Math.min(total, Math.ceil((effectiveTop + safeViewport) / rowHeight));

    // Reuse previous window if the currently visible rows still have comfortable buffer
    if (prevRange && prevRange.end <= total && prevRange.start < prevRange.end) {
        const minBuffer = Math.min(hysteresis, overscan);
        const topSafe = prevRange.start === 0 || visibleStart >= prevRange.start + minBuffer;
        const bottomSafe = prevRange.end >= total || visibleEnd <= prevRange.end - minBuffer;
        if (topSafe && bottomSafe) {
            return prevRange;
        }
    }

    let start = Math.max(0, visibleStart - overscan);
    // Preserve :nth-child(even) zebra parity when a top spacer row is inserted
    if (start > 0 && start % 2 === 0) {
        start -= 1;
    }
    const end = Math.min(total, visibleEnd + overscan);
    return { start, end };
}
