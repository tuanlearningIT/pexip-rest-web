// Bảng cấu hình đưa transcript trực tiếp lên layout cuộc họp (banner Pexip).

import { useState, type FC } from 'react';
import type { LiveCaptionOptions, LiveCaptionState } from '@contracts/cluster';
import { setCaptionState } from '@/context/liveTranscriptStore';
import { opsApi } from '@/services';

interface Props {
    conferenceId: string;
    state: LiveCaptionState;
    canControl: boolean;
    isRecording: boolean;
}

const HOLD_CHOICES: [number, string][] = [
    [3, '3 giây'],
    [6, '6 giây'],
    [10, '10 giây'],
    [20, '20 giây'],
    [0, 'Tới câu sau'],
];

const LENGTH_CHOICES: [number, string][] = [
    [70, '70 ký tự'],
    [110, '110 ký tự'],
    [160, '160 ký tự'],
];

export const LiveCaptionControls: FC<Props> = ({ conferenceId, state, canControl, isRecording }) => {
    const [draft, setDraft] = useState<{ base: LiveCaptionOptions; value: LiveCaptionOptions } | null>(null);
    const opts = draft && draft.base === state.options ? draft.value : state.options;
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);

    const apply = async (enabled: boolean, next: LiveCaptionOptions = opts) => {
        setBusy(true);
        setErr(null);
        try {
            setCaptionState(conferenceId, await opsApi.setLiveCaptions(conferenceId, enabled, next));
            setDraft(null);
        } catch (e) {
            setErr((e as Error).message);
        } finally {
            setBusy(false);
        }
    };

    const change = (patch: Partial<LiveCaptionOptions>) => {
        const next = { ...opts, ...patch };
        setDraft({ base: state.options, value: next });
        if (state.enabled) void apply(true, next);
    };

    const disabled = !canControl || busy;

    return (
        <div className="flex flex-col gap-1.5 px-2 py-[7px] text-[11px] text-[var(--text-secondary)] border-b border-[var(--border-subtle)] bg-[var(--surface-sub)]">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void apply(!state.enabled)}
                    className={`ops-btn ops-btn--xs ${state.enabled ? 'ops-btn--red-soft' : 'ops-btn--primary'}`}
                    title={
                        state.enabled
                            ? 'Ngừng hiện phụ đề trên layout cuộc họp'
                            : 'Hiện từng câu nói lên layout cuộc họp (mọi điểm cầu đều thấy)'
                    }
                >
                    {state.enabled ? 'Tắt phụ đề' : 'Bật phụ đề lên layout'}
                </button>
                {state.enabled && state.by && (
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                        {state.by}
                        {state.since
                            ? ` · ${new Date(state.since).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                    </span>
                )}
            </div>

            {!canControl && (
                <div className="text-[10.5px] text-[var(--text-muted)]">
                    Chỉ operator / admin mới bật được phụ đề.
                </div>
            )}
            {canControl && !isRecording && !state.enabled && (
                <div className="text-[10.5px] text-[var(--text-muted)]">
                    Cần bật ghi hình (REC) để nhận lời nói làm phụ đề.
                </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">Giữ chữ</span>
                    <select
                        className="ops-select ops-select--sm w-full h-6 text-[11px] px-1.5"
                        value={opts.holdSeconds}
                        disabled={disabled}
                        onChange={(e) => change({ holdSeconds: Number(e.target.value) })}
                    >
                        {HOLD_CHOICES.map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">Độ dài tối đa</span>
                    <select
                        className="ops-select ops-select--sm w-full h-6 text-[11px] px-1.5"
                        value={opts.maxChars}
                        disabled={disabled}
                        onChange={(e) => change({ maxChars: Number(e.target.value) })}
                    >
                        {LENGTH_CHOICES.map(([v, l]) => (
                            <option key={v} value={v}>
                                {l}
                            </option>
                        ))}
                        {!LENGTH_CHOICES.some(([v]) => v === opts.maxChars) && (
                            <option value={opts.maxChars}>{opts.maxChars} ký tự</option>
                        )}
                    </select>
                </label>
            </div>

            <label className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[10px] font-semibold text-[var(--text-muted)]">Tiền tố hiển thị</span>
                <input
                    className="ops-input ops-input--sm w-full h-6 text-[11px] px-1.5"
                    value={opts.prefix}
                    maxLength={40}
                    disabled={disabled}
                    placeholder="VD: Phụ đề: "
                    onChange={(e) => setDraft({ base: state.options, value: { ...opts, prefix: e.target.value } })}
                    onBlur={() => {
                        if (state.enabled && opts.prefix !== state.options.prefix) void apply(true);
                    }}
                />
            </label>

            <label className="inline-flex items-center gap-[5px] text-[10.5px] text-[var(--text-secondary)] cursor-pointer">
                <input
                    type="checkbox"
                    checked={opts.showSpeaker !== false}
                    disabled={disabled}
                    onChange={(e) => change({ showSpeaker: e.target.checked })}
                />
                <span>Hiện tên người nói phía trước (VD: tun: ...)</span>
            </label>

            <label className="inline-flex items-center gap-[5px] text-[10.5px] text-[var(--text-secondary)] cursor-pointer">
                <input
                    type="checkbox"
                    checked={opts.restoreBanner}
                    disabled={disabled}
                    onChange={(e) => change({ restoreBanner: e.target.checked })}
                />
                <span>Trả lại banner cũ khi tắt phụ đề</span>
            </label>

            {(err || state.error) && (
                <div className="text-[10.5px] text-[var(--badge-red-text)] bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] px-1.5 py-[3px]">
                    {err ?? state.error}
                </div>
            )}

            {state.enabled && state.showing && (
                <div
                    className="flex flex-col gap-[1px] px-[7px] py-1 bg-[var(--surface-panel)] border border-[var(--border-subtle)] border-l-2 border-l-[var(--accent-primary)]"
                    title="Nội dung đang hiển thị trên layout Pexip"
                >
                    <span className="text-[9.5px] font-bold uppercase tracking-[0.03em] text-[var(--text-muted)]">
                        Đang hiện trên layout
                    </span>
                    <span className="text-[11.5px] text-[var(--text-primary)] leading-[1.35]">
                        {state.showing}
                    </span>
                </div>
            )}
        </div>
    );
};
