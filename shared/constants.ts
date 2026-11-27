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

export function isInternalCallTag(callTag?: string | null): boolean {
    if (!callTag) return false;
    return INTERNAL_CALL_TAGS.has(callTag.trim().toLowerCase());
}

/** Nhóm cố định trong danh bạ chứa khách mời đã gọi qua hộp thoại "Mời". */
export const GUEST_GROUP_ID = 'g-guest';

/** Nhóm chỉ đọc chứa Device aliases đồng bộ tự động từ Pexip Management API. */
export const PEXIP_DEVICES_GROUP_ID = 'g-pexip-devices';
