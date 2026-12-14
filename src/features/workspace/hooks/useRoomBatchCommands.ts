import {
    useCallback,
    useRef,
    useState,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { sendRawPexipRequest } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import type { BatchParticipantAction, BatchProgressState, StageNotice } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    BATCH_ACTION_LABELS,
    BATCH_CONCURRENCY,
    runWithConcurrency,
    type RoomCommandContext,
} from './roomCommandHelpers';

interface UseRoomBatchCommandsParams {
    mountedRef: MutableRefObject<boolean>;
    ctxRef: MutableRefObject<RoomCommandContext>;
    patchParticipantLocal: (uuid: string | string[] | '*', patch: Partial<PexipParticipant>) => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
    setLastResponse: Dispatch<SetStateAction<string>>;
    setDragNotice: Dispatch<SetStateAction<StageNotice | null>>;
}

export function useRoomBatchCommands({
    mountedRef,
    ctxRef,
    patchParticipantLocal,
    refreshParticipants,
    setLastResponse,
    setDragNotice,
}: UseRoomBatchCommandsParams) {
    const [batchProgress, setBatchProgress] = useState<BatchProgressState | null>(null);
    const batchRunIdRef = useRef(0);

    const handleBatchAction = useCallback(
        async (uuids: string[], action: BatchParticipantAction) => {
            const ctx = ctxRef.current;
            if (!ctx.token || uuids.length === 0) return;
            const runId = ++batchRunIdRef.current;
            const targetAliasScope = ctx.conferenceAlias;
            const isStale = () =>
                !mountedRef.current ||
                !ctxRef.current.token ||
                ctxRef.current.conferenceAlias !== targetAliasScope ||
                batchRunIdRef.current !== runId;

            const actionLabel = BATCH_ACTION_LABELS[action] ?? action;
            if (action === 'mute') patchParticipantLocal(uuids, { is_muted: 'YES' });
            else if (action === 'unmute') patchParticipantLocal(uuids, { is_muted: 'NO' });
            else if (action === 'video_muted') patchParticipantLocal(uuids, { is_video_muted: true });
            else if (action === 'video_unmuted') patchParticipantLocal(uuids, { is_video_muted: false });

            if (uuids.length > 1) {
                setBatchProgress({ label: actionLabel, completed: 0, total: uuids.length, failed: 0 });
            }
            let lastProgressTs = 0;
            const succeededUuids: string[] = [];
            let failedCount = 0;

            try {
                const results = await runWithConcurrency(
                    uuids,
                    BATCH_CONCURRENCY,
                    async (uuid) => {
                        const liveCtx = ctxRef.current;
                        if (!liveCtx.token) {
                            return { ok: false, result: { uuid, status: 0, data: 'Đã ngắt kết nối' } };
                        }
                        try {
                            const res = await sendRawPexipRequest({
                                nodeAddress: liveCtx.resolvedNode,
                                conferenceAlias: targetAliasScope,
                                token: liveCtx.token,
                                method: 'POST',
                                path: `participants/${encodeURIComponent(uuid)}/${action}`,
                                body: '{}',
                            });
                            const ok = isPexipApiSuccess(res);
                            if (ok) succeededUuids.push(uuid);
                            return { ok, result: { uuid, status: res.status, data: res.data } };
                        } catch (err: unknown) {
                            return {
                                ok: false,
                                result: { uuid, status: 0, data: getErrorMessage(err) },
                            };
                        }
                    },
                    {
                        shouldAbort: isStale,
                        onProgress: (completed, failed) => {
                            failedCount = failed;
                            if (isStale() || uuids.length <= 1) return;
                            const now = Date.now();
                            if (completed === uuids.length || now - lastProgressTs >= 80) {
                                lastProgressTs = now;
                                setBatchProgress({
                                    label: actionLabel,
                                    completed,
                                    total: uuids.length,
                                    failed,
                                });
                            }
                        },
                    }
                );

                if (isStale()) return;
                if (failedCount > 0) void refreshParticipants();

                const previewResults = results.length > 50 ? results.slice(0, 50) : results;
                const truncatedHint =
                    results.length > 50 ? `\n... (hiển thị 50/${results.length} bản ghi đầu tiên)` : '';
                setLastResponse(
                    `Batch POST /participants/{uuid}/${action} (${succeededUuids.length}/${uuids.length} thành công, ${failedCount} lỗi):\n${JSON.stringify(
                        previewResults,
                        null,
                        2
                    )}${truncatedHint}`
                );

                if (failedCount > 0) {
                    setDragNotice({
                        tone: 'error',
                        text: `${actionLabel}: ${succeededUuids.length}/${uuids.length} điểm cầu thành công (${failedCount} lỗi).`,
                    });
                } else if (uuids.length >= 10) {
                    setDragNotice({
                        tone: 'info',
                        text: `Đã ${actionLabel.toLowerCase()} ${succeededUuids.length}/${uuids.length} điểm cầu.`,
                    });
                }

                if (!ctx.sseConnected || action === 'disconnect' || action === 'unlock') {
                    void refreshParticipants();
                }
            } finally {
                if (mountedRef.current && batchRunIdRef.current === runId) {
                    setBatchProgress(null);
                }
            }
        },
        [ctxRef, mountedRef, patchParticipantLocal, refreshParticipants, setDragNotice, setLastResponse]
    );

    const handleBatchTransfer = useCallback(
        async (uuids: string[], targetAlias: string, targetRole: 'guest' | 'chair') => {
            const ctx = ctxRef.current;
            if (!ctx.token || uuids.length === 0 || !targetAlias) return;
            const runId = ++batchRunIdRef.current;
            const targetAliasScope = ctx.conferenceAlias;
            const isStale = () =>
                !mountedRef.current ||
                !ctxRef.current.token ||
                ctxRef.current.conferenceAlias !== targetAliasScope ||
                batchRunIdRef.current !== runId;

            const transferLabel = `Chuyển → ${targetAlias}`;
            if (uuids.length > 1) {
                setBatchProgress({ label: transferLabel, completed: 0, total: uuids.length, failed: 0 });
            }
            const body = JSON.stringify({ conference_alias: targetAlias, role: targetRole, pin: '' });
            let lastProgressTs = 0;
            let succeededCount = 0;
            let failedCount = 0;

            try {
                const results = await runWithConcurrency(
                    uuids,
                    BATCH_CONCURRENCY,
                    async (uuid) => {
                        const liveCtx = ctxRef.current;
                        if (!liveCtx.token) {
                            return {
                                ok: false,
                                result: { uuid, target: targetAlias, status: 0, data: 'Đã ngắt kết nối' },
                            };
                        }
                        try {
                            const res = await sendRawPexipRequest({
                                nodeAddress: liveCtx.resolvedNode,
                                conferenceAlias: targetAliasScope,
                                token: liveCtx.token,
                                method: 'POST',
                                path: `participants/${encodeURIComponent(uuid)}/transfer`,
                                body,
                            });
                            const ok = isPexipApiSuccess(res);
                            if (ok) succeededCount += 1;
                            return {
                                ok,
                                result: { uuid, target: targetAlias, status: res.status, data: res.data },
                            };
                        } catch (err: unknown) {
                            return {
                                ok: false,
                                result: { uuid, target: targetAlias, status: 0, data: getErrorMessage(err) },
                            };
                        }
                    },
                    {
                        shouldAbort: isStale,
                        onProgress: (completed, failed) => {
                            failedCount = failed;
                            if (isStale() || uuids.length <= 1) return;
                            const now = Date.now();
                            if (completed === uuids.length || now - lastProgressTs >= 80) {
                                lastProgressTs = now;
                                setBatchProgress({
                                    label: transferLabel,
                                    completed,
                                    total: uuids.length,
                                    failed,
                                });
                            }
                        },
                    }
                );

                if (isStale()) return;

                const previewResults = results.length > 50 ? results.slice(0, 50) : results;
                const truncatedHint =
                    results.length > 50 ? `\n... (hiển thị 50/${results.length} bản ghi đầu tiên)` : '';
                setLastResponse(
                    `Batch Transfer → ${targetAlias} (${succeededCount}/${uuids.length} thành công, ${failedCount} lỗi):\n${JSON.stringify(
                        previewResults,
                        null,
                        2
                    )}${truncatedHint}`
                );

                if (failedCount > 0) {
                    setDragNotice({
                        tone: 'error',
                        text: `Điều chuyển sang "${targetAlias}": ${succeededCount}/${uuids.length} thành công (${failedCount} lỗi).`,
                    });
                } else {
                    setDragNotice({
                        tone: 'info',
                        text: `Đã điều chuyển ${succeededCount} điểm cầu sang phòng "${targetAlias}".`,
                    });
                }
                void refreshParticipants();
            } finally {
                if (mountedRef.current && batchRunIdRef.current === runId) {
                    setBatchProgress(null);
                }
            }
        },
        [ctxRef, mountedRef, refreshParticipants, setDragNotice, setLastResponse]
    );

    return { batchProgress, handleBatchAction, handleBatchTransfer };
}
