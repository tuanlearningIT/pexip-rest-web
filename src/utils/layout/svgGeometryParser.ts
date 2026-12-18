import type { LayoutGeometry, SvgSlotRect } from '../../types/layout';
import { safeTrim } from '../formatters';

interface RawRect {
    x: number;
    y: number;
    width: number;
    height: number;
}

interface AffineMatrix {
    a: number;
    b: number;
    c: number;
    d: number;
    e: number;
    f: number;
}

const IDENTITY_MATRIX: AffineMatrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const RECT_X_RE = /\sx=['"]([^'"]+)['"]/;
const RECT_Y_RE = /\sy=['"]([^'"]+)['"]/;
const RECT_W_RE = /\swidth=['"]([^'"]+)['"]/;
const RECT_H_RE = /\sheight=['"]([^'"]+)['"]/;

// Thứ tự slot chuẩn của Pexip MCU cho layout 1:33 (7 cột x 6 hàng, ô chính ở r=0..2, c=2..4)
const PEXIP_1_33_GRID_ORDER: ReadonlyArray<readonly [number, number]> = [
    [0, 1], [1, 1], [2, 1],
    [0, 5], [1, 5], [2, 5],
    [3, 1], [3, 2], [3, 3], [3, 4], [3, 5],
    [0, 0], [1, 0], [2, 0], [3, 0],
    [0, 6], [1, 6], [2, 6], [3, 6],
    [4, 0], [4, 1], [4, 2], [4, 3], [4, 4], [4, 5], [4, 6],
    [5, 0], [5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [5, 6],
];

function multiplyMatrix(m1: AffineMatrix, m2: AffineMatrix): AffineMatrix {
    return {
        a: m1.a * m2.a + m1.c * m2.b,
        b: m1.b * m2.a + m1.d * m2.b,
        c: m1.a * m2.c + m1.c * m2.d,
        d: m1.b * m2.c + m1.d * m2.d,
        e: m1.a * m2.e + m1.c * m2.f + m1.e,
        f: m1.b * m2.e + m1.d * m2.f + m1.f,
    };
}

function parseTransformAttr(transformStr: string | null): AffineMatrix {
    if (!transformStr) return IDENTITY_MATRIX;
    let matrix = IDENTITY_MATRIX;
    const regex = /(translate|scale|matrix)\s*\(([^)]+)\)/gi;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(transformStr)) !== null) {
        const fn = match[1].toLowerCase();
        const nums = safeTrim(match[2])
            .split(/[\s,]+/)
            .map(Number)
            .filter((n) => Number.isFinite(n));

        if (fn === 'translate' && nums.length >= 1) {
            matrix = multiplyMatrix(matrix, { a: 1, b: 0, c: 0, d: 1, e: nums[0], f: nums[1] ?? 0 });
        } else if (fn === 'scale' && nums.length >= 1) {
            matrix = multiplyMatrix(matrix, { a: nums[0], b: 0, c: 0, d: nums[1] ?? nums[0], e: 0, f: 0 });
        } else if (fn === 'matrix' && nums.length === 6) {
            matrix = multiplyMatrix(matrix, {
                a: nums[0],
                b: nums[1],
                c: nums[2],
                d: nums[3],
                e: nums[4],
                f: nums[5],
            });
        }
    }

    return matrix;
}

function applyMatrixToRect(rect: RawRect, m: AffineMatrix): RawRect {
    const corners = [
        { x: rect.x, y: rect.y },
        { x: rect.x + rect.width, y: rect.y },
        { x: rect.x, y: rect.y + rect.height },
        { x: rect.x + rect.width, y: rect.y + rect.height },
    ].map((pt) => ({
        x: m.a * pt.x + m.c * pt.y + m.e,
        y: m.b * pt.x + m.d * pt.y + m.f,
    }));

    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    return {
        x: minX,
        y: minY,
        width: Math.max(...xs) - minX,
        height: Math.max(...ys) - minY,
    };
}

function parseSvgLength(raw: string | null, refSize: number): number {
    if (!raw) return 0;
    const trimmed = safeTrim(raw);
    if (trimmed.endsWith('%')) {
        const pct = parseFloat(trimmed);
        return Number.isFinite(pct) ? (pct / 100) * refSize : 0;
    }
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? val : 0;
}

