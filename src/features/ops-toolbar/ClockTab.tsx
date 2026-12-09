import { memo, useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { AlertTriangle, Clock, RefreshCw } from 'lucide-react';
import type { ClockDraftState, ClockMode } from './clockTypes';

const COUNTDOWN_PRESETS_MIN = [1, 3, 5, 10, 15, 30] as const;

// Pexip MCU cố định khung đồng hồ ở góc trên-trái (~1/3 chiều ngang video, ~19-20 ký tự font Inter mặc định).
const PEXIP_CLOCK_SAFE_MAX_CHARS = 20;

const TIMEZONE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
    { value: 'Asia/Ho_Chi_Minh', label: 'Việt Nam (Asia/Ho_Chi_Minh)' },
    { value: 'UTC', label: 'UTC (GMT+0)' },
    { value: 'Asia/Bangkok', label: 'Bangkok (GMT+7)' },
    { value: 'Asia/Singapore', label: 'Singapore (GMT+8)' },
    { value: 'Asia/Tokyo', label: 'Tokyo (GMT+9)' },
    { value: 'Europe/London', label: 'London (GMT/BST)' },
    { value: 'America/New_York', label: 'New York (EST/EDT)' },
];

const MODE_LABELS: Readonly<Record<ClockMode, string>> = {
    remaining: 'Đếm ngược',
    elapsed: 'Đã trôi qua',
    time: 'Giờ hệ thống',
};

const QUICK_PREFIXES_BY_MODE: Readonly<
    Record<ClockMode, ReadonlyArray<{ label: string; val: string }>>
> = {
    remaining: [
        { label: 'Chỉ số', val: '' },
        { label: 'Còn: ', val: 'Còn: ' },
        { label: 'Hết giờ: ', val: 'Hết giờ: ' },
        { label: 'Đếm ngược: ', val: 'Đếm ngược: ' },
    ],
    elapsed: [
        { label: 'Chỉ số', val: '' },
        { label: 'Đã họp: ', val: 'Đã họp: ' },
        { label: 'Thời lượng: ', val: 'Thời lượng: ' },
    ],
    time: [
        { label: 'Chỉ số', val: '' },
        { label: 'Giờ VN: ', val: 'Giờ VN: ' },
        { label: 'Hiện tại: ', val: 'Hiện tại: ' },
    ],
};

