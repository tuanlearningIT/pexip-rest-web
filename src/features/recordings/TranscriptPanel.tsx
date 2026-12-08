// Khung "Tóm tắt" + "Transcript" bên dưới trình phát: danh sách câu nói có mốc giờ (bấm để tua),
// tô sáng câu đang phát, lọc trong transcript, tải SRT / TXT / MD và yêu cầu tạo lại.

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type FC, type ReactNode } from 'react';
import { Download, FileText, ListChecks, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type { RecordingInfo, RecordingTranscript, TranscriptCue } from '@contracts/recording';
import { foldText, queryTerms } from '@contracts/textSearch';
import { opsApi } from '@/services';
import { Highlight } from './Highlight';
import { formatDuration } from './recordingFormatters';

type Tab = 'summary' | 'transcript';

interface Props {
    rec: RecordingInfo;
    transcript: RecordingTranscript | null;
    /** Chỉ số đoạn đang mở (RecordingSegment.index). */
    segmentIndex: number;
    currentTime: number;
    canEdit: boolean;
    busy: boolean;
    initialQuery?: string;
    onSeek: (segmentIndex: number, time: number) => void;
    onTranscribe: () => void;
    onSummarize: () => void;
}

const STATE_TEXT: Record<string, string> = {
    pending: 'Đang chờ trong hàng đợi',
    running: 'Đang xử lý',
    done: 'Hoàn tất',
    error: 'Lỗi',
    disabled: 'Chưa bật',
};

const formatRunningText = (t: RecordingInfo['transcript']) => {
    if (!t || t.state !== 'running') return '';
    if (t.stage === 'extracting') return 'Đang tách âm thanh…';
    if (t.stage === 'loading') return 'Đang nạp model…';
    return `Đang nhận dạng ${t.progress ?? 0}%`;
};

export const TranscriptPanel: FC<Props> = ({
    rec,
    transcript,
    segmentIndex,
    currentTime,
    canEdit,
    busy,
    initialQuery = '',
    onSeek,
    onTranscribe,
    onSummarize,
}) => {
    const [tab, setTab] = useState<Tab>(initialQuery ? 'transcript' : transcript?.summary ? 'summary' : 'transcript');
    const [filter, setFilter] = useState(initialQuery);
    const [follow, setFollow] = useState(true);
    const listRef = useRef<HTMLDivElement | null>(null);

    const t = rec.transcript;
    const s = rec.summary;
    const working = t?.state === 'pending' || t?.state === 'running' || s?.state === 'pending' || s?.state === 'running';
    const multi = (transcript?.segments.length ?? 0) > 1;

    const terms = useMemo(() => queryTerms(filter), [filter]);
    const rows = useMemo(() => {
        const all = (transcript?.segments ?? []).flatMap((sg) => sg.cues.map((c, i) => ({ seg: sg.index, i, c })));
        if (!terms.length) return all;
        return all.filter((r) => {
            const f = foldText(r.c.speaker ? `${r.c.speaker} ${r.c.text}` : r.c.text);
            return terms.every((x) => f.includes(x));
        });
    }, [transcript, terms]);

    const activeKey = useMemo(() => {
        const sg = transcript?.segments.find((x) => x.index === segmentIndex);
        // Câu cuối cùng đã bắt đầu (trừ hao 0,35 s vì trình phát tua sớm hơn câu một chút).
        let idx = -1;
        sg?.cues.forEach((c: TranscriptCue, i: number) => {
            if (currentTime >= c.start - 0.35 && currentTime < c.end + 0.3) idx = i;
        });
        return idx >= 0 ? `${segmentIndex}-${idx}` : null;
    }, [transcript, segmentIndex, currentTime]);

    useEffect(() => {
        if (!follow || !activeKey || tab !== 'transcript' || terms.length) return;
        const el = listRef.current?.querySelector<HTMLElement>(`[data-k="${activeKey}"]`);
        const box = listRef.current;
        if (el && box) {
            const top = el.offsetTop - box.offsetTop;
            if (top < box.scrollTop + 20 || top > box.scrollTop + box.clientHeight - 60) {
                box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: 'smooth' });
            }
        }
    }, [activeKey, follow, tab, terms.length]);

    const statusLine = (
        <div style={styles.status}>
            <span className={`ops-badge ${badge(t?.state)}`} title={t?.error}>
                <FileText size={11} /> Transcript:{' '}
                {t?.state === 'running' ? formatRunningText(t) : t ? STATE_TEXT[t.state] : 'Chưa có'}
                {t?.state === 'done' && typeof t.cues === 'number' ? ` · ${t.cues} câu` : ''}
            </span>
            <span className={`ops-badge ${badge(s?.state)}`} title={s?.error}>
                <Sparkles size={11} /> Tóm tắt: {s ? STATE_TEXT[s.state] : 'Chưa có'}
            </span>
            {t?.engine && <span style={styles.dim}>{t.engine}{s?.engine ? ` · ${s.engine}` : ''} · xử lý trên máy recorder</span>}
        </div>
    );

    const errors = [t?.state === 'error' && t.error, s?.state === 'error' && s.error, s?.state === 'disabled' && s.error]
        .filter(Boolean) as string[];

    return (
        <div className="ops-subpanel" style={styles.panel}>
            <div style={styles.head}>
                <div className="ops-segmented">
                    <button
                        type="button"
                        onClick={() => setTab('summary')}
                        className={`ops-segmented__btn${tab === 'summary' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        <ListChecks size={12} /> Tóm tắt cuộc họp
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('transcript')}
                        className={`ops-segmented__btn${tab === 'transcript' ? ' ops-segmented__btn--active' : ''}`}
                    >
                        <FileText size={12} /> Transcript
                    </button>
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {transcript && (
                        <a className="ops-btn ops-btn--xs" style={{ textDecoration: 'none' }} href={opsApi.recordingFileUrl(rec.id, 'transcript.txt', true)}>
                            <Download size={11} /> TXT
                        </a>
                    )}
                    {transcript?.segments.filter((x) => x.srt).map((x) => (
                        <a
                            key={x.index}
                            className="ops-btn ops-btn--xs"
                            style={{ textDecoration: 'none' }}
                            href={opsApi.recordingFileUrl(rec.id, x.srt!, true)}
                            title={x.srt!}
                        >
                            <Download size={11} /> SRT{multi ? ` đoạn ${x.index}` : ''}
                        </a>
                    ))}
                    {transcript?.summary && (
                        <a className="ops-btn ops-btn--xs" style={{ textDecoration: 'none' }} href={opsApi.recordingFileUrl(rec.id, 'summary.md', true)}>
                            <Download size={11} /> Tóm tắt .md
                        </a>
                    )}
                    {canEdit && (
                        <button type="button" className="ops-btn ops-btn--xs" disabled={busy || working} onClick={onTranscribe} title="Nhận dạng lại giọng nói rồi tóm tắt">
                            <RefreshCw size={11} /> {t?.state === 'done' ? 'Tạo lại transcript' : 'Tạo transcript'}
                        </button>
                    )}
                    {canEdit && transcript && (
                        <button type="button" className="ops-btn ops-btn--xs" disabled={busy || working} onClick={onSummarize}>
                            <Sparkles size={11} /> {transcript.summary ? 'Tóm tắt lại' : 'Tóm tắt'}
                        </button>
                    )}
                </div>
            </div>
            {statusLine}
            {errors.map((e) => (
                <div key={e} style={styles.warn}>{e}</div>
            ))}

            {tab === 'summary' ? (
                transcript?.summary ? (
                    <div style={styles.summary}>
                        <Markdown text={transcript.summary} onTime={(sec) => onSeek(currentSegment(transcript, segmentIndex), sec)} />
                    </div>
                ) : (
                    <div style={styles.empty}>
                        {s?.state === 'running' || s?.state === 'pending'
                            ? 'Đang tóm tắt nội dung cuộc họp…'
                            : t?.state === 'running' || t?.state === 'pending'
                                ? 'Bản tóm tắt sẽ có sau khi tạo xong transcript.'
                                : 'Chưa có bản tóm tắt.'}
                    </div>
                )
            ) : (
                <>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <div className="ops-search-box" style={{ flex: '1 1 220px', maxWidth: 360, height: 'var(--ctrl-sm, 28px)' }}>
                            <Search size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                            <input
                                className="ops-bare-input"
                                style={styles.input}
                                value={filter}
                                onChange={(e) => setFilter(e.target.value)}
                                placeholder="Lọc trong transcript (gõ có dấu hoặc không dấu)…"
                            />
                            {filter && (
                                <button type="button" className="ops-search-clear" onClick={() => setFilter('')} aria-label="Xóa lọc">
                                    <X size={11} />
                                </button>
                            )}
                        </div>
                        {terms.length > 0 && <span style={styles.dim}>{rows.length} câu khớp</span>}
                        <label style={styles.follow}>
                            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Tự cuộn theo câu đang phát
                        </label>
                    </div>
                    {!transcript ? (
                        <div style={styles.empty}>
                            {t?.state === 'running'
                                ? formatRunningText(t)
                                : t?.state === 'pending'
                                    ? 'Đang chờ đến lượt nhận dạng.'
                                    : 'Bản ghi này chưa có transcript.'}
                        </div>
                    ) : rows.length === 0 ? (
                        <div style={styles.empty}>{terms.length ? 'Không có câu nào khớp.' : 'Không nhận dạng được lời nói nào.'}</div>
                    ) : (
                        <div ref={listRef} style={styles.list}>
                            {rows.map((r, n) => {
                                const k = `${r.seg}-${r.i}`;
                                const active = k === activeKey;
                                const newSeg = multi && (n === 0 || rows[n - 1].seg !== r.seg);
                                return (
                                    <Fragment key={k}>
                                        {newSeg && <div style={styles.segHead}>Đoạn {r.seg}</div>}
                                        <button
                                            type="button"
                                            data-k={k}
                                            onClick={() => onSeek(r.seg, r.c.start)}
                                            style={{ ...styles.cue, ...(active ? styles.cueActive : null) }}
                                            title="Phát từ câu này"
                                        >
                                            <span style={styles.time}>{formatDuration(Math.floor(r.c.start))}</span>
                                            <span style={{ flex: 1 }}>
                                                {r.c.speaker && (
                                                    <span style={styles.speaker}>
                                                        <Highlight text={r.c.speaker} terms={terms} />:{' '}
                                                    </span>
                                                )}
                                                <Highlight text={r.c.text} terms={terms} />
                                            </span>
                                        </button>
                                    </Fragment>
                                );
                            })}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

function badge(state: string | undefined) {
    if (state === 'done') return 'ops-badge--emerald';
    if (state === 'error') return 'ops-badge--red';
    if (state === 'pending' || state === 'running') return 'ops-badge--amber';
    return '';
}

/** Mốc [HH:MM:SS] trong bản tóm tắt tính từ đầu đoạn; nhiều đoạn thì giữ đoạn đang mở. */
function currentSegment(t: RecordingTranscript, current: number) {
    return t.segments.some((s) => s.index === current) ? current : t.segments[0]?.index ?? current;
}

// ---------------------------------------------------------------------------
// Markdown tối giản cho bản tóm tắt: tiêu đề, gạch đầu dòng, ô việc cần làm, chữ đậm, mốc giờ bấm được.
// ---------------------------------------------------------------------------
const Markdown: FC<{ text: string; onTime: (sec: number) => void }> = ({ text, onTime }) => {
    const inline = (s: string): ReactNode[] => {
        const out: ReactNode[] = [];
        const re = /(\*\*[^*]+\*\*|\[(\d{1,2}):(\d{2}):(\d{2})\]|\[(\d{1,2}):(\d{2})\])/g;
        let last = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(s))) {
            if (m.index > last) out.push(s.slice(last, m.index));
            if (m[0].startsWith('**')) out.push(<strong key={m.index}>{m[0].slice(2, -2)}</strong>);
            else {
                const sec = m[2] !== undefined ? Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]) : Number(m[5]) * 60 + Number(m[6]);
                out.push(
                    <button key={m.index} type="button" style={styles.timeLink} onClick={() => onTime(sec)} title="Phát từ mốc này">
                        {m[0].slice(1, -1)}
                    </button>
                );
            }
            last = m.index + m[0].length;
        }
        if (last < s.length) out.push(s.slice(last));
        return out;
    };

    const blocks: ReactNode[] = [];
    let list: ReactNode[] = [];
    const flush = () => {
        if (list.length) blocks.push(<ul key={`ul${blocks.length}`} style={styles.ul}>{list}</ul>);
        list = [];
    };
    text.split(/\r?\n/).forEach((raw, i) => {
        const line = raw.trimEnd();
        const h = line.match(/^(#{1,4})\s+(.*)$/);
        const task = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
        const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        if (h) {
            flush();
            blocks.push(<div key={i} style={h[1].length <= 2 ? styles.h2 : styles.h3}>{inline(h[2])}</div>);
        } else if (task) {
            list.push(
                <li key={i} style={styles.task}>
                    <span style={styles.box}>{task[1].trim() ? '☑' : '☐'}</span>
                    <span>{inline(task[2])}</span>
                </li>
            );
        } else if (li) {
            list.push(<li key={i}>{inline(li[1])}</li>);
        } else if (!line.trim()) {
            flush();
        } else {
            flush();
            blocks.push(<p key={i} style={styles.p}>{inline(line)}</p>);
        }
    });
    flush();
    return <>{blocks}</>;
};

const styles: Record<string, CSSProperties> = {
    panel: { padding: 12, display: 'flex', flexDirection: 'column', gap: 10 },
    head: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    status: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
    dim: { fontSize: 'var(--text-xs, 11px)', color: 'var(--text-muted)' },
    warn: {
        padding: '6px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-amber-bg)',
        border: '1px solid var(--badge-amber-border)',
        color: 'var(--badge-amber-text)',
        fontSize: 'var(--text-sm)',
    },
    empty: {
        padding: 'var(--space-4)',
        borderRadius: 'var(--radius-lg)',
        textAlign: 'center',
        fontSize: 'var(--text-sm)',
        color: 'var(--text-muted)',
        border: '1px dashed var(--border-default)',
    },
    input: { border: 'none', background: 'transparent', color: 'var(--text-primary)', fontSize: 'var(--text-sm)', outline: 'none', width: '100%' },
    follow: { display: 'inline-flex', gap: 5, alignItems: 'center', fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', cursor: 'pointer' },
    list: {
        maxHeight: 340,
        overflowY: 'auto',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-md)',
        position: 'relative',
    },
    segHead: {
        position: 'sticky',
        top: 0,
        padding: '4px 10px',
        fontSize: 'var(--text-xs, 11px)',
        fontWeight: 600,
        color: 'var(--text-muted)',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
    },
    cue: {
        display: 'flex',
        gap: 10,
        width: '100%',
        textAlign: 'left',
        padding: '5px 10px',
        border: 'none',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 'var(--text-sm)',
        lineHeight: 1.45,
        cursor: 'pointer',
    },
    cueActive: { backgroundColor: 'var(--badge-sky-bg)', boxShadow: 'inset 3px 0 0 var(--text-accent)' },
    time: { fontVariantNumeric: 'tabular-nums', color: 'var(--text-accent)', flexShrink: 0, fontSize: 'var(--text-xs, 11px)', paddingTop: 2 },
    speaker: { fontWeight: 600, color: 'var(--text-accent)' },
    summary: {
        fontSize: 'var(--text-sm)',
        lineHeight: 1.55,
        color: 'var(--text-primary)',
        maxHeight: 420,
        overflowY: 'auto',
        padding: '4px 4px 4px 2px',
    },
    h2: { fontWeight: 700, fontSize: 13, margin: '10px 0 4px', color: 'var(--text-primary)' },
    h3: { fontWeight: 600, margin: '8px 0 3px', color: 'var(--text-secondary)' },
    p: { margin: '3px 0' },
    ul: { margin: '2px 0 4px', paddingLeft: 20 },
    task: { listStyle: 'none', marginLeft: -16, display: 'flex', gap: 6 },
    box: { color: 'var(--text-accent)' },
    timeLink: {
        border: 'none',
        background: 'var(--badge-sky-bg)',
        color: 'var(--text-accent)',
        borderRadius: 4,
        padding: '0 4px',
        cursor: 'pointer',
        fontSize: 'inherit',
        fontVariantNumeric: 'tabular-nums',
    },
};