function sortRectsVisualOrder(rects: RawRect[]): RawRect[] {
    if (rects.length <= 1) return rects;

    const areas = rects.map((r) => r.width * r.height).sort((a, b) => a - b);
    const medianArea = areas[Math.floor(areas.length / 2)] || 1;

    const mainRects: RawRect[] = [];
    const regularRects: RawRect[] = [];

    for (const r of rects) {
        if (r.width * r.height > medianArea * 1.8) {
            mainRects.push(r);
        } else {
            regularRects.push(r);
        }
    }

    const sortByRows = (group: RawRect[]): RawRect[] => {
        if (group.length <= 1) return group;
        const byY = [...group].sort((a, b) => a.y - b.y);
        const rows: RawRect[][] = [];

        for (const r of byY) {
            const lastRow = rows[rows.length - 1];
            if (!lastRow) {
                rows.push([r]);
                continue;
            }
            const ref = lastRow[0];
            const rowTol = Math.max(2, Math.min(ref.height, r.height) * 0.45);
            if (Math.abs(r.y - ref.y) <= rowTol) {
                lastRow.push(r);
            } else {
                rows.push([r]);
            }
        }

        return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
    };

    return [...sortByRows(mainRects), ...sortByRows(regularRects)];
}

function sortRectsForLayout(rects: RawRect[], layoutName?: string): RawRect[] {
    if (layoutName === '1:33' && rects.length === 34) {
        const areas = rects.map((r) => r.width * r.height).sort((a, b) => a - b);
        const medianArea = areas[Math.floor(areas.length / 2)] || 1;
        const mainRect = rects.find((r) => r.width * r.height > medianArea * 2);
        const smallRects = rects.filter((r) => r !== mainRect);

        if (mainRect && smallRects.length === 33) {
            const minX = Math.min(...smallRects.map((r) => r.x));
            const maxX = Math.max(...smallRects.map((r) => r.x));
            const minY = Math.min(...smallRects.map((r) => r.y));
            const maxY = Math.max(...smallRects.map((r) => r.y));
            const colStep = (maxX - minX) / 6 || 1;
            const rowStep = (maxY - minY) / 5 || 1;

            const gridMap = new Map<string, RawRect>();
            for (const r of smallRects) {
                const col = Math.max(0, Math.min(6, Math.round((r.x - minX) / colStep)));
                const row = Math.max(0, Math.min(5, Math.round((r.y - minY) / rowStep)));
                gridMap.set(`${row},${col}`, r);
            }

            if (gridMap.size === 33) {
                const ordered: RawRect[] = [mainRect];
                for (const [r, c] of PEXIP_1_33_GRID_ORDER) {
                    const matched = gridMap.get(`${r},${c}`);
                    if (matched) ordered.push(matched);
                }
                if (ordered.length === 34) return ordered;
            }
        }
    }

    return sortRectsVisualOrder(rects);
}

function finalizeGeometry(
    rawRects: RawRect[],
    vbX: number,
    vbY: number,
    vbW: number,
    vbH: number,
    layoutName?: string
): LayoutGeometry {
    const validRects = rawRects.filter((r) => r.width > 0.01 && r.height > 0.01);
    if (validRects.length === 0) {
        return { maxSlots: 8, rects: [] };
    }

    let canvasX = vbX;
    let canvasY = vbY;
    let canvasW = vbW;
    let canvasH = vbH;

    let slotRawRects: RawRect[];
    if (validRects.length > 1) {
        const refW = canvasW > 0 ? canvasW : Math.max(...validRects.map((r) => r.x + r.width));
        const refH = canvasH > 0 ? canvasH : Math.max(...validRects.map((r) => r.y + r.height));

        const filtered = validRects.filter((r, idx) => {
            const coversCanvas = r.width >= refW * 0.92 && r.height >= refH * 0.92;
            if (coversCanvas && idx === 0) {
                if (canvasW <= 0) canvasW = r.width;
                if (canvasH <= 0) canvasH = r.height;
                return false;
            }
            const enclosedCount = validRects.filter(
                (other, oIdx) =>
                    oIdx !== idx &&
                    other.x >= r.x - 0.5 &&
                    other.y >= r.y - 0.5 &&
                    other.x + other.width <= r.x + r.width + 0.5 &&
                    other.y + other.height <= r.y + r.height + 0.5
            ).length;
            if (enclosedCount >= 2) {
                if (canvasW <= 0) canvasW = r.width;
                if (canvasH <= 0) canvasH = r.height;
                return false;
            }
            return true;
        });

        slotRawRects = filtered.length > 0 ? filtered : validRects.slice(1);
    } else {
        slotRawRects = validRects;
    }

    const minX = Math.min(...slotRawRects.map((r) => r.x));
    const minY = Math.min(...slotRawRects.map((r) => r.y));
    const maxX = Math.max(...slotRawRects.map((r) => r.x + r.width));
    const maxY = Math.max(...slotRawRects.map((r) => r.y + r.height));
    const spanW = maxX - minX;
    const spanH = maxY - minY;

    const invalidCanvas =
        canvasW <= 0 ||
        canvasH <= 0 ||
        maxX > canvasX + canvasW * 1.05 ||
        maxY > canvasY + canvasH * 1.05 ||
        (spanW > 0 && spanW < canvasW * 0.45) ||
        (spanH > 0 && spanH < canvasH * 0.45);

    if (invalidCanvas && spanW > 0 && spanH > 0) {
        const padX = spanW * 0.03;
        const padY = spanH * 0.04;
        canvasX = minX - padX;
        canvasY = minY - padY;
        canvasW = spanW + padX * 2;
        canvasH = spanH + padY * 2;
    }

    const orderedRects = sortRectsForLayout(slotRawRects, layoutName);
    const rects: SvgSlotRect[] = orderedRects.map((r, idx) => ({ slot: idx, ...r }));

    return {
        maxSlots: rects.length || 8,
        rects,
        canvasX,
        canvasY,
        canvasWidth: canvasW > 0 ? canvasW : undefined,
        canvasHeight: canvasH > 0 ? canvasH : undefined,
    };
}

