import { useEffect, useRef, useState } from 'react';
import type { LiveMonitorStatus, SyncMcuLayoutResult } from '@/hooks/usePexipLiveMonitor';
import type { ConnectTimingMetrics, StageNotice } from '@/types/pexip';

interface UseAutoMcuProbeParams {
    isConnected: boolean;
    selfUuid: string;
    sseConnected: boolean;
    participantsCount: number;
    pinnedSlotCount: number;
    liveMonitorStatus: LiveMonitorStatus;
    syncLayoutOnce: () => Promise<SyncMcuLayoutResult>;
    markMcuSyncFinished: () => ConnectTimingMetrics | null;
    setDragNotice: (notice: StageNotice | null) => void;
}

/**
 * Tự động chạy 1-shot WebRTC probe ngay sau khi SSE mở để lấy đúng thứ tự slot từ MCU
 * (và mở cổng Loading Gate sau tối đa 6 giây nếu SSE chưa mở).
 */
export function useAutoMcuProbe({
    isConnected,
    selfUuid,
    sseConnected,
    participantsCount,
    pinnedSlotCount,
    liveMonitorStatus,
    syncLayoutOnce,
    markMcuSyncFinished,
    setDragNotice,
}: UseAutoMcuProbeParams): string {
    const [syncedSessionUuid, setSyncedSessionUuid] = useState('');
    const autoSyncedSessionRef = useRef('');
    const autoNoticeTimerRef = useRef<number | null>(null);

    useEffect(() => {
        if (!isConnected || !selfUuid) {
            autoSyncedSessionRef.current = '';
            queueMicrotask(() => setSyncedSessionUuid(''));
            return;
        }
        if (liveMonitorStatus === 'live' || pinnedSlotCount > 0) {
            autoSyncedSessionRef.current = selfUuid;
            const doneId = selfUuid;
            queueMicrotask(() => setSyncedSessionUuid(doneId));
            return;
        }
        if (!sseConnected) return;
        if (autoSyncedSessionRef.current === selfUuid) return;
        if (liveMonitorStatus !== 'idle') return;
        if (participantsCount === 0) return;

        autoSyncedSessionRef.current = selfUuid;
        const currentSessionUuid = selfUuid;
        let cancelled = false;

        void syncLayoutOnce()
            .then((result) => {
                if (cancelled) return;
                const timing = markMcuSyncFinished();
                if (result.ok && result.count > 0) {
                    const totalMs = timing?.mcuLayoutMs ?? timing?.lastLayoutMs ?? timing?.syncDoneMs;
                    setDragNotice({
                        tone: 'info',
                        text: `Đã đồng bộ vị trí ${result.count} điểm cầu từ MCU${
                            totalMs !== null && totalMs !== undefined
                                ? ` (${(totalMs / 1000).toFixed(2)}s)`
                                : ''
                        }.`,
                    });
                    if (autoNoticeTimerRef.current) window.clearTimeout(autoNoticeTimerRef.current);
                    autoNoticeTimerRef.current = window.setTimeout(() => {
                        autoNoticeTimerRef.current = null;
                        setDragNotice(null);
                    }, 4200);
                }
            })
            .finally(() => {
                setSyncedSessionUuid(currentSessionUuid);
            });

        return () => {
            cancelled = true;
        };
    }, [
        isConnected,
        liveMonitorStatus,
        markMcuSyncFinished,
        participantsCount,
        pinnedSlotCount,
        selfUuid,
        setDragNotice,
        sseConnected,
        syncLayoutOnce,
    ]);

    useEffect(() => {
        if (!isConnected || !selfUuid || syncedSessionUuid === selfUuid || sseConnected) return;
        const currentSessionUuid = selfUuid;
        const timer = window.setTimeout(() => {
            setSyncedSessionUuid(currentSessionUuid);
        }, 6000);
        return () => window.clearTimeout(timer);
    }, [isConnected, selfUuid, sseConnected, syncedSessionUuid]);

    useEffect(
        () => () => {
            if (autoNoticeTimerRef.current) {
                window.clearTimeout(autoNoticeTimerRef.current);
                autoNoticeTimerRef.current = null;
            }
        },
        []
    );

    return syncedSessionUuid;
}
