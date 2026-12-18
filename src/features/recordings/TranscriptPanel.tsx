// Khung "Tóm tắt" + "Transcript" bên dưới trình phát: danh sách câu nói có mốc giờ (bấm để tua),
// tô sáng câu đang phát, lọc trong transcript, tải SRT / TXT / MD và yêu cầu tạo lại.

import { Fragment, useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react';
import { Download, FileText, ListChecks, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type { RecordingInfo, RecordingTranscript, TranscriptCue } from '@contracts/recording';
import { foldText, queryTerms } from '@contracts/textSearch';
import { opsApi } from '@/services';
import { safeTrim } from '@/utils/formatters';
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
        <div className="flex gap-1.5 items-center flex-wrap">
            <span className={`ops-badge ${badge(t?.state)}`} title={t?.error}>
                <FileText size={11} /> Transcript:{' '}
                {t?.state === 'running' ? formatRunningText(t) : t ? STATE_TEXT[t.state] : 'Chưa có'}
                {t?.state === 'done' && typeof t.cues === 'number' ? ` · ${t.cues} câu` : ''}
            </span>
            <span className={`ops-badge ${badge(s?.state)}`} title={s?.error}>
                <Sparkles size={11} /> Tóm tắt: {s ? STATE_TEXT[s.state] : 'Chưa có'}
            </span>
            {t?.engine && (
                <span className="text-[length:var(--text-xs,11px)] text-[var(--text-muted)]">
                    {t.engine}{s?.engine ? ` · ${s.engine}` : ''} · xử lý trên máy recorder
                </span>
            )}
        </div>
    );

    const errors = [t?.state === 'error' && t.error, s?.state === 'error' && s.error, s?.state === 'disabled' && s.error]
        .filter(Boolean) as string[];

    return (
        <div className="ops-subpanel p-3 flex flex-col gap-2.5">
            <div className="flex justify-between items-center gap-2 flex-wrap">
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
                <div className="flex gap-[5px] flex-wrap">
                    {transcript && (
                        <a className="ops-btn ops-btn--xs no-underline" href={opsApi.recordingFileUrl(rec.id, 'transcript.txt', true)}>
                            <Download size={11} /> TXT
                        </a>
                    )}
                    {transcript?.segments.filter((x) => x.srt).map((x) => (
                        <a
                            key={x.index}
                            className="ops-btn ops-btn--xs no-underline"
                            href={opsApi.recordingFileUrl(rec.id, x.srt!, true)}
                            title={x.srt!}
                        >
                            <Download size={11} /> SRT{multi ? ` đoạn ${x.index}` : ''}
                        </a>
                    ))}
                    {transcript?.summary && (
                        <a className="ops-btn ops-btn--xs no-underline" href={opsApi.recordingFileUrl(rec.id, 'summary.md', true)}>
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
                <div
                    key={e}
                    className="px-2.5 py-1.5 bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] text-[length:var(--text-sm)]"
                >
                    {e}
                </div>
            ))}

            {tab === 'summary' ? (
                transcript?.summary ? (
                    <div className="text-[length:var(--text-sm)] leading-[1.55] text-[var(--text-primary)] max-h-[420px] overflow-y-auto py-1 pr-1 pl-0.5">
                        <Markdown text={transcript.summary} onTime={(sec) => onSeek(currentSegment(transcript, segmentIndex), sec)} />
                    </div>
                ) : (
                    <div className="p-4 text-center text-[length:var(--text-sm)] text-[var(--text-muted)] border border-dashed border-[var(--border-default)]">
                        {s?.state === 'running' || s?.state === 'pending'
                            ? 'Đang tóm tắt nội dung cuộc họp…'
                            : t?.state === 'running' || t?.state === 'pending'
                                ? 'Bản tóm tắt sẽ có sau khi tạo xong transcript.'
                                : 'Chưa có bản tóm tắt.'}
                    </div>
                )
            ) : (
                <>
                    <div className="flex gap-2 items-center flex-wrap">
                        <div className="ops-search-box flex-[1_1_220px] max-w-[360px] h-[var(--ctrl-sm,28px)]">
                            <Search size={12} className="text-[var(--text-dim)] shrink-0" />
                            <input
                                className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] outline-none w-full"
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
                        {terms.length > 0 && (
                            <span className="text-[length:var(--text-xs,11px)] text-[var(--text-muted)]">
                                {rows.length} câu khớp
                            </span>
                        )}
                        <label className="inline-flex gap-[5px] items-center text-[length:var(--text-sm)] text-[var(--text-secondary)] cursor-pointer">
                            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Tự cuộn theo câu đang phát
                        </label>
                    </div>
                    {!transcript ? (
                        <div className="p-4 text-center text-[length:var(--text-sm)] text-[var(--text-muted)] border border-dashed border-[var(--border-default)]">
                            {t?.state === 'running'
                                ? formatRunningText(t)
                                : t?.state === 'pending'
                                    ? 'Đang chờ đến lượt nhận dạng.'
                                    : 'Bản ghi này chưa có transcript.'}
                        </div>
                    ) : rows.length === 0 ? (
                        <div className="p-4 text-center text-[length:var(--text-sm)] text-[var(--text-muted)] border border-dashed border-[var(--border-default)]">
                            {terms.length ? 'Không có câu nào khớp.' : 'Không nhận dạng được lời nói nào.'}
                        </div>
                    ) : (
                        <div ref={listRef} className="max-h-[340px] overflow-y-auto border border-[var(--border-subtle)] relative">
                            {rows.map((r, n) => {
                                const k = `${r.seg}-${r.i}`;
                                const active = k === activeKey;
                                const newSeg = multi && (n === 0 || rows[n - 1].seg !== r.seg);
                                return (
                                    <Fragment key={k}>
                                        {newSeg && (
                                            <div className="sticky top-0 px-2.5 py-1 text-[length:var(--text-xs,11px)] font-semibold text-[var(--text-muted)] bg-[var(--surface-sub)] border-b border-[var(--border-subtle)]">
                                                Đoạn {r.seg}
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            data-k={k}
                                            onClick={() => onSeek(r.seg, r.c.start)}
                                            className={`flex gap-2.5 w-full text-left px-2.5 py-[5px] border-0 border-b border-[var(--border-subtle)] text-[var(--text-primary)] text-[length:var(--text-sm)] leading-[1.45] cursor-pointer ${
                                                active
                                                    ? 'bg-[var(--badge-sky-bg)] shadow-[inset_3px_0_0_var(--text-accent)]'
                                                    : 'bg-transparent'
                                            }`}
                                            title="Phát từ câu này"
                                        >
                                            <span className="tabular-nums text-[var(--text-accent)] shrink-0 text-[length:var(--text-xs,11px)] pt-0.5">
                                                {formatDuration(Math.floor(r.c.start))}
                                            </span>
                                            <span className="flex-1">
                                                {r.c.speaker && (
                                                    <span className="font-semibold text-[var(--text-accent)]">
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
                    <button
                        key={m.index}
                        type="button"
                        className="border-0 bg-[var(--badge-sky-bg)] text-[var(--text-accent)] px-1 cursor-pointer text-[length:inherit] tabular-nums"
                        onClick={() => onTime(sec)}
                        title="Phát từ mốc này"
                    >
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
        if (list.length) blocks.push(<ul key={`ul${blocks.length}`} className="mt-0.5 mb-1 pl-5">{list}</ul>);
        list = [];
    };
    text.split(/\r?\n/).forEach((raw, i) => {
        const line = raw.trimEnd();
        const h = line.match(/^(#{1,4})\s+(.*)$/);
        const task = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
        const li = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        if (h) {
            flush();
            blocks.push(
                <div
                    key={i}
                    className={
                        h[1].length <= 2
                            ? 'font-bold text-[13px] mt-2.5 mb-1 text-[var(--text-primary)]'
                            : 'font-semibold mt-2 mb-[3px] text-[var(--text-secondary)]'
                    }
                >
                    {inline(h[2])}
                </div>
            );
        } else if (task) {
            list.push(
                <li key={i} className="list-none -ml-4 flex gap-1.5">
                    <span className="text-[var(--text-accent)]">{safeTrim(task[1]) ? '☑' : '☐'}</span>
                    <span>{inline(task[2])}</span>
                </li>
            );
        } else if (li) {
            list.push(<li key={i}>{inline(li[1])}</li>);
        } else if (!safeTrim(line)) {
            flush();
        } else {
            flush();
            blocks.push(<p key={i} className="my-[3px]">{inline(line)}</p>);
        }
    });
    flush();
    return <>{blocks}</>;
};
