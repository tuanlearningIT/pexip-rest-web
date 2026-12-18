// Khung "Transcript trực tiếp" trong cột Giám sát: hiện từng câu nói ngay khi recorder nhận dạng xong
// (chỉ chạy khi phòng đang ghi hình REC).

import { memo, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ArrowDown,
    Captions,
    Check,
    Copy,
    Download,
    MonitorPlay,
    Search,
    Settings2,
    X,
} from 'lucide-react';
import { setCaptionState, useLiveTranscript, type LiveLine } from '@/context/liveTranscriptStore';
import { useConferenceByAlias } from '@/context/opsRoomSelectors';
import { rememberParticipantNames } from '@/context/speakerActivity';
import { opsApi } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import { safeTrim } from '@/utils/formatters';
import { LiveCaptionControls } from './LiveCaptionControls';

interface Props {
    conferenceAlias: string;
    participants: readonly PexipParticipant[];
    recorderEnabled: boolean;
    /** Người dùng có quyền điều khiển phòng (bật phụ đề trên layout). */
    canControl: boolean;
    fillHeight?: boolean;
}

const SPEAKER_TOKENS = [
    'var(--text-accent)',
    'var(--badge-emerald-text)',
    'var(--badge-amber-text)',
    'var(--badge-indigo-text)',
    'var(--badge-red-text)',
];

const pad = (n: number) => String(n).padStart(2, '0');
const hhmmss = (ms: number) => {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};
const colorOf = (name: string) => {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return SPEAKER_TOKENS[h % SPEAKER_TOKENS.length];
};

