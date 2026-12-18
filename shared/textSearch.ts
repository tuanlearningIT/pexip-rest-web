// Chuẩn hóa văn bản tiếng Việt cho tìm kiếm: bỏ dấu, đ → d, chữ thường, gộp khoảng trắng.
// Dùng chung cho recorder (tìm trong transcript) và giao diện (tô sáng từ khóa) — gõ có dấu hay không dấu đều khớp.

/** Bỏ dấu một ký tự (có thể trả về chuỗi rỗng với ký tự dấu kết hợp). */
function foldChar(ch: string): string {
    return (typeof ch === 'string' ? ch : String(ch ?? ''))
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase();
}

/** Chuẩn hóa cả chuỗi để so khớp. */
export function foldText(s: string): string {
    const raw = typeof s === 'string' ? s : s == null ? '' : String(s);
    return raw
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[đĐ]/g, 'd')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/** Tách từ khóa thành các từ (đã chuẩn hóa), bỏ từ rỗng. */
export function queryTerms(q: string): string[] {
    return foldText(q).split(' ').filter(Boolean);
}

/** Văn bản có chứa đủ mọi từ khóa không (đã chuẩn hóa sẵn). */
export function matchesAll(foldedText: string, terms: string[]): boolean {
    return terms.length > 0 && terms.every((t) => foldedText.includes(t));
}

/**
 * Tìm các khoảng [start, end) trong chuỗi GỐC tương ứng với từ khóa đã chuẩn hóa — để tô sáng
 * đúng chữ có dấu khi người dùng gõ không dấu.
 */
export function highlightRanges(original: string, terms: string[]): [number, number][] {
    const safeOriginal = typeof original === 'string' ? original : original == null ? '' : String(original);
    if (!terms.length || !safeOriginal) return [];
    // Ánh xạ từng vị trí trong chuỗi chuẩn hóa về vị trí ký tự gốc.
    let folded = '';
    const map: number[] = [];
    const chars = Array.from(safeOriginal);
    let pos = 0;
    for (const ch of chars) {
        const f = foldChar(ch);
        for (let i = 0; i < f.length; i++) {
            folded += f[i];
            map.push(pos);
        }
        pos += ch.length;
    }
    const ranges: [number, number][] = [];
    for (const t of terms) {
        let from = 0;
        for (;;) {
            const i = folded.indexOf(t, from);
            if (i < 0) break;
            const start = map[i];
            const lastIdx = map[i + t.length - 1];
            const lastChar = Array.from(safeOriginal.slice(lastIdx))[0] ?? '';
            ranges.push([start, lastIdx + lastChar.length]);
            from = i + t.length;
        }
    }
    ranges.sort((a, b) => a[0] - b[0]);
    // Gộp các khoảng chồng nhau
    const out: [number, number][] = [];
    for (const r of ranges) {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
    }
    return out;
}
