// Kiểu dữ liệu dùng chung giữa recorder (máy chủ ghi/lưu trữ), backend và giao diện.

export type RecordingFileState = 'waiting' | 'recording' | 'finalizing' | 'done' | 'error';

export interface RecordingFile {
    name: string; // VD: "seg-001-main.mp4"
    size: number; // byte
    durationSec: number | null;
}

/** Mỗi lần Pexip gọi tới recorder (kể cả gọi lại sau khi rớt) là một đoạn. */
export interface RecordingSegment {
    index: number;
    startedAt: number; // epoch ms
    endedAt: number | null;
    endReason: string | null;
    /** Hình chung + âm thanh (H.264 + AAC). */
    main: RecordingFile | null;
    /** Trình chiếu: file riêng (H.264), null nếu đoạn này không có trình chiếu. */
    slides: RecordingFile | null;
    /** Thời điểm nhận gói đầu tiên của từng luồng — để đồng bộ hai file khi phát. */
    mainStartedAt: number | null;
    slidesStartedAt: number | null;
}

export interface RecordingInfo {
    id: string;
    conferenceName: string;
    title: string;
    description: string;
    startedBy: string | null;
    createdAt: number;
    endedAt: number | null;
    state: RecordingFileState;
    error?: string;
    segments: RecordingSegment[];
    totalSize: number;
    durationSec: number;
    hasSlides: boolean;
}

/** Sự kiện recorder gửi về backend (POST /api/recorder/events). */
export type RecorderEvent =
    | { type: 'call_connected'; sessionId: string; segment: number; remote: string }
    | { type: 'media_started'; sessionId: string; segment: number; stream: 'main' | 'slides' }
    | { type: 'call_ended'; sessionId: string; segment: number; reason: string; byRemote: boolean }
    | { type: 'finalized'; sessionId: string; recording: RecordingInfo }
    | { type: 'error'; sessionId: string; message: string };

// ---------------------------------------------------------------------------
// Người dùng và phân quyền (RBAC 4 vai trò)
// ---------------------------------------------------------------------------

export type UserRole = 'admin' | 'operator' | 'auditor' | 'user';

export const ROLE_LABELS: Record<UserRole, string> = {
    admin: 'Quản trị hệ thống',
    operator: 'Vận hành',
    auditor: 'Audit',
    user: 'Người dùng thông thường',
};

export type Permission =
    | 'console' // điều khiển cuộc họp (gồm bắt đầu/dừng ghi hình)
    | 'recordings.view' // xem, tải bản ghi
    | 'recordings.edit' // đổi tên, mô tả bản ghi
    | 'recordings.delete'
    | 'audit.view' // xem nhật ký hoạt động
    | 'admin'; // người dùng, VMR, lịch họp, danh bạ, branding

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
    admin: ['console', 'recordings.view', 'recordings.edit', 'recordings.delete', 'audit.view', 'admin'],
    operator: ['console', 'recordings.view', 'recordings.edit'],
    auditor: ['recordings.view', 'audit.view'],
    user: ['recordings.view'],
};

export const can = (role: UserRole | undefined | null, p: Permission): boolean =>
    Boolean(role && ROLE_PERMISSIONS[role].includes(p));

export interface UserInfo {
    id: string;
    username: string;
    displayName: string;
    role: UserRole;
    disabled: boolean;
    createdAt: number;
    lastLoginAt: number | null;
}

export interface AuditEntry {
    time: number;
    user: string; // username hoặc "system"
    action: string; // VD: "recording.start", "user.create", "console.transform_layout"
    target: string;
    detail?: string;
    ip?: string;
}