/** Pexip MCU luôn render đồng hồ dạng HH:MM:SS (8 ký tự), kể cả khi < 1 giờ. */
function formatHms(totalSec: number): string {
    const safe = Math.max(0, Math.floor(totalSec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

function sanitizeSingleLine(raw: string): string {
    return raw.replace(/[\r\n]+/g, ' ');
}

function formatClockPreviewSample(draft: ClockDraftState): string {
    if (draft.mode === 'remaining') {
        const mins = Math.max(0, parseInt(draft.minutes, 10) || 0);
        const secs = Math.max(0, Math.min(59, parseInt(draft.seconds, 10) || 0));
        const total = Math.max(1, mins * 60 + secs);
        return formatHms(total);
    }
    if (draft.mode === 'elapsed') {
        return '00:00:00';
    }
    try {
        const now = new Date();
        const timeStr = new Intl.DateTimeFormat('vi-VN', {
            timeZone: draft.timezone,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
        }).format(now);
        if (!draft.showDate) return timeStr;
        const dateStr = new Intl.DateTimeFormat('vi-VN', {
            timeZone: draft.timezone,
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        }).format(now);
        return `${dateStr} ${timeStr}`;
    } catch {
        return '09:00:00';
    }
}

function normalizeClockPayload(clock: Record<string, unknown>, mode: ClockMode): Record<string, unknown> {
    const cleanPrefix = typeof clock.prefix === 'string' && clock.prefix ? { prefix: clock.prefix } : {};
    const cleanSuffix = typeof clock.suffix === 'string' && clock.suffix ? { suffix: clock.suffix } : {};
    if (mode === 'remaining') {
        const startSec =
            typeof clock.starting_value === 'number'
                ? Math.max(1, Math.round(clock.starting_value))
                : 300;
        return { type: 'remaining', starting_value: startSec, ...cleanPrefix, ...cleanSuffix };
    }
    if (mode === 'time') {
        return {
            type: 'time',
            timezone: typeof clock.timezone === 'string' && clock.timezone ? clock.timezone : 'Asia/Ho_Chi_Minh',
            ...(typeof clock.date === 'string' && clock.date ? { date: clock.date } : {}),
            ...cleanPrefix,
            ...cleanSuffix,
        };
    }
    return { type: 'elapsed', ...cleanPrefix, ...cleanSuffix };
}

function parseServerClockToDraft(
    clock: Record<string, unknown>,
    prev: ClockDraftState
): ClockDraftState {
    const rawType = clock.type;
    const mode: ClockMode =
        rawType === 'remaining' || rawType === 'elapsed' || rawType === 'time'
            ? rawType
            : prev.mode;
    const prefix = typeof clock.prefix === 'string' ? clock.prefix : '';
    const suffix = typeof clock.suffix === 'string' ? clock.suffix : '';

    if (mode === 'remaining') {
        const rawSec =
            typeof clock.current_value === 'number'
                ? clock.current_value
                : typeof clock.starting_value === 'number'
                  ? clock.starting_value
                  : 300;
        const safeSec = Math.max(1, Math.round(rawSec));
        return {
            ...prev,
            mode,
            minutes: String(Math.floor(safeSec / 60)),
            seconds: String(safeSec % 60),
            prefix,
            suffix,
        };
    }

    if (mode === 'time') {
        return {
            ...prev,
            mode,
            prefix,
            suffix,
            timezone: typeof clock.timezone === 'string' ? clock.timezone : prev.timezone,
            showDate: typeof clock.date === 'string' && clock.date.length > 0,
        };
    }

    return {
        ...prev,
        mode,
        prefix,
        suffix,
    };
}

interface ClockTabProps {
    busy: boolean;
    draft: ClockDraftState;
    hasSyncedOnce: boolean;
    activeMode: ClockMode | null;
    countdownEndAtMs: number | null;
    onDraftChange: (updater: ClockDraftState | ((prev: ClockDraftState) => ClockDraftState)) => void;
    onActiveStateChange: (
        mode: ClockMode | null,
        synced: boolean,
        nextEndAtMs?: number | null
    ) => void;
    onSetClock: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>;
    onGetClock?: () => Promise<{
        ok: boolean;
        clock?: Record<string, unknown> | null;
        error?: string;
    }>;
    onClockPayloadChange: (payload: Record<string, unknown> | null) => void;
}

function computeRemainingSec(endAtMs: number | null): number | null {
    if (endAtMs === null) return null;
    return Math.max(0, Math.ceil((endAtMs - Date.now()) / 1000));
}

export const ClockTab: FC<ClockTabProps> = memo(
    ({
        busy,
        draft,
        hasSyncedOnce,
        activeMode,
        countdownEndAtMs,
        onDraftChange,
        onActiveStateChange,
        onSetClock,
        onGetClock,
        onClockPayloadChange,
    }) => {
        const [syncing, setSyncing] = useState(false);
        const [notice, setNotice] = useState<{
            tone: 'success' | 'error' | 'info';
            text: string;
        } | null>(null);
        const [tickNowMs, setTickNowMs] = useState<number>(() => Date.now());
        const mountedRef = useRef(true);
        const submittingRef = useRef(false);

        useEffect(() => {
            mountedRef.current = true;
            return () => {
                mountedRef.current = false;
            };
        }, []);

        const liveRemainingSec =
            activeMode === 'remaining' && countdownEndAtMs !== null
                ? Math.max(0, Math.ceil((countdownEndAtMs - tickNowMs) / 1000))
                : null;

        const isCountdownRunning =
            activeMode === 'remaining' &&
            countdownEndAtMs !== null &&
            liveRemainingSec !== null &&
            liveRemainingSec > 0;

        // Dùng mốc thời gian thực (endAtMs - Date.now()) chu kỳ 250ms để khớp từng giây với MCU và không bị trôi 1s
        useEffect(() => {
            if (!isCountdownRunning || countdownEndAtMs === null) return;
            const timer = window.setInterval(() => {
                const now = Date.now();
                setTickNowMs(now);
                if (now >= countdownEndAtMs) {
                    window.clearInterval(timer);
                }
            }, 250);
            return () => window.clearInterval(timer);
        }, [countdownEndAtMs, isCountdownRunning]);

        const syncFromServer = useCallback(
            async (showFeedback: boolean) => {
                if (!onGetClock) return;
                setSyncing(true);
                try {
                    const res = await onGetClock();
                    if (!mountedRef.current) return;
                    if (!res.ok) {
                        onActiveStateChange(activeMode, true);
                        if (showFeedback) {
                            setNotice({
                                tone: 'error',
                                text: `Không đọc được trạng thái đồng hồ: ${res.error ?? 'Lỗi kết nối'}`,
                            });
                        }
                        return;
                    }
                    const serverClock = res.clock;
                    if (serverClock) {
                        const serverMode = serverClock.type;
                        const resolvedMode: ClockMode =
                            serverMode === 'remaining' ||
                            serverMode === 'elapsed' ||
                            serverMode === 'time'
                                ? serverMode
                                : 'remaining';
                        onDraftChange((prev) => parseServerClockToDraft(serverClock, prev));
                        onClockPayloadChange(normalizeClockPayload(serverClock, resolvedMode));
                        // Pexip GET get_clock chỉ trả về cấu hình gốc (`starting_value`), KHÔNG trả về số giây còn lại thực tế.
                        // Vì vậy KHÔNG được reset countdown về `starting_value` khi bấm Đồng bộ (nếu đã về 00:00:00 thì giữ nguyên 00:00:00).
                        if (resolvedMode !== 'remaining') {
                            onActiveStateChange(resolvedMode, true, null);
                        } else {
                            onActiveStateChange(resolvedMode, true);
                            setTickNowMs(Date.now());
                        }
                        if (showFeedback) {
                            setNotice({
                                tone: 'info',
                                text:
                                    resolvedMode === 'remaining' &&
                                    countdownEndAtMs !== null &&
                                    computeRemainingSec(countdownEndAtMs) === 0
                                        ? 'Đồng bộ: Đếm ngược đã về 00:00:00 (hết giờ, vẫn đang hiển thị trên video cho đến khi bấm Tắt Đồng hồ).'
                                        : `Đồng bộ thành công: Đang bật (${MODE_LABELS[resolvedMode]}).`,
                            });
                        }
                    } else {
                        onClockPayloadChange(null);
                        onActiveStateChange(null, true, null);
                        if (showFeedback) {
                            setNotice({
                                tone: 'info',
                                text: 'Đồng bộ thành công: Đồng hồ hiện đang tắt.',
                            });
                        }
                    }
                } catch {
                    if (mountedRef.current && showFeedback) {
                        setNotice({
                            tone: 'error',
                            text: 'Không đọc được trạng thái đồng hồ từ MCU.',
                        });
                    }
                } finally {
                    if (mountedRef.current) setSyncing(false);
                }
            },
            [
                activeMode,
                countdownEndAtMs,
                onActiveStateChange,
                onClockPayloadChange,
                onDraftChange,
                onGetClock,
            ]
        );

        useEffect(() => {
            if (hasSyncedOnce || !onGetClock) return;
            queueMicrotask(() => {
                if (mountedRef.current) void syncFromServer(false);
            });
        }, [hasSyncedOnce, onGetClock, syncFromServer]);

        const handleClockModeChange = useCallback(
            (mode: ClockMode) => {
                onDraftChange((prev) => ({
                    ...prev,
                    mode,
                    // Khi chuyển sang Giờ hệ thống có ngày (đã 19 ký tự), tự dọn prefix nếu đang quá dài
                    prefix:
                        mode === 'time' && prev.showDate && prev.prefix.length > 0
                            ? ''
                            : prev.prefix,
                }));
            },
            [onDraftChange]
        );

        const handleStartClock = useCallback(async () => {
            if (submittingRef.current) return;
            submittingRef.current = true;
            setNotice(null);
            const cleanPrefix = sanitizeSingleLine(draft.prefix);
            const cleanSuffix = sanitizeSingleLine(draft.suffix);

            let payload: Record<string, unknown>;
            let startedTotalSec: number | null = null;
            if (draft.mode === 'remaining') {
                const mins = Math.max(0, parseInt(draft.minutes, 10) || 0);
                const secs = Math.max(0, Math.min(59, parseInt(draft.seconds, 10) || 0));
                const totalSec = Math.min(31536000, Math.max(1, mins * 60 + secs));
                startedTotalSec = totalSec;
                payload = {
                    type: 'remaining',
                    starting_value: totalSec,
                    ...(cleanPrefix ? { prefix: cleanPrefix } : {}),
                    ...(cleanSuffix ? { suffix: cleanSuffix } : {}),
                };
            } else if (draft.mode === 'elapsed') {
                payload = {
                    type: 'elapsed',
                    ...(cleanPrefix ? { prefix: cleanPrefix } : {}),
                    ...(cleanSuffix ? { suffix: cleanSuffix } : {}),
                };
            } else {
                payload = {
                    type: 'time',
                    timezone: draft.timezone || 'Asia/Ho_Chi_Minh',
                    ...(draft.showDate ? { date: 'dd/mm/yyyy' } : {}),
                    ...(cleanPrefix ? { prefix: cleanPrefix } : {}),
                    ...(cleanSuffix ? { suffix: cleanSuffix } : {}),
                };
            }

            try {
                const requestSentAt = Date.now();
                const t0 = performance.now();
                const res = await onSetClock(payload);
                const elapsedMs = Math.round(performance.now() - t0);
                if (!mountedRef.current) return;

                if (res.ok) {
                    const nextEndAtMs =
                        startedTotalSec !== null ? requestSentAt + startedTotalSec * 1000 : null;
                    onClockPayloadChange(payload);
                    onActiveStateChange(draft.mode, true, nextEndAtMs);
                    setTickNowMs(Date.now());
                    setNotice({
                        tone: 'success',
                        text: `MCU đã nhận lệnh (${elapsedMs}ms). Video trên điểm cầu sẽ hiện sau ~3–5s theo chu kỳ Keyframe của Pexip.`,
                    });
                } else {
                    setNotice({
                        tone: 'error',
                        text: `Không thể bật đồng hồ (${res.error ?? 'Lỗi không xác định'}). Hãy kiểm tra "Enable clock" trên Pexip Management Node.`,
                    });
                }
            } finally {
                submittingRef.current = false;
            }
        }, [draft, onActiveStateChange, onClockPayloadChange, onSetClock]);

        const handleStopClock = useCallback(async () => {
            if (submittingRef.current) return;
            submittingRef.current = true;
            setNotice(null);
            try {
                const t0 = performance.now();
                const res = await onSetClock({});
                const elapsedMs = Math.round(performance.now() - t0);
                if (!mountedRef.current) return;

                if (res.ok) {
                    onClockPayloadChange(null);
                    onActiveStateChange(null, true, null);
                    setNotice({
                        tone: 'success',
                        text: `Đã tắt đồng hồ (${elapsedMs}ms). Overlay sẽ biến mất sau ~2–4s trên luồng video.`,
                    });
                } else {
                    setNotice({
                        tone: 'error',
                        text: `Không thể tắt đồng hồ: ${res.error ?? 'Lỗi không xác định'}`,
                    });
                }
            } finally {
                submittingRef.current = false;
            }
        }, [onActiveStateChange, onClockPayloadChange, onSetClock]);

        const previewText = useMemo(() => {
            const sample = formatClockPreviewSample(draft);
            return `${sanitizeSingleLine(draft.prefix)}${sample}${sanitizeSingleLine(draft.suffix)}`;
        }, [draft]);

        const previewLength = previewText.length;
        const isOverSafeLength = previewLength > PEXIP_CLOCK_SAFE_MAX_CHARS;
        const quickPrefixes = QUICK_PREFIXES_BY_MODE[draft.mode];
        const activeMins = parseInt(draft.minutes, 10) || 0;
        const activeSecs = parseInt(draft.seconds, 10) || 0;

        return (
            <div className="ops-subpanel p-3 flex flex-col gap-2">
                {/* Hàng 1: Chế độ & cấu hình thời gian / múi giờ */}
                <div className="flex items-center gap-2 flex-wrap">
                    <select
                        className="ops-select ops-select--sm"
                        value={draft.mode}
                        onChange={(e) => handleClockModeChange(e.target.value as ClockMode)}
                    >
                        <option value="remaining">Đếm ngược (Countdown)</option>
                        <option value="elapsed">Thời gian đã trôi qua (Elapsed)</option>
                        <option value="time">Giờ hệ thống (Wall clock)</option>
                    </select>

                    {draft.mode === 'remaining' && (
                        <>
                            <div className="inline-flex items-center gap-1.5">
                                <input
                                    type="number"
                                    min={0}
                                    max={999}
                                    className="ops-input ops-input--sm w-16"
                                    value={draft.minutes}
                                    onChange={(e) =>
                                        onDraftChange((prev) => ({ ...prev, minutes: e.target.value }))
                                    }
                                    placeholder="Phút"
                                    title="Số phút đếm ngược"
                                />
                                <span className="text-[12px] text-[var(--text-muted)]">phút</span>
                                <input
                                    type="number"
                                    min={0}
                                    max={59}
                                    className="ops-input ops-input--sm w-[58px]"
                                    value={draft.seconds}
                                    onChange={(e) =>
                                        onDraftChange((prev) => ({ ...prev, seconds: e.target.value }))
                                    }
                                    placeholder="Giây"
                                    title="Số giây đếm ngược"
                                />
                                <span className="text-[12px] text-[var(--text-muted)]">giây</span>
                            </div>

                            <div className="inline-flex items-center gap-1 flex-wrap" aria-label="Chọn nhanh thời gian đếm ngược">
                                {COUNTDOWN_PRESETS_MIN.map((m) => {
                                    const isActive = activeMins === m && activeSecs === 0;
                                    return (
                                        <button
                                            key={m}
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                                onDraftChange((prev) => ({
                                                    ...prev,
                                                    minutes: String(m),
                                                    seconds: '0',
                                                }))
                                            }
                                            className={`ops-btn ops-btn--xs ${isActive ? 'ops-btn--emerald-soft font-bold' : 'font-medium'}`}
                                        >
                                            {m}p
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {draft.mode === 'time' && (
                        <>
                            <select
                                className="ops-select ops-select--sm"
                                value={draft.timezone}
                                onChange={(e) =>
                                    onDraftChange((prev) => ({ ...prev, timezone: e.target.value }))
                                }
                                title="Múi giờ hiển thị"
                            >
                                {TIMEZONE_OPTIONS.map((tz) => (
                                    <option key={tz.value} value={tz.value}>
                                        {tz.label}
                                    </option>
                                ))}
                            </select>

                            <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={draft.showDate}
                                    onChange={(e) =>
                                        onDraftChange((prev) => ({
                                            ...prev,
                                            showDate: e.target.checked,
                                        }))
                                    }
                                />
                                <span>Hiện ngày (dd/mm/yyyy)</span>
                            </label>
                        </>
                    )}
                </div>

                {/* Hàng 2: Prefix / Suffix & Nút thao tác */}
                <div className="flex items-center gap-2 flex-wrap">
                    <input
                        className="ops-input ops-input--sm flex-[1_1_180px] min-w-[140px]"
                        value={draft.prefix}
                        onChange={(e) =>
                            onDraftChange((prev) => ({
                                ...prev,
                                prefix: sanitizeSingleLine(e.target.value),
                            }))
                        }
                        placeholder="Tiền tố ngắn (VD: 'Còn: ')"
                        title="Pexip MCU giới hạn ~20 ký tự trên khung đồng hồ, vượt quá sẽ tự cắt '...'"
                    />
                    <input
                        className="ops-input ops-input--sm flex-[0_1_130px] min-w-[100px]"
                        value={draft.suffix}
                        onChange={(e) =>
                            onDraftChange((prev) => ({
                                ...prev,
                                suffix: sanitizeSingleLine(e.target.value),
                            }))
                        }
                        placeholder="Hậu tố (Suffix)"
                    />

                    <div className="inline-flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStartClock()}
                            className="ops-btn ops-btn--sm ops-btn--success"
                        >
                            Bật Đồng hồ
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleStopClock()}
                            className="ops-btn ops-btn--sm ops-btn--danger"
                        >
                            Tắt Đồng hồ
                        </button>
                        {onGetClock && (
                            <button
                                type="button"
                                disabled={busy || syncing}
                                onClick={() => void syncFromServer(true)}
                                className="ops-btn ops-btn--sm"
                                title="Đồng bộ trạng thái đồng hồ hiện tại từ MCU"
                            >
                                <RefreshCw size={12} className={syncing ? 'ops-spin' : undefined} />
                                <span>Đồng bộ</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Hàng 3: Gợi ý prefix ngắn theo từng chế độ */}
                <div className="flex items-center gap-[5px] flex-wrap">
                    <span className="text-[12px] text-[var(--text-muted)]">Mẫu tiền tố an toàn:</span>
                    {quickPrefixes.map((item) => {
                        const selected = draft.prefix === item.val;
                        return (
                            <button
                                key={item.label}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                    onDraftChange((prev) => ({ ...prev, prefix: item.val }))
                                }
                                className={`ops-btn ops-btn--xs ${selected ? 'ops-btn--emerald-soft font-bold' : 'font-medium'}`}
                            >
                                {item.label}
                            </button>
                        );
                    })}
                </div>

                {/* Hàng 4: Trạng thái hiện tại, bộ đếm ký tự & Xem trước chính xác theo HH:MM:SS */}
                <div className="flex items-center gap-2 flex-wrap pt-0.5">
                    <span
                        className={`ops-badge text-[11px] inline-flex items-center gap-1 ${activeMode ? 'ops-badge--emerald' : ''}`}
                    >
                        <Clock size={11} />
                        {activeMode
                            ? activeMode === 'remaining' && liveRemainingSec !== null
                                ? liveRemainingSec === 0
                                    ? 'Đang bật: 00:00:00 (Hết giờ)'
                                    : `Đang bật: ${formatHms(liveRemainingSec)}`
                                : `Đang bật: ${MODE_LABELS[activeMode]}`
                            : 'Đang tắt'}
                    </span>

                    <span className="text-[11.5px] text-[var(--text-muted)]">
                        Xem trước:{' '}
                        <code className="px-1.5 py-[1px] bg-[var(--surface-input)] border border-[var(--border-default)] text-[var(--text-primary)] font-[var(--font-mono,monospace)]">
                            {previewText}
                        </code>
                    </span>

                    <span
                        className={`ops-badge ops-tabular text-[10.5px] ${isOverSafeLength ? 'ops-badge--amber' : ''}`}
                        title="Ngưỡng an toàn trên Pexip MCU với font mặc định là ~20 ký tự"
                    >
                        {previewLength}/{PEXIP_CLOCK_SAFE_MAX_CHARS} ký tự
                    </span>

                    {isOverSafeLength && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--badge-amber-text)]">
                            <AlertTriangle size={12} />
                            <span>Quá dài — MCU sẽ cắt đuôi &quot;...&quot;</span>
                        </span>
                    )}
                </div>

                {notice && (
                    <div
                        className={`text-[12px] px-2.5 py-1.5 border bg-[var(--surface-input)] ${
                            notice.tone === 'error'
                                ? 'border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                                : notice.tone === 'success'
                                  ? 'border-[var(--badge-emerald-border)] text-[var(--text-success)]'
                                  : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                        }`}
                    >
                        {notice.text}
                    </div>
                )}
            </div>
        );
    }
);
