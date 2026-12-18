// Hằng số dùng chung giữa Frontend (src/), Backend (server/) và Recorder (recorder/).

export const PEXIP_OPS_CALL_TAG = 'pexip-ops-console';
export const CONTROL_CALL_TAG = 'ops-control';
export const MONITOR_CALL_TAG = 'ops-monitor';

// Chỉ ẩn các phiên điều khiển API nội bộ của chính hệ thống này.
// KHÔNG ẩn `ops-monitor` bên ngoài vì nếu một phiên Monitor đang chiếm ô video & License trên MCU,
// Operator cần nhìn thấy nó trên Sân khấu SVG & bảng Điểm cầu để quản lý hoặc ngắt kết nối.
export const INTERNAL_CALL_TAGS: ReadonlySet<string> = new Set([
    PEXIP_OPS_CALL_TAG,
    CONTROL_CALL_TAG,
]);

export function isInternalCallTag(callTag?: unknown): boolean {
    if (typeof callTag !== 'string' || !callTag) return false;
    return INTERNAL_CALL_TAGS.has(callTag.trim().toLowerCase());
}

/** Nhóm cố định trong danh bạ chứa khách mời đã gọi qua hộp thoại "Mời". */
export const GUEST_GROUP_ID = 'g-guest';

/** Nhóm chỉ đọc chứa Device aliases đồng bộ tự động từ Pexip Management API. */
export const PEXIP_DEVICES_GROUP_ID = 'g-pexip-devices';

/** Hằng số mặc định dùng chung giữa Frontend và Backend (Single Source of Truth). */
export const DEFAULT_LAYOUT = '1:7';
export const DEFAULT_VMR_VIEW = 'one_main_seven_pips';
export const DEFAULT_RETENTION_MINUTES = 30;
export const DEFAULT_BRAND_ACCENT = '#38BDF8';
export const DIAL_DRAG_MIME = 'application/x-pexip-dial-target';

/**
 * Chuẩn hóa alias / URI / IP đầu cuối về dạng so khớp thống nhất giữa Danh bạ, Pexip SSE và Backend:
 * - Bỏ tiền tố giao thức (`sip:`, `sips:`, `h323:`, `mssip:`, `rtmp:`, `rtmps:`, `tel:`)
 * - Bỏ tham số URI (`;...`, `?....`)
 * - Bỏ `:port` trên địa chỉ IPv4 (VD: `192.168.100.94:1720` -> `192.168.100.94`) hoặc cổng mặc định SIP/H.323
 */
export function normalizeEndpointAlias(raw?: unknown): string {
    if (typeof raw !== 'string') {
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            return String(raw).trim();
        }
        return '';
    }
    let s = raw.trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^(?:sips?|h323|mssip|rtmps?|tel):/i, '');
    const paramIdx = s.search(/[;?]/);
    if (paramIdx >= 0) s = s.slice(0, paramIdx);
    if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(s)) {
        s = s.replace(/:\d+$/, '');
    } else {
        s = s.replace(/:(?:5060|5061|1720)$/, '');
    }
    return s.trim();
}

/** So khớp 2 alias/URI đầu cuối có phải cùng một thiết bị (hỗ trợ dạng ngắn `tuannv` vs `tuannv@domain`). */
export function isSameEndpointAlias(a?: string | null, b?: string | null): boolean {
    const na = normalizeEndpointAlias(a);
    const nb = normalizeEndpointAlias(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (!na.includes('@') && nb.startsWith(`${na}@`)) return true;
    if (!nb.includes('@') && na.startsWith(`${nb}@`)) return true;
    return false;
}

export interface AliasIndex {
    full: Set<string>;
    short: Set<string>;
}

export function createAliasIndex(): AliasIndex {
    return { full: new Set<string>(), short: new Set<string>() };
}

export function addAliasToIndex(index: AliasIndex, raw?: string | null): void {
    const norm = normalizeEndpointAlias(raw);
    if (!norm) return;
    index.full.add(norm);
    const atIdx = norm.indexOf('@');
    if (atIdx > 0) index.short.add(norm.slice(0, atIdx));
}

export function buildAliasIndex(aliases: Iterable<string | null | undefined>): AliasIndex {
    const index = createAliasIndex();
    for (const raw of aliases) {
        addAliasToIndex(index, raw);
    }
    return index;
}

/** Tra cứu O(1) thay cho vòng lặp isSameEndpointAlias O(N) khi quy mô 1.000–3.000+ điểm cầu. */
export function matchesAliasIndex(rawAlias: string | null | undefined, index: AliasIndex): boolean {
    const norm = normalizeEndpointAlias(rawAlias);
    if (!norm) return false;
    if (index.full.has(norm)) return true;
    const atIdx = norm.indexOf('@');
    if (atIdx > 0) return index.full.has(norm.slice(0, atIdx));
    return index.short.has(norm);
}
