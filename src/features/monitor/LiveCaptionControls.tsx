// Bảng cấu hình đưa transcript trực tiếp lên layout cuộc họp (banner Pexip).

import { useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import type { LiveCaptionOptions, LiveCaptionState } from '@contracts/cluster';
import { setCaptionState } from '@/context/liveTranscriptStore';
import { getIntlLocale } from '@/i18n';
import { opsApi } from '@/services';

interface Props {
    conferenceId: string;
    state: LiveCaptionState;
    canControl: boolean;
    isRecording: boolean;
}

const HOLD_VALUES = [3, 6, 10, 20, 0] as const;
const LENGTH_VALUES = [70, 110, 160] as const;

export const LiveCaptionControls: FC<Props> = ({ conferenceId, state, canControl, isRecording }) => {
    const { t } = useTranslation();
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
                            ? t('monitor.transcript.captionToggleOffTitle')
                            : t('monitor.transcript.captionToggleOnTitle')
                    }
                >
                    {state.enabled ? t('monitor.transcript.captionTurnOff') : t('monitor.transcript.captionTurnOn')}
                </button>
                {state.enabled && state.by && (
                    <span className="text-[10.5px] text-[var(--text-muted)]">
                        {state.by}
                        {state.since
                            ? ` · ${new Date(state.since).toLocaleTimeString(getIntlLocale(), { hour: '2-digit', minute: '2-digit' })}`
                            : ''}
                    </span>
                )}
            </div>

            {!canControl && (
                <div className="text-[10.5px] text-[var(--text-muted)]">
                    {t('monitor.transcript.captionRoleHint')}
                </div>
            )}
            {canControl && !isRecording && !state.enabled && (
                <div className="text-[10.5px] text-[var(--text-muted)]">
                    {t('monitor.transcript.captionRecHint')}
                </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                        {t('monitor.transcript.captionHoldLabel')}
                    </span>
                    <select
                        className="ops-select ops-select--sm w-full h-6 text-[11px] px-1.5"
                        value={opts.holdSeconds}
                        disabled={disabled}
                        onChange={(e) => change({ holdSeconds: Number(e.target.value) })}
                    >
                        {HOLD_VALUES.map((v) => (
                            <option key={v} value={v}>
                                {v === 0
                                    ? t('monitor.transcript.captionHoldUntilNext')
                                    : t('monitor.transcript.captionHoldSeconds', { sec: v })}
                            </option>
                        ))}
                    </select>
                </label>

                <label className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                        {t('monitor.transcript.captionMaxLenLabel')}
                    </span>
                    <select
                        className="ops-select ops-select--sm w-full h-6 text-[11px] px-1.5"
                        value={opts.maxChars}
                        disabled={disabled}
                        onChange={(e) => change({ maxChars: Number(e.target.value) })}
                    >
                        {LENGTH_VALUES.map((v) => (
                            <option key={v} value={v}>
                                {t('monitor.transcript.captionMaxChars', { count: v })}
                            </option>
                        ))}
                        {!LENGTH_VALUES.some((v) => v === opts.maxChars) && (
                            <option value={opts.maxChars}>
                                {t('monitor.transcript.captionMaxChars', { count: opts.maxChars })}
                            </option>
                        )}
                    </select>
                </label>
            </div>

            <label className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                    {t('monitor.transcript.captionPrefixLabel')}
                </span>
                <input
                    className="ops-input ops-input--sm w-full h-6 text-[11px] px-1.5"
                    value={opts.prefix}
                    maxLength={40}
                    disabled={disabled}
                    placeholder={t('monitor.transcript.captionPrefixPlaceholder')}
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
                <span>{t('monitor.transcript.captionShowSpeaker')}</span>
            </label>

            <label className="inline-flex items-center gap-[5px] text-[10.5px] text-[var(--text-secondary)] cursor-pointer">
                <input
                    type="checkbox"
                    checked={opts.restoreBanner}
                    disabled={disabled}
                    onChange={(e) => change({ restoreBanner: e.target.checked })}
                />
                <span>{t('monitor.transcript.captionRestoreBanner')}</span>
            </label>

            {(err || state.error) && (
                <div className="text-[10.5px] text-[var(--badge-red-text)] bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] px-1.5 py-[3px]">
                    {err ?? state.error}
                </div>
            )}

            {state.enabled && state.showing && (
                <div
                    className="flex flex-col gap-[1px] px-[7px] py-1 bg-[var(--surface-panel)] border border-[var(--border-subtle)] border-l-2 border-l-[var(--accent-primary)]"
                    title={t('monitor.transcript.captionShowingTitle')}
                >
                    <span className="text-[9.5px] font-bold uppercase tracking-[0.03em] text-[var(--text-muted)]">
                        {t('monitor.transcript.captionShowingHeader')}
                    </span>
                    <span className="text-[11.5px] text-[var(--text-primary)] leading-[1.35]">
                        {state.showing}
                    </span>
                </div>
            )}
        </div>
    );
};