export function parseSvgGeometry(svgXml?: string, layoutName?: string): LayoutGeometry {
    if (!svgXml) return { maxSlots: 8, rects: [] };

    if (typeof DOMParser !== 'undefined') {
        try {
            const doc = new DOMParser().parseFromString(svgXml, 'image/svg+xml');
            const svgEl = doc.querySelector('svg');
            if (svgEl && !doc.querySelector('parsererror')) {
                let vbX = 0;
                let vbY = 0;
                let vbW = 0;
                let vbH = 0;

                const viewBoxAttr = svgEl.getAttribute('viewBox');
                if (viewBoxAttr) {
                    const parts = safeTrim(viewBoxAttr).split(/[\s,]+/).map(Number);
                    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
                        [vbX, vbY, vbW, vbH] = parts;
                    }
                }
                if (vbW <= 0) vbW = parseFloat(svgEl.getAttribute('width') || '0') || 0;
                if (vbH <= 0) vbH = parseFloat(svgEl.getAttribute('height') || '0') || 0;

                const refW = vbW > 0 ? vbW : 100;
                const refH = vbH > 0 ? vbH : 100;
                const rawRects: RawRect[] = [];

                for (const el of Array.from(svgEl.querySelectorAll('rect'))) {
                    if (el.closest('defs, clipPath, mask, pattern, symbol')) continue;
                    const baseRect: RawRect = {
                        x: parseSvgLength(el.getAttribute('x'), refW),
                        y: parseSvgLength(el.getAttribute('y'), refH),
                        width: parseSvgLength(el.getAttribute('width'), refW),
                        height: parseSvgLength(el.getAttribute('height'), refH),
                    };

                    const chain: Element[] = [];
                    let cursor: Element | null = el;
                    while (cursor && cursor !== svgEl) {
                        chain.push(cursor);
                        cursor = cursor.parentElement;
                    }
                    chain.reverse();

                    let combined = IDENTITY_MATRIX;
                    for (const node of chain) {
                        combined = multiplyMatrix(combined, parseTransformAttr(node.getAttribute('transform')));
                    }
                    rawRects.push(applyMatrixToRect(baseRect, combined));
                }

                return finalizeGeometry(rawRects, vbX, vbY, vbW, vbH, layoutName);
            }
        } catch {
            // Fallback sang regex bên dưới
        }
    }

    let vbX = 0;
    let vbY = 0;
    let vbW = 0;
    let vbH = 0;
    const viewBoxMatch = svgXml.match(/viewBox=['"]([^'"]+)['"]/i);
    if (viewBoxMatch?.[1]) {
        const parts = safeTrim(viewBoxMatch[1]).split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
            [vbX, vbY, vbW, vbH] = parts;
        }
    }

    const rectRegex = /<rect\b([^>]*)>/g;
    const rawRects: RawRect[] = [];
    let match: RegExpExecArray | null;
    while ((match = rectRegex.exec(svgXml)) !== null) {
        const attrs = ` ${match[1] ?? ''}`;
        const rx = RECT_X_RE.exec(attrs);
        const ry = RECT_Y_RE.exec(attrs);
        const rw = RECT_W_RE.exec(attrs);
        const rh = RECT_H_RE.exec(attrs);
        rawRects.push({
            x: rx?.[1] ? parseFloat(rx[1]) : 0,
            y: ry?.[1] ? parseFloat(ry[1]) : 0,
            width: rw?.[1] ? parseFloat(rw[1]) : 0,
            height: rh?.[1] ? parseFloat(rh[1]) : 0,
        });
    }

    return finalizeGeometry(rawRects, vbX, vbY, vbW, vbH, layoutName);
}
