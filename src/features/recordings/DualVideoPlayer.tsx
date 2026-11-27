import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { Columns2, Download, Monitor, Video } from 'lucide-react';
import type { RecordingSegment } from '@contracts/recording';
import { opsApi } from '@/services';
import { formatBytes } from './recordingFormatters';

type PlayerLayoutMode = 'side-by-side' | 'slides-focus' | 'main-only';

interface DualVideoPlayerProps {
    recId: string;
    segment: RecordingSegment;
}

const DualVideoPlayerComponent: FC<DualVideoPlayerProps> = ({ recId, segment }) => {
    const mainRef = useRef<HTMLVideoElement | null>(null);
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
                            <a
                                href={opsApi.recordingFileUrl(recId, segment.main.name, true)}
                                className="ops-btn ops-btn--xs"
                                style={{ textDecoration: 'none' }}
                            >
                                <Download size={11} /> Tải MP4
                            </a>
                        </div>
                        <video
                            ref={mainRef}
                            src={opsApi.recordingFileUrl(recId, segment.main.name)}
                            controls
                            preload="metadata"
                            style={styles.videoEl}
                        />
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
