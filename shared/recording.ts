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
    /** File MP4 kết hợp 01 file theo layout (hình người nói + trình chiếu) của đoạn. */
    combined?: RecordingFile | null;
    /** Thời điểm nhận gói đầu tiên của từng luồng — để đồng bộ hai file khi phát. */
    mainStartedAt: number | null;
    slidesStartedAt: number | null;
    /** Phụ đề lời nói của đoạn (SRT, cùng tên với file hình chính: seg-001-main.srt). */
    transcript?: RecordingFile | null;
}

/** Trạng thái xử lý hậu kỳ (transcript, tóm tắt). disabled = chưa cấu hình engine. */
export type ProcessingState = 'pending' | 'running' | 'done' | 'error' | 'disabled';

export interface TranscriptStatus {
    state: ProcessingState;
    engine?: string;
    language?: string;
    /** 0–100 khi đang chạy. */
    progress?: number;
    /** Bước chi tiết khi đang chạy để tránh cảm giác treo ở 0%. */
    stage?: 'extracting' | 'loading' | 'transcribing';
    error?: string;
    updatedAt?: number;
    /** Số câu (cue) đã nhận dạng. */
    cues?: number;
}

export interface SummaryStatus {
    state: ProcessingState;
    engine?: string;
    error?: string;
    updatedAt?: number;
}

/** Một câu phụ đề; thời gian tính bằng giây từ đầu file hình chính của đoạn. */
export interface TranscriptCue {
    start: number;
    end: number;
    text: string;
    /** Tên điểm cầu / người phát biểu chính của câu (nếu có dữ liệu VAD). */
    speaker?: string;
}

/** Mốc ghi nhận người đang nói theo thời gian thực (lưu trong speakers.json cạnh meta.json). */
export interface SpeakerTimelineSample {
    /** Epoch ms (theo đồng hồ backend). */
    t: number;
    /** Danh sách tên hiển thị đang có tiếng nói (VAD > 0); rỗng nếu im lặng. */
    speakers: string[];
}

export interface RecordingTranscript {
    recordingId: string;
    language: string;
    engine: string;
    generatedAt: number;
    segments: { index: number; srt: string | null; cues: TranscriptCue[] }[];
    /** Bản tóm tắt (Markdown), null nếu chưa có. */
    summary: string | null;
}

export type RecordingSearchMode = 'title' | 'content' | 'all';

export interface RecordingSearchHit {
    recording: RecordingInfo;
    /** Khớp ở tiêu đề / mô tả / phòng / người ghi. */
    titleMatch: boolean;
    /** Các câu transcript khớp (tối đa vài câu đầu). */
    matches: { segment: number; start: number; end: number; text: string; speaker?: string }[];
    totalMatches: number;
    /** Khớp trong bản tóm tắt. */
    summaryMatch: boolean;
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
    /** 01 file MP4 kết hợp duy nhất của toàn bộ phiên họp (hình người nói + trình chiếu). */
    combinedFile?: RecordingFile | null;
    transcript?: TranscriptStatus;
    summary?: SummaryStatus;
}

/** Sự kiện recorder gửi về backend (POST /api/recorder/events). */
export type RecorderEvent =
    | { type: 'call_connected'; sessionId: string; segment: number; remote: string }
    | { type: 'media_started'; sessionId: string; segment: number; stream: 'main' | 'slides' }
    | { type: 'call_ended'; sessionId: string; segment: number; reason: string; byRemote: boolean }
    | { type: 'finalized'; sessionId: string; recording: RecordingInfo }
    | { type: 'error'; sessionId: string; message: string }
    /** Recorder đổi trạng thái transcript / tóm tắt của một bản ghi. */
    | { type: 'transcript_state'; sessionId: string; title: string; transcript: TranscriptStatus; summary: SummaryStatus | undefined }
    /** Một câu transcript trực tiếp trong lúc đang họp. */
    | { type: 'live_transcript'; sessionId: string; cue: LiveCue; emittedAt: number }
    /** Trạng thái transcript trực tiếp của một phiên ghi. */
    | { type: 'live_status'; sessionId: string; status: LiveTranscriptStatus };

/** Câu nói nhận dạng trực tiếp (gần thời gian thực) trong lúc họp. */
export interface LiveCue {
    /** Duy nhất trong phiên: "<đoạn>-<mẫu bắt đầu>". */
    id: string;
    segment: number;
    /** Giây tính từ đầu file seg-NNN-main của đoạn. */
    start: number;
    end: number;
    /** Thời điểm thực (epoch ms, theo đồng hồ máy recorder) lúc câu bắt đầu / kết thúc. */
    at: number;
    endAt: number;
    text: string;
}

export interface LiveTranscriptStatus {
    /** starting: đang nạp model; on: đang chạy; lagging: xử lý không kịp, đã bỏ bớt; error; off: không bật. */
    state: 'starting' | 'on' | 'lagging' | 'error' | 'off';
    message?: string;
    engine?: string;
    /** Độ trễ trung bình (ms) từ lúc nói xong tới lúc có chữ. */
    latencyMs?: number;
}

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
