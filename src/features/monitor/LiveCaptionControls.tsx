// Bảng cấu hình đưa transcript trực tiếp lên layout cuộc họp (banner Pexip).

import { useState, type CSSProperties, type FC } from 'react';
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
        <div style={styles.box}>
            <div style={styles.topRow}>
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
                    <span style={styles.meta}>
                        {state.by}
                        {state.since
                            ? ` · ${new Date(state.since).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                    </span>
                )}
            </div>

            {!canControl && <div style={styles.meta}>Chỉ operator / admin mới bật được phụ đề.</div>}
            {canControl && !isRecording && !state.enabled && (
                <div style={styles.meta}>Cần bật ghi hình (REC) để nhận lời nói làm phụ đề.</div>
            )}

            <div style={styles.grid2}>
                <label style={styles.field}>
                    <span style={styles.label}>Giữ chữ</span>
                    <select
                        className="ops-select ops-select--sm"
                        style={styles.ctrl}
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

                <label style={styles.field}>
                    <span style={styles.label}>Độ dài tối đa</span>
                    <select
                        className="ops-select ops-select--sm"
                        style={styles.ctrl}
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

            <label style={styles.field}>
                <span style={styles.label}>Tiền tố hiển thị</span>
                <input
                    className="ops-input ops-input--sm"
                    style={styles.ctrl}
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

            <label style={styles.checkRow}>
                <input
                    type="checkbox"
                    checked={opts.showSpeaker !== false}
                    disabled={disabled}
                    onChange={(e) => change({ showSpeaker: e.target.checked })}
                />
                <span>Hiện tên người nói phía trước (VD: tun: ...)</span>
            </label>

            <label style={styles.checkRow}>
                <input
                    type="checkbox"
                    checked={opts.restoreBanner}
                    disabled={disabled}
                    onChange={(e) => change({ restoreBanner: e.target.checked })}
                />
                <span>Trả lại banner cũ khi tắt phụ đề</span>
            </label>

            {(err || state.error) && <div style={styles.err}>{err ?? state.error}</div>}

            {state.enabled && state.showing && (
                <div style={styles.preview} title="Nội dung đang hiển thị trên layout Pexip">
                    <span style={styles.previewLabel}>Đang hiện trên layout</span>
                    <span style={styles.previewText}>{state.showing}</span>
                </div>
            )}
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    box: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        padding: '7px 8px',
        fontSize: 11,
        color: 'var(--text-secondary)',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
    },
    topRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
        flexWrap: 'wrap',
    },
    grid2: {
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
        gap: 6,
    },
    field: {
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        minWidth: 0,
    },
    label: {
        fontSize: 10,
        fontWeight: 600,
        color: 'var(--text-muted)',
    },
    ctrl: {
        width: '100%',
        height: 24,
        fontSize: 11,
        padding: '0 6px',
    },
    checkRow: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 10.5,
        color: 'var(--text-secondary)',
        cursor: 'pointer',
    },
    meta: {
        fontSize: 10.5,
        color: 'var(--text-muted)',
    },
    err: {
        fontSize: 10.5,
        color: 'var(--badge-red-text)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        borderRadius: 'var(--radius-sm)',
        padding: '3px 6px',
    },
    preview: {
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        padding: '4px 7px',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: 'var(--surface-panel)',
        border: '1px solid var(--border-subtle)',
        borderLeft: '2px solid var(--accent-primary)',
    },
    previewLabel: {
        fontSize: 9.5,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.03em',
        color: 'var(--text-muted)',
    },
    previewText: {
        fontSize: 11.5,
        color: 'var(--text-primary)',
        lineHeight: 1.35,
    },
};
