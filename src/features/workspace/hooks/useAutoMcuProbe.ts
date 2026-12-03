import { useEffect, useRef, useState } from 'react';
import type { LiveMonitorStatus, SyncMcuLayoutResult } from '@/hooks/usePexipLiveMonitor';
import type { ConnectTimingMetrics, StageNotice } from '@/types/pexip';

interface UseAutoMcuProbeParams {
    isActive: boolean;
    isConnected: boolean;
    selfUuid: string;
    sseConnected: boolean;
    sseSynced: boolean;
    hasRestoredOrder?: boolean;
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
    hasRestoredOrder = false,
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
        if (!sseConnected || !sseSynced) return;
        if (autoSyncedSessionRef.current === selfUuid) return;
        if (liveMonitorStatus !== 'idle') return;
        // Nếu lúc mới vào phòng chỉ có 0–1 điểm cầu, hoặc đã có sẵn thứ tự vị trí lưu từ trước (F5 reload),
        // đánh dấu đồng bộ xong ngay để không bật màn hình chờ đồng bộ MCU.
        if (participantsCount <= 1 || hasRestoredOrder) {
            autoSyncedSessionRef.current = selfUuid;
            const doneId = selfUuid;
            queueMicrotask(() => setSyncedSessionUuid(doneId));
            return;
        }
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
        hasRestoredOrder,
        isActive,
        isConnected,
        liveMonitorStatus,
        markMcuSyncFinished,
        participantsCount,
        pinnedSlotCount,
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
        }, 6000);
        return () => window.clearTimeout(timer);
    }, [isConnected, selfUuid, sseConnected, sseSynced, syncedSessionUuid]);

    return syncedSessionUuid;
}
