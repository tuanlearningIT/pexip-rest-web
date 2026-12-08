// Khung "Transcript trực tiếp" trong cột Giám sát: hiện từng câu nói ngay khi recorder nhận dạng xong
// (chỉ chạy khi phòng đang ghi hình REC).

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import {
    ArrowDown,
    Captions,
    Check,
    ChevronDown,
    ChevronRight,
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
import { LiveCaptionControls } from './LiveCaptionControls';

interface Props {
    conferenceAlias: string;
    participants: readonly PexipParticipant[];
    recorderEnabled: boolean;
    /** Người dùng có quyền điều khiển phòng (bật phụ đề trên layout). */
    canControl: boolean;
}

const COLLAPSE_KEY = 'ops.liveTranscript.collapsed';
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

function readCollapsed() {
    try {
        return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
        return false;
    }
}

const LiveTranscriptPanelComponent: FC<Props> = ({ conferenceAlias, participants, recorderEnabled, canControl }) => {
    const conf = useConferenceByAlias(conferenceAlias, Boolean(conferenceAlias));
    const room = useLiveTranscript(conf?.id, conferenceAlias);
    const [collapsed, setCollapsed] = useState(readCollapsed);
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
        const q = search.trim().toLowerCase();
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
                            reason: 'recorder chưa bật transcript trực tiếp',
                        }
                    );
                }
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, [isRecording, recorderEnabled, recording?.sessionId]);

    useEffect(() => {
        if (!follow || collapsed || search.trim()) return;
        const el = listRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [lines.length, follow, collapsed, search]);

    const onScroll = () => {
        const el = listRef.current;
        if (!el) return;
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        if (atBottom !== follow) setFollow(atBottom);
    };

    const toggle = () => {
        setCollapsed((v) => {
            try {
                localStorage.setItem(COLLAPSE_KEY, v ? '0' : '1');
            } catch {
                /* bỏ qua */
            }
            return !v;
        });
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
        ? { text: 'Chưa ghi', cls: 'ops-badge' }
        : st.state === 'on'
            ? {
                  text: st.latencyMs ? `LIVE · ${Math.max(1, Math.round(st.latencyMs / 1000))}s` : 'LIVE',
                  cls: 'ops-badge ops-badge--emerald',
              }
            : st.state === 'starting'
                ? { text: 'Đang nạp…', cls: 'ops-badge ops-badge--amber' }
                : st.state === 'lagging'
                    ? { text: 'Trễ', cls: 'ops-badge ops-badge--amber' }
                    : st.state === 'error'
                        ? { text: 'Lỗi', cls: 'ops-badge ops-badge--red' }
                        : liveInfo && !liveInfo.enabled
                            ? { text: 'Chưa bật', cls: 'ops-badge' }
                            : { text: 'Chờ tiếng', cls: 'ops-badge ops-badge--sky' };

    let empty: string | null = null;
    if (!lines.length) {
        if (!recorderEnabled) empty = 'Hệ thống chưa cấu hình máy chủ Recorder.';
        else if (!conf) empty = 'Phòng họp chưa diễn ra.';
        else if (!isRecording) empty = 'Bấm REC để tự động nhận dạng giọng nói trực tiếp theo từng câu.';
        else if (liveInfo && !liveInfo.enabled)
            empty = `Recorder chưa bật transcript trực tiếp (${liveInfo.reason ?? 'thiếu whisper-server'}).`;
        else if (st.state === 'starting') empty = 'Đang nạp model nhận dạng tiếng Việt…';
        else if (st.state === 'error') empty = st.message ?? 'Lỗi nhận dạng giọng nói.';
        else empty = 'Đang lắng nghe… nội dung sẽ hiện sau mỗi câu nói.';
    }

    return (
        <div style={styles.wrap}>
            <div className="rmx-pane-header" style={styles.header}>
                <button
                    type="button"
                    onClick={toggle}
                    style={styles.toggleBtn}
                    title={collapsed ? 'Mở khung Transcript trực tiếp' : 'Thu gọn khung Transcript'}
                >
                    {collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    <Captions size={12} color="var(--text-accent)" />
                    <span style={styles.titleText}>Transcript trực tiếp</span>
                    {lines.length > 0 && (
                        <span className="ops-tabular" style={styles.countText}>
                            ({lines.length})
                        </span>
                    )}
                </button>

                <div style={styles.headerRight}>
                    <span className={statusBadge.cls} style={styles.statusBadge} title={st.message}>
                        {isRecording && st.state === 'on' && <span style={styles.liveDot} />}
                        {statusBadge.text}
                    </span>
                    {!collapsed && lines.length > 0 && (
                        <>
                            <button
                                type="button"
                                className="ops-icon-btn"
                                style={{
                                    ...styles.hdrIconBtn,
                                    color: copied ? 'var(--badge-emerald-text)' : undefined,
                                }}
                                onClick={handleCopy}
                                title={copied ? 'Đã sao chép toàn bộ' : 'Sao chép toàn bộ transcript'}
                            >
                                {copied ? <Check size={11} /> : <Copy size={11} />}
                            </button>
                            <button
                                type="button"
                                className="ops-icon-btn"
                                style={styles.hdrIconBtn}
                                onClick={download}
                                title="Tải file .txt"
                            >
                                <Download size={11} />
                            </button>
                        </>
                    )}
                </div>
            </div>

            {!collapsed && (
                <>
                    {/* Thanh điều khiển nhanh: Bật/tắt phụ đề 1-click + Cài đặt + Lọc nhanh */}
                    {(conf || lines.length > 0) && (
                        <div style={styles.controlBar}>
                            {conf && (
                                <div style={styles.captionGroup}>
                                    <button
                                        type="button"
                                        disabled={!canControl || captionBusy}
                                        onClick={() => void handleQuickToggleCaption()}
                                        className={`ops-btn ops-btn--xs ${room.captions.enabled ? 'ops-btn--red-soft' : ''}`}
                                        style={styles.captionToggleBtn}
                                        title={
                                            room.captions.enabled
                                                ? 'Tắt phụ đề đang hiện trên layout cuộc họp'
                                                : 'Bật phụ đề trực tiếp lên layout cuộc họp'
                                        }
                                        aria-pressed={room.captions.enabled}
                                    >
                                        <MonitorPlay size={11} />
                                        <span>{room.captions.enabled ? 'Đang hiện phụ đề' : 'Phụ đề layout'}</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`ops-icon-btn${showCaptionOpts ? ' ops-icon-btn--active' : ''}`}
                                        style={styles.settingsBtn}
                                        onClick={() => setShowCaptionOpts((v) => !v)}
                                        title="Cài đặt phụ đề trên layout"
                                        aria-expanded={showCaptionOpts}
                                    >
                                        <Settings2 size={11} />
                                    </button>
                                </div>
                            )}

                            {lines.length > 0 && (
                                <div className="ops-search-box" style={styles.searchBox}>
                                    <Search size={10.5} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                                    <input
                                        className="ops-bare-input"
                                        style={styles.searchInput}
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Lọc nội dung..."
                                        aria-label="Lọc nội dung transcript"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            className="ops-search-clear"
                                            onClick={() => setSearch('')}
                                            title="Xóa từ khóa lọc"
                                        >
                                            <X size={10} />
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {showCaptionOpts && conf && (
                        <LiveCaptionControls
                            conferenceId={conf.id}
                            state={room.captions}
                            canControl={canControl}
                            isRecording={isRecording}
                        />
                    )}

                    {empty ? (
                        <div style={styles.empty}>{empty}</div>
                    ) : (
                        <div style={styles.listWrap}>
                            <div ref={listRef} style={styles.list} onScroll={onScroll} aria-live="polite">
                                {filteredLines.length === 0 ? (
                                    <div style={styles.empty}>Không tìm thấy câu khớp "{search.trim()}".</div>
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
                                {st.state === 'lagging' && <div style={styles.note}>{st.message}</div>}
                            </div>

                            {!follow && !search.trim() && (
                                <button
                                    type="button"
                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                    style={styles.jumpBtn}
                                    onClick={() => setFollow(true)}
                                    title="Cuộn xuống câu mới nhất"
                                >
                                    <ArrowDown size={10} /> Mới nhất
                                </button>
                            )}
                        </div>
                    )}
                </>
            )}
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
    return (
        <div style={{ ...styles.line, ...(fresh ? styles.lineFresh : undefined) }}>
            <span className="ops-mono ops-tabular" style={styles.time}>
                {hhmmss(line.localAt)}
            </span>
            <span style={styles.textBody}>
                {line.speaker && (
                    <button
                        type="button"
                        onClick={() => onPickSpeaker(line.speaker!)}
                        style={{ ...styles.speakerBtn, color: colorOf(line.speaker) }}
                        title={`Lọc các câu nói của ${line.speaker}`}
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

const styles: Record<string, CSSProperties> = {
    wrap: {
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--surface-panel)',
        minWidth: 0,
    },
    header: {
        height: 28,
        padding: '0 6px 0 8px',
        gap: 4,
    },
    toggleBtn: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        fontWeight: 700,
        padding: 0,
        cursor: 'pointer',
        minWidth: 0,
        overflow: 'hidden',
    },
    titleText: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    countText: {
        fontSize: 10,
        fontWeight: 600,
        color: 'var(--text-muted)',
        flexShrink: 0,
    },
    headerRight: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        flexShrink: 0,
    },
    statusBadge: {
        fontSize: 9.5,
        padding: '1px 5px',
        gap: 4,
    },
    liveDot: {
        width: 6,
        height: 6,
        borderRadius: '50%',
        backgroundColor: 'var(--status-success)',
        flexShrink: 0,
    },
    hdrIconBtn: {
        width: 20,
        height: 20,
        border: 'none',
    },
    controlBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '4px 6px',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        minWidth: 0,
    },
    captionGroup: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        flexShrink: 0,
    },
    captionToggleBtn: {
        height: 22,
        padding: '0 6px',
        fontSize: 10.5,
    },
    settingsBtn: {
        width: 22,
        height: 22,
    },
    searchBox: {
        flex: '1 1 0',
        minWidth: 0,
        height: 22,
        padding: '0 5px',
        gap: 4,
    },
    searchInput: {
        fontSize: 11,
    },
    listWrap: {
        position: 'relative',
        minWidth: 0,
    },
    list: {
        minHeight: 68,
        maxHeight: 196,
        overflowY: 'auto',
        padding: '3px 0',
        fontSize: 11.5,
        lineHeight: 1.42,
        color: 'var(--text-primary)',
    },
    line: {
        display: 'flex',
        alignItems: 'baseline',
        gap: 6,
        padding: '3px 8px',
        borderLeft: '2px solid transparent',
        transition: 'background-color 0.4s ease, border-color 0.4s ease',
    },
    lineFresh: {
        backgroundColor: 'var(--badge-sky-bg)',
        borderLeftColor: 'var(--accent-primary)',
    },
    time: {
        flexShrink: 0,
        fontSize: 9.5,
        color: 'var(--text-dim)',
    },
    textBody: {
        minWidth: 0,
        wordBreak: 'break-word',
    },
    speakerBtn: {
        display: 'inline',
        border: 'none',
        background: 'transparent',
        padding: 0,
        marginRight: 5,
        fontSize: 'inherit',
        fontWeight: 700,
        cursor: 'pointer',
    },
    jumpBtn: {
        position: 'absolute',
        right: 10,
        bottom: 6,
        height: 21,
        padding: '0 7px',
        fontSize: 10,
        boxShadow: 'var(--shadow-popover)',
    },
    empty: {
        padding: '10px 10px',
        fontSize: 11,
        lineHeight: 1.45,
        color: 'var(--text-muted)',
        textAlign: 'center',
    },
    note: {
        padding: '4px 8px',
        fontSize: 10.5,
        color: 'var(--badge-amber-text)',
    },
};
