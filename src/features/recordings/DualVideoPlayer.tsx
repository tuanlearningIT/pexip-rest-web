import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { Captions, Columns2, Download, Monitor, Video } from 'lucide-react';
import type { RecordingSegment, TranscriptCue } from '@contracts/recording';
import { opsApi } from '@/services';
import { formatBytes } from './recordingFormatters';

type PlayerLayoutMode = 'side-by-side' | 'slides-focus' | 'main-only';

interface DualVideoPlayerProps {
    recId: string;
    segment: RecordingSegment;
    /** Câu phụ đề của đoạn (hiển thị trên hình chính). */
    cues?: TranscriptCue[];
    /** Yêu cầu tua tới giây thứ `time` (đổi `nonce` để tua lại cùng vị trí). */
    seek?: { time: number; nonce: number } | null;
    /** Báo vị trí phát hiện tại (để tô sáng câu đang nói). */
    onTime?: (sec: number) => void;
}

const vttTime = (sec: number) => {
    const ms = Math.max(0, Math.round(sec * 1000));
    const p = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor((ms % 3_600_000) / 60_000))}:${p(Math.floor((ms % 60_000) / 1000))}.${p(ms % 1000, 3)}`;
};

const DualVideoPlayerComponent: FC<DualVideoPlayerProps> = ({ recId, segment, cues, seek, onTime }) => {
    const mainRef = useRef<HTMLVideoElement | null>(null);
    const [showSubs, setShowSubs] = useState(true);

    // Phụ đề WebVTT dựng từ transcript (trình duyệt không đọc SRT trực tiếp).
    const vttUrl = useMemo(() => {
        if (!cues?.length) return null;
        const body = cues.map((c) => `${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.text}`).join('\n\n');
        return URL.createObjectURL(new Blob([`WEBVTT\n\n${body}\n`], { type: 'text/vtt' }));
    }, [cues]);
    useEffect(() => () => { if (vttUrl) URL.revokeObjectURL(vttUrl); }, [vttUrl]);

    useEffect(() => {
        const main = mainRef.current;
        if (!main) return;
        for (const t of Array.from(main.textTracks)) t.mode = showSubs ? 'showing' : 'hidden';
    }, [showSubs, vttUrl]);

    useEffect(() => {
        const main = mainRef.current;
        if (!main || !seek) return;
        const go = () => {
            main.currentTime = Math.max(0, seek.time - 0.3);
            void main.play().catch(() => undefined);
        };
        if (main.readyState >= 1) go();
        else {
            main.addEventListener('loadedmetadata', go, { once: true });
            return () => main.removeEventListener('loadedmetadata', go);
        }
    }, [seek]);

    useEffect(() => {
        const main = mainRef.current;
        if (!main || !onTime) return;
        const f = () => onTime(main.currentTime);
        main.addEventListener('timeupdate', f);
        main.addEventListener('seeked', f);
        return () => {
            main.removeEventListener('timeupdate', f);
            main.removeEventListener('seeked', f);
        };
    }, [onTime]);
    const slidesRef = useRef<HTMLVideoElement | null>(null);
    const [syncEnabled, setSyncEnabled] = useState(true);
    const [layoutMode, setLayoutMode] = useState<PlayerLayoutMode>('side-by-side');

    const offsetSec = useMemo(() => {
        if (segment.mainStartedAt && segment.slidesStartedAt) {
            return (segment.slidesStartedAt - segment.mainStartedAt) / 1000;
        }
        return 0;
    }, [segment.mainStartedAt, segment.slidesStartedAt]);

    useEffect(() => {
        const main = mainRef.current;
        const slides = slidesRef.current;
        if (!main || !slides || !segment.slides || !syncEnabled) return;

        const align = (forceSeek = false) => {
            const target = main.currentTime - offsetSec;
            const dur = Number.isFinite(slides.duration) ? slides.duration : Infinity;
            if (target < 0 || target > dur) {
                if (!slides.paused) slides.pause();
                return;
            }
            if (forceSeek || Math.abs(slides.currentTime - target) > 0.4) {
                slides.currentTime = Math.max(0, target);
            }
            slides.playbackRate = main.playbackRate;
            if (!main.paused && slides.paused) {
                void slides.play().catch(() => undefined);
            } else if (main.paused && !slides.paused) {
                slides.pause();
            }
        };

        const onPlay = () => align(true);
        const onPause = () => {
            slides.pause();
        };
        const onSeeked = () => align(true);
        const onTimeUpdate = () => align(false);
        const onRateChange = () => {
            slides.playbackRate = main.playbackRate;
        };

        main.addEventListener('play', onPlay);
        main.addEventListener('pause', onPause);
        main.addEventListener('seeked', onSeeked);
        main.addEventListener('timeupdate', onTimeUpdate);
        main.addEventListener('ratechange', onRateChange);

        return () => {
            main.removeEventListener('play', onPlay);
            main.removeEventListener('pause', onPause);
            main.removeEventListener('seeked', onSeeked);
            main.removeEventListener('timeupdate', onTimeUpdate);
            main.removeEventListener('ratechange', onRateChange);
        };
    }, [layoutMode, offsetSec, recId, segment.main, segment.slides, syncEnabled]);

    const gridCols =
        !segment.slides || layoutMode === 'main-only'
            ? '1fr'
            : layoutMode === 'slides-focus'
                ? 'minmax(0, 0.75fr) minmax(0, 1.45fr)'
                : 'minmax(0, 1fr) minmax(0, 1fr)';

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {segment.slides && (
                <div style={styles.playerControls}>
                    <div className="ops-segmented">
                        <button
                            type="button"
                            onClick={() => setLayoutMode('side-by-side')}
                            className={`ops-segmented__btn${layoutMode === 'side-by-side' ? ' ops-segmented__btn--active' : ''}`}
                        >
                            <Columns2 size={12} /> Song song (50/50)
                        </button>
                        <button
                            type="button"
                            onClick={() => setLayoutMode('slides-focus')}
                            className={`ops-segmented__btn${layoutMode === 'slides-focus' ? ' ops-segmented__btn--active' : ''}`}
                        >
                            <Monitor size={12} /> Ưu tiên Slide (30/70)
                        </button>
                        <button
                            type="button"
                            onClick={() => setLayoutMode('main-only')}
                            className={`ops-segmented__btn${layoutMode === 'main-only' ? ' ops-segmented__btn--active' : ''}`}
                        >
                            <Video size={12} /> Chỉ hình chính
                        </button>
                    </div>
                    <label style={styles.syncLabel}>
                        <input
                            type="checkbox"
                            checked={syncEnabled}
                            onChange={(e) => setSyncEnabled(e.target.checked)}
                        />
                        Chạy đồng bộ Slide với hình chính (offset{' '}
                        {offsetSec >= 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`})
                    </label>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: gridCols, gap: 12 }}>
                {segment.main ? (
                    <div style={styles.videoCard}>
                        <div style={styles.videoCardHead}>
                            <span>
                                <Video size={12} color="var(--text-accent)" /> Hình chính + Tiếng (
                                {formatBytes(segment.main.size)})
                            </span>
                            <span style={{ display: 'inline-flex', gap: 5 }}>
                                {vttUrl && (
                                    <button
                                        type="button"
                                        className={`ops-btn ops-btn--xs${showSubs ? ' ops-btn--primary' : ''}`}
                                        onClick={() => setShowSubs((v) => !v)}
                                        title="Bật / tắt phụ đề lời nói"
                                    >
                                        <Captions size={11} /> Phụ đề
                                    </button>
                                )}
                                {segment.transcript && (
                                    <a
                                        href={opsApi.recordingFileUrl(recId, segment.transcript.name, true)}
                                        className="ops-btn ops-btn--xs"
                                        style={{ textDecoration: 'none' }}
                                        title={segment.transcript.name}
                                    >
                                        <Download size={11} /> Tải SRT
                                    </a>
                                )}
                                <a
                                    href={opsApi.recordingFileUrl(recId, segment.main.name, true)}
                                    className="ops-btn ops-btn--xs"
                                    style={{ textDecoration: 'none' }}
                                >
                                    <Download size={11} /> Tải MP4
                                </a>
                            </span>
                        </div>
                        <video
                            ref={mainRef}
                            src={opsApi.recordingFileUrl(recId, segment.main.name)}
                            controls
                            preload="metadata"
                            style={styles.videoEl}
                        >
                            {vttUrl && <track kind="subtitles" srcLang="vi" label="Tiếng Việt" src={vttUrl} default />}
                        </video>
                    </div>
                ) : (
                    <div style={styles.emptyBox}>Đoạn này không có file hình chính.</div>
                )}

                {segment.slides && layoutMode !== 'main-only' && (
                    <div style={styles.videoCard}>
                        <div style={styles.videoCardHead}>
                            <span>
                                <Monitor size={12} color="var(--text-success)" /> Trình chiếu riêng (
                                {formatBytes(segment.slides.size)})
                            </span>
                            <a
                                href={opsApi.recordingFileUrl(recId, segment.slides.name, true)}
                                className="ops-btn ops-btn--xs"
                                style={{ textDecoration: 'none' }}
                            >
                                <Download size={11} /> Tải Slide MP4
                            </a>
                        </div>
                        <video
                            ref={slidesRef}
                            src={opsApi.recordingFileUrl(recId, segment.slides.name)}
                            controls={!syncEnabled}
                            muted
                            preload="metadata"
                            style={styles.videoEl}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

export const DualVideoPlayer = memo(DualVideoPlayerComponent);

const styles: Record<string, CSSProperties> = {
    playerControls: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 'var(--space-2)',
        flexWrap: 'wrap',
    },
    syncLabel: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 'var(--text-sm)',
        color: 'var(--text-secondary)',
        cursor: 'pointer',
    },
    videoCard: {
        borderRadius: 'var(--radius-lg)',
        overflow: 'hidden',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-media)',
    },
    videoCardHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '6px 10px',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
        fontSize: 'var(--text-sm)',
        color: 'var(--text-secondary)',
    },
    videoEl: {
        width: '100%',
        maxHeight: 380,
        display: 'block',
        backgroundColor: 'var(--surface-video)',
    },
    emptyBox: {
        padding: 'var(--space-4)',
        borderRadius: 'var(--radius-lg)',
        textAlign: 'center',
        fontSize: 'var(--text-sm)',
        color: 'var(--text-muted)',
        border: '1px dashed var(--border-default)',
    },
};
