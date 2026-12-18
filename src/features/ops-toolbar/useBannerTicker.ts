import { useCallback, useEffect, useRef, useState } from 'react';
import { safeTrim } from '@/utils/formatters';

export type BannerDisplayMode = 'static' | 'paginate' | 'ticker';
export type BannerTickerSpeed = 'slow' | 'normal' | 'fast';

const TICKER_WINDOW_CHARS = 72;
const PAGINATE_LINE_MAX_CHARS = 88;

const TICKER_SPEED_CONFIG: Readonly<
    Record<BannerTickerSpeed, { intervalMs: number; stepChars: number; label: string }>
> = {
    slow: { intervalMs: 4000, stepChars: 10, label: 'Chậm (4s)' },
    normal: { intervalMs: 2800, stepChars: 12, label: 'Vừa (2.8s)' },
    fast: { intervalMs: 2000, stepChars: 14, label: 'Nhanh (2s)' },
};

export { TICKER_SPEED_CONFIG };

/**
 * Chia văn bản dài thành nhiều dòng theo ranh giới từ (<= maxChars mỗi dòng)
 * để Pexip MCU tự động lật từng dòng sau mỗi 5 giây mà không bị cắt '...'.
 */
export function wrapBannerLinesForPexip(raw: string, maxChars = PAGINATE_LINE_MAX_CHARS): string {
    const paragraphs = String(raw ?? '')
        .split(/\r?\n/)
        .map((line) => safeTrim(line))
        .filter(Boolean);
    const lines: string[] = [];
    for (const para of paragraphs) {
        if (para.length <= maxChars) {
            lines.push(para);
            continue;
        }
        const words = para.split(/\s+/);
        let current = '';
        for (const word of words) {
            const candidate = current ? `${current} ${word}` : word;
            if (candidate.length <= maxChars) {
                current = candidate;
            } else {
                if (current) lines.push(current);
                current = word.length <= maxChars ? word : word.slice(0, maxChars);
            }
        }
        if (current) lines.push(current);
    }
    return lines.join('\n');
}

function buildTickerWindow(loopTrack: string, offset: number, width = TICKER_WINDOW_CHARS): string {
    const len = loopTrack.length;
    if (len === 0) return '';
    const start = ((offset % len) + len) % len;
    const doubled = loopTrack + loopTrack;
    return safeTrim(doubled.slice(start, start + Math.min(width, len)));
}

export function useBannerTicker(onSetBanner: (text: string) => void) {
    const [mode, setMode] = useState<BannerDisplayMode>('static');
    const [speed, setSpeed] = useState<BannerTickerSpeed>('normal');
    const [tickerActive, setTickerActive] = useState(false);
    const [tickerPreview, setTickerPreview] = useState('');

    const onSetBannerRef = useRef(onSetBanner);
    useEffect(() => {
        onSetBannerRef.current = onSetBanner;
    }, [onSetBanner]);

    const tickerTrackRef = useRef('');
    const offsetRef = useRef(0);

    const stopTicker = useCallback(() => {
        setTickerActive(false);
        setTickerPreview('');
        tickerTrackRef.current = '';
        offsetRef.current = 0;
    }, []);

    useEffect(() => {
        if (!tickerActive) return;
        const cfg = TICKER_SPEED_CONFIG[speed];
        const timer = window.setInterval(() => {
            const track = tickerTrackRef.current;
            if (!track) return;
            offsetRef.current = (offsetRef.current + cfg.stepChars) % track.length;
            const frame = buildTickerWindow(track, offsetRef.current);
            setTickerPreview(frame);
            onSetBannerRef.current(frame);
        }, cfg.intervalMs);
        return () => window.clearInterval(timer);
    }, [speed, tickerActive]);

    const publishBanner = useCallback(
        (rawText: string) => {
            const trimmed = safeTrim(rawText);
            if (!trimmed) {
                stopTicker();
                onSetBannerRef.current('');
                return;
            }

            if (mode === 'ticker') {
                const singleLine = trimmed.replace(/\s+/g, ' ');
                const loopTrack = `${singleLine}   •   `;
                tickerTrackRef.current = loopTrack;
                offsetRef.current = 0;
                const firstFrame = buildTickerWindow(loopTrack, 0);
                setTickerPreview(firstFrame);
                setTickerActive(true);
                onSetBannerRef.current(firstFrame);
                return;
            }

            stopTicker();
            if (mode === 'paginate') {
                onSetBannerRef.current(wrapBannerLinesForPexip(trimmed));
                return;
            }
            onSetBannerRef.current(trimmed);
        },
        [mode, stopTicker]
    );

    const clearBanner = useCallback(() => {
        stopTicker();
        onSetBannerRef.current('');
    }, [stopTicker]);

    return {
        mode,
        setMode,
        speed,
        setSpeed,
        tickerActive,
        tickerPreview,
        publishBanner,
        stopTicker,
        clearBanner,
    };
}
