import { useEffect, useRef, useState } from 'react';
import type { LiveMonitorStatus, SyncMcuLayoutResult } from '@/hooks/usePexipLiveMonitor';
import type { ConnectTimingMetrics, StageNotice } from '@/types/pexip';

interface UseAutoMcuProbeParams {
    isActive: boolean;
    isConnected: boolean;
    selfUuid: string;
    sseConnected: boolean;
    sseSynced: boolean;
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
    isActive,
    isConnected,
    selfUuid,
    sseConnected,
    sseSynced,
    pinnedSlotCount,
    liveMonitorStatus,
    syncLayoutOnce,
    markMcuSyncFinished,
    setDragNotice,
}: UseAutoMcuProbeParams): string {
    const [syncedSessionUuid, setSyncedSessionUuid] = useState('');
    const autoSyncedSessionRef = useRef('');
    const autoNoticeTimerRef = useRef<number | null>(null);
    const mountedRef = useRef(true);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (autoNoticeTimerRef.current) {
                window.clearTimeout(autoNoticeTimerRef.current);
                autoNoticeTimerRef.current = null;
            }
        };
    }, []);

    const hasPinnedSlots = pinnedSlotCount > 0;

    useEffect(() => {
        if (!isConnected || !selfUuid) {
            autoSyncedSessionRef.current = '';
            queueMicrotask(() => setSyncedSessionUuid(''));
            return;
        }
        if (liveMonitorStatus === 'live' || hasPinnedSlots) {
            autoSyncedSessionRef.current = selfUuid;
            const doneId = selfUuid;
            queueMicrotask(() => setSyncedSessionUuid(doneId));
            return;
        }
        if (!sseConnected || !sseSynced) return;
        if (autoSyncedSessionRef.current === selfUuid) return;
        if (liveMonitorStatus !== 'idle') return;
        if (!isActive) return;

        autoSyncedSessionRef.current = selfUuid;
        const currentSessionUuid = selfUuid;

        void syncLayoutOnce()
            .then((result) => {
                if (!mountedRef.current || autoSyncedSessionRef.current !== currentSessionUuid) {
                    return;
                }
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
                        if (mountedRef.current) setDragNotice(null);
                    }, 4200);
                }
            })
            .finally(() => {
                if (mountedRef.current && autoSyncedSessionRef.current === currentSessionUuid) {
                    setSyncedSessionUuid(currentSessionUuid);
                }
            });
    }, [
        hasPinnedSlots,
        isActive,
        isConnected,
        liveMonitorStatus,
        markMcuSyncFinished,
        selfUuid,
        setDragNotice,
        sseConnected,
        sseSynced,
        syncLayoutOnce,
    ]);

    useEffect(() => {
        if (!isConnected || !selfUuid || syncedSessionUuid === selfUuid || (sseConnected && sseSynced)) return;
        const currentSessionUuid = selfUuid;
        const timer = window.setTimeout(() => {
            setSyncedSessionUuid(currentSessionUuid);
        }, 3500);
        return () => window.clearTimeout(timer);
    }, [isConnected, selfUuid, sseConnected, sseSynced, syncedSessionUuid]);

    return syncedSessionUuid;
}