const LiveTranscriptPanelComponent: FC<Props> = ({
    conferenceAlias,
    participants,
    recorderEnabled,
    canControl,
    fillHeight = false,
}) => {
    const { t } = useTranslation();
    const conf = useConferenceByAlias(conferenceAlias, Boolean(conferenceAlias));
    const room = useLiveTranscript(conf?.id, conferenceAlias);
    const [follow, setFollow] = useState(true);
    const [showCaptionOpts, setShowCaptionOpts] = useState(false);
    const [captionBusy, setCaptionBusy] = useState(false);
    const [copied, setCopied] = useState(false);
    const [search, setSearch] = useState('');
    const [liveInfo, setLiveInfo] = useState<{ enabled: boolean; reason?: string } | null>(null);
    const listRef = useRef<HTMLDivElement | null>(null);
    const copyTimerRef = useRef<number | null>(null);

    useEffect(() => {
        rememberParticipantNames(participants, conferenceAlias);
    }, [conferenceAlias, participants]);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        };
    }, []);

    const recording = conf?.recording;
    const isRecording = Boolean(recording && recording.mode === 'recorder' && recording.status !== 'error');
    const lines = useMemo(
        () => (room.sessionId && recording && room.sessionId !== recording.sessionId && isRecording ? [] : room.lines),
        [isRecording, recording, room.lines, room.sessionId]
    );

    const filteredLines = useMemo(() => {
        const q = safeTrim(search).toLowerCase();
        if (!q) return lines;
        return lines.filter(
            (l) =>
                l.text.toLowerCase().includes(q) ||
                (l.speaker ? l.speaker.toLowerCase().includes(q) : false)
        );
    }, [lines, search]);

    const lastLineId = lines.length > 0 ? lines[lines.length - 1].id : null;
    const [freshLineId, setFreshLineId] = useState<string | null>(null);

    useEffect(() => {
        if (!lastLineId) return;
        let cancelled = false;
        queueMicrotask(() => {
            if (!cancelled) setFreshLineId(lastLineId);
        });
        const timer = window.setTimeout(() => {
            if (!cancelled) setFreshLineId((cur) => (cur === lastLineId ? null : cur));
        }, 4000);
        return () => {
            cancelled = true;
            window.clearTimeout(timer);
        };
    }, [lastLineId]);

    useEffect(() => {
        if (!isRecording || !recorderEnabled) return;
        let alive = true;
        opsApi
            .getRecordingHealth()
            .then((h) => {
                if (alive) {
                    setLiveInfo(
                        h.transcription?.live ?? {
                            enabled: false,
                            reason: t('monitor.transcript.recorderDisabledReason'),
                        }
                    );
                }
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [isRecording, recorderEnabled, recording?.sessionId, t]);

    useEffect(() => {
        if (!follow || safeTrim(search)) return;
        const el = listRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [lines.length, follow, search]);

    const onScroll = () => {
        const el = listRef.current;
        if (!el) return;
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        if (atBottom !== follow) setFollow(atBottom);
    };

    const plain = useMemo(
        () => lines.map((l) => `[${hhmmss(l.localAt)}]${l.speaker ? ` ${l.speaker}:` : ''} ${l.text}`).join('\n'),
        [lines]
    );

    const handleCopy = () => {
        if (!plain) return;
        void navigator.clipboard?.writeText(plain);
        setCopied(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
            copyTimerRef.current = null;
            setCopied(false);
        }, 1600);
    };

    const handleQuickToggleCaption = async () => {
        if (!conf || !canControl || captionBusy) return;
        setCaptionBusy(true);
        try {
            const nextState = await opsApi.setLiveCaptions(conf.id, !room.captions.enabled, room.captions.options);
            setCaptionState(conf.id, nextState);
        } catch {
            setShowCaptionOpts(true);
        } finally {
            setCaptionBusy(false);
        }
    };

    const download = () => {
        const blob = new Blob(['\uFEFF' + plain + '\n'], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        const d = new Date();
        a.download = `transcript-truc-tiep-${conferenceAlias}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };

    const st = room.status;
    const statusBadge = !isRecording
        ? { text: t('monitor.transcript.badgeOff'), cls: 'ops-badge' }
        : st.state === 'on'
            ? {
                  text: st.latencyMs
                      ? `${t('monitor.statusLive')} · ${Math.max(1, Math.round(st.latencyMs / 1000))}s`
                      : t('monitor.statusLive'),
                  cls: 'ops-badge ops-badge--emerald',
              }
            : st.state === 'starting'
                ? { text: t('monitor.transcript.badgeStarting'), cls: 'ops-badge ops-badge--amber' }
                : st.state === 'lagging'
                    ? { text: t('monitor.transcript.badgeLagging'), cls: 'ops-badge ops-badge--amber' }
                    : st.state === 'error'
                        ? { text: t('monitor.transcript.badgeError'), cls: 'ops-badge ops-badge--red' }
                        : liveInfo && !liveInfo.enabled
                            ? { text: t('monitor.transcript.badgeDisabled'), cls: 'ops-badge' }
                            : { text: t('monitor.transcript.badgeListening'), cls: 'ops-badge ops-badge--sky' };

    let empty: string | null = null;
    if (!lines.length) {
        if (!recorderEnabled) empty = t('monitor.transcript.recorderNotConfigured');
        else if (!conf) empty = t('monitor.transcript.roomNotLive');
        else if (!isRecording) empty = t('monitor.transcript.startRecPrompt');
        else if (liveInfo && !liveInfo.enabled)
            empty = t('monitor.transcript.recorderLiveDisabled', {
                reason: liveInfo.reason ?? t('monitor.transcript.missingWhisperReason'),
            });
        else if (st.state === 'starting') empty = t('monitor.transcript.loadingModel');
        else if (st.state === 'error') empty = st.message ?? t('monitor.transcript.recognitionError');
        else empty = t('monitor.transcript.listeningPrompt');
    }

    return (
        <div className={`flex flex-col bg-[var(--surface-panel)] min-w-0 ${fillHeight ? 'h-full min-h-0' : ''}`}>
            <div className="rmx-pane-header h-7 pl-2 pr-1.5 gap-1 shrink-0">
                <div className="inline-flex items-center gap-1 text-[var(--text-primary)] text-[11.5px] font-bold min-w-0 overflow-hidden">
                    <Captions size={12} className="text-[var(--text-accent)]" />
                    <span className="truncate">{t('monitor.transcript.header')}</span>
                    {lines.length > 0 && (
                        <span className="ops-tabular text-[10px] font-semibold text-[var(--text-muted)] shrink-0">
                            ({lines.length})
                        </span>
                    )}
                </div>

                <div className="inline-flex items-center gap-[3px] shrink-0">
                    <span className={`${statusBadge.cls} text-[9.5px] px-[5px] py-[1px] gap-1`} title={st.message}>
                        {isRecording && st.state === 'on' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)] shrink-0" />
                        )}
                        {statusBadge.text}
                    </span>
                    {lines.length > 0 && (
                        <>
                            <button
                                type="button"
                                className={`ops-icon-btn w-5 h-5 border-0 ${copied ? 'text-[var(--badge-emerald-text)]' : ''}`}
                                onClick={handleCopy}
                                title={copied ? t('monitor.transcript.copiedAllTitle') : t('monitor.transcript.copyAllTitle')}
                            >
                                {copied ? <Check size={11} /> : <Copy size={11} />}
                            </button>
                            <button
                                type="button"
                                className="ops-icon-btn w-5 h-5 border-0"
                                onClick={download}
                                title={t('monitor.transcript.downloadTxtTitle')}
                                aria-label={t('monitor.transcript.downloadTxtAria')}
                            >
                                <Download size={11} />
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Thanh điều khiển nhanh: Bật/tắt phụ đề 1-click + Cài đặt + Lọc nhanh */}
            {(conf || lines.length > 0) && (
                <div className="flex items-center gap-1 px-1.5 py-1 border-b border-[var(--border-subtle)] bg-[var(--surface-sub)] min-w-0 shrink-0">
                    {conf && (
                        <div className="inline-flex items-center gap-0.5 shrink-0">
                            <button
                                type="button"
                                disabled={!canControl || captionBusy}
                                onClick={() => void handleQuickToggleCaption()}
                                className={`ops-btn ops-btn--xs h-[22px] px-1.5 text-[10.5px] ${room.captions.enabled ? 'ops-btn--red-soft' : ''}`}
                                title={
                                    room.captions.enabled
                                        ? t('monitor.transcript.captionHideTitle')
                                        : t('monitor.transcript.captionShowTitle')
                                }
                                aria-pressed={room.captions.enabled}
                            >
                                <MonitorPlay size={11} />
                                <span>
                                    {room.captions.enabled
                                        ? t('monitor.transcript.captionShowingBtn')
                                        : t('monitor.transcript.captionLayoutBtn')}
                                </span>
                            </button>
                            <button
                                type="button"
                                className={`ops-icon-btn w-[22px] h-[22px]${showCaptionOpts ? ' ops-icon-btn--active' : ''}`}
                                onClick={() => setShowCaptionOpts((v) => !v)}
                                title={t('monitor.transcript.captionSettingsTitle')}
                                aria-expanded={showCaptionOpts}
                            >
                                <Settings2 size={11} />
                            </button>
                        </div>
                    )}

                    {lines.length > 0 && (
                        <div className="ops-search-box flex-1 min-w-0 h-[22px] px-[5px] gap-1">
                            <Search size={10.5} className="text-[var(--text-dim)] shrink-0" />
                            <input
                                className="ops-bare-input text-[11px]"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder={t('monitor.transcript.filterPlaceholder')}
                                aria-label={t('monitor.transcript.filterAria')}
                            />
                            {search && (
                                <button
                                    type="button"
                                    className="ops-search-clear"
                                    onClick={() => setSearch('')}
                                    title={t('monitor.transcript.clearFilterTitle')}
                                >
                                    <X size={10} />
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}

            <div className={fillHeight ? 'flex-1 min-h-0 overflow-y-auto flex flex-col' : 'flex flex-col'}>
                {showCaptionOpts && conf && (
                    <div className="shrink-0">
                        <LiveCaptionControls
                            conferenceId={conf.id}
                            state={room.captions}
                            canControl={canControl}
                            isRecording={isRecording}
                        />
                    </div>
                )}

                {empty ? (
                    <div
                        className={`p-2.5 text-[11px] leading-[1.45] text-[var(--text-muted)] text-center shrink-0 ${
                            fillHeight && !showCaptionOpts ? 'flex-1 min-h-0 flex items-center justify-center' : ''
                        }`}
                    >
                        {empty}
                    </div>
                ) : (
                        <div className={`relative min-w-0 ${fillHeight ? 'flex-1 min-h-0 flex flex-col' : ''}`}>
                            <div
                                ref={listRef}
                                className={`overflow-y-auto py-[3px] text-[11.5px] leading-[1.42] text-[var(--text-primary)] ${
                                    fillHeight ? 'min-h-[80px] flex-1' : 'min-h-[68px] max-h-[196px]'
                                }`}
                                onScroll={onScroll}
                                aria-live="polite"
                            >
                                {filteredLines.length === 0 ? (
                                    <div className="p-2.5 text-[11px] leading-[1.45] text-[var(--text-muted)] text-center">
                                        {t('monitor.transcript.noMatch', { query: safeTrim(search) })}
                                    </div>
                                ) : (
                                    filteredLines.map((l, i) => (
                                        <Line
                                            key={l.id}
                                            line={l}
                                            fresh={!search && i === filteredLines.length - 1 && l.id === freshLineId}
                                            onPickSpeaker={(name) => setSearch((cur) => (cur === name ? '' : name))}
                                        />
                                    ))
                                )}
                                {st.state === 'lagging' && (
                                    <div className="px-2 py-1 text-[10.5px] text-[var(--badge-amber-text)]">
                                        {st.message}
                                    </div>
                                )}
                            </div>

                            {!follow && !safeTrim(search) && (
                                <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--primary absolute right-2.5 bottom-1.5 h-[21px] px-[7px] text-[10px] shadow-[var(--shadow-popover)]"
                                    onClick={() => setFollow(true)}
                                    title={t('monitor.transcript.scrollLatestTitle')}
                                >
                                    <ArrowDown size={10} /> {t('monitor.transcript.latestBtn')}
                                </button>
                            )}
                        </div>
                    )}
            </div>
        </div>
    );
};

const Line = memo(function LiveTranscriptLine({
    line,
    fresh,
    onPickSpeaker,
}: {
    line: LiveLine;
    fresh: boolean;
    onPickSpeaker: (name: string) => void;
}) {
    const { t } = useTranslation();
    return (
        <div
            className={`flex items-baseline gap-1.5 px-2 py-[3px] border-l-2 transition-[background-color,border-color] duration-400 ease-in-out ${
                fresh
                    ? 'bg-[var(--badge-sky-bg)] border-l-[var(--accent-primary)]'
                    : 'border-l-transparent'
            }`}
        >
            <span className="ops-mono ops-tabular shrink-0 text-[9.5px] text-[var(--text-dim)]">
                {hhmmss(line.localAt)}
            </span>
            <span className="min-w-0 break-words">
                {line.speaker && (
                    <button
                        type="button"
                        onClick={() => onPickSpeaker(line.speaker!)}
                        className="inline border-0 bg-transparent p-0 mr-[5px] text-[length:inherit] font-bold cursor-pointer"
                        style={{ color: colorOf(line.speaker) }}
                        title={t('monitor.transcript.filterSpeakerTitle', { speaker: line.speaker })}
                    >
                        {line.speaker}:
                    </button>
                )}
                {line.text}
            </span>
        </div>
    );
});

export const LiveTranscriptPanel = memo(LiveTranscriptPanelComponent);
