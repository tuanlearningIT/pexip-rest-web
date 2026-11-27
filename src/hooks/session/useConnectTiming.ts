import { useCallback, useRef, useState, type RefObject } from 'react';
import type { ConnectTimingMetrics } from '@/types/pexip';
import { formatTimeVi } from '@/utils/formatters';

export function useConnectTiming(activeAliasRef: RefObject<string>) {
    const [connectTiming, setConnectTiming] = useState<ConnectTimingMetrics | null>(null);
    const connectStartPerfRef = useRef<number | null>(null);
    const connectTimingRef = useRef<ConnectTimingMetrics | null>(null);

    const startTiming = useCallback((): number => {
        const t0 = performance.now();
        connectStartPerfRef.current = t0;
        const initMetrics: ConnectTimingMetrics = {
            startedAt: formatTimeVi(),
            tokenMs: null,
            initialDataMs: null,
            sseOpenMs: null,
            firstLayoutMs: null,
            mcuLayoutMs: null,
            lastLayoutMs: null,
            syncDoneMs: null,
        };
        connectTimingRef.current = initMetrics;
        setConnectTiming(initMetrics);
        return t0;
    }, []);

    const recordTokenMs = useCallback((t0: number) => {
        const elapsed = Math.round(performance.now() - t0);
        setConnectTiming((prev) => {
            if (!prev) return prev;
            const next: ConnectTimingMetrics = { ...prev, tokenMs: elapsed };
            connectTimingRef.current = next;
            return next;
        });
    }, []);

    const recordInitialDataMs = useCallback((t0: number) => {
        const elapsed = Math.round(performance.now() - t0);
        setConnectTiming((prev) => {
            if (!prev) return prev;
            const next: ConnectTimingMetrics = { ...prev, initialDataMs: elapsed };
            connectTimingRef.current = next;
            return next;
        });
    }, []);

    const recordSseOpenMs = useCallback(() => {
        if (connectStartPerfRef.current === null) return;
        const elapsedMs = Math.round(performance.now() - connectStartPerfRef.current);
        setConnectTiming((prev) => {
            if (!prev || prev.sseOpenMs !== null) return prev;
            const next: ConnectTimingMetrics = { ...prev, sseOpenMs: elapsedMs };
            connectTimingRef.current = next;
            return next;
        });
    }, []);

    const recordLayoutEventTiming = useCallback((hasParticipants: boolean) => {
        if (connectStartPerfRef.current === null) return;
        const elapsedMs = Math.round(performance.now() - connectStartPerfRef.current);
        setConnectTiming((prev) => {
            if (!prev) return prev;
            const next: ConnectTimingMetrics = {
                ...prev,
                firstLayoutMs: prev.firstLayoutMs ?? elapsedMs,
                mcuLayoutMs: hasParticipants ? elapsedMs : prev.mcuLayoutMs,
                lastLayoutMs: elapsedMs,
            };
            connectTimingRef.current = next;
            return next;
        });
    }, []);

    const markMcuSyncFinished = useCallback((): ConnectTimingMetrics | null => {
        if (connectStartPerfRef.current === null) return connectTimingRef.current;
        const elapsedMs = Math.round(performance.now() - connectStartPerfRef.current);
        const current = connectTimingRef.current;
        if (!current) return null;

        const next: ConnectTimingMetrics = { ...current, syncDoneMs: elapsedMs };
        connectTimingRef.current = next;
        setConnectTiming(next);

        // Chốt mốc đo sau 400ms (đủ bắt gói SSE `layout` cuối ngay sau `disconnect`)
        // để các lần đổi layout về sau trong cuộc họp không làm tăng số đo kết nối ban đầu.
        const capturedStart = connectStartPerfRef.current;
        window.setTimeout(() => {
            if (connectStartPerfRef.current === capturedStart) {
                connectStartPerfRef.current = null;
            }
        }, 400);

        console.info(
            `[Pexip Timing] ${activeAliasRef.current} | request_token → layout MCU: ${
                next.mcuLayoutMs ?? next.lastLayoutMs ?? elapsedMs
            }ms | xong disconnect: ${elapsedMs}ms (token: ${next.tokenMs ?? '—'}ms, init: ${
                next.initialDataMs ?? '—'
            }ms, SSE: ${next.sseOpenMs ?? '—'}ms, layout đầu: ${next.firstLayoutMs ?? '—'}ms)`
        );
        return next;
    }, [activeAliasRef]);

    const resetTiming = useCallback(() => {
        connectStartPerfRef.current = null;
        connectTimingRef.current = null;
        setConnectTiming(null);
    }, []);

    return {
        connectTiming,
        startTiming,
        recordTokenMs,
        recordInitialDataMs,
        recordSseOpenMs,
        recordLayoutEventTiming,
        markMcuSyncFinished,
        resetTiming,
    };
}
