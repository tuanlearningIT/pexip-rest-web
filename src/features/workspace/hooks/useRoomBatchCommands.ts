import {
    useCallback,
    useRef,
    useState,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { opsApi, sendRawPexipRequest } from '@/services';
import type { PexipParticipant } from '@/types/layout';
import type {
    BatchParticipantAction,
    BatchProgressState,
    StageNotice,
    TransferringState,
} from '@/types/pexip';
import { coerceAliasList, getErrorMessage, isPexipApiSuccess, safeTrim } from '@/utils/formatters';
import {
    BATCH_ACTION_LABELS,
    BATCH_CONCURRENCY,
    runWithConcurrency,
    type RoomCommandContext,
} from './roomCommandHelpers';

const TRANSFER_VISUAL_LEAD_MS = 220;

function extractPexipErrorText(data: unknown): string {
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
        const rec = data as { result?: unknown; message?: unknown };
        if (typeof rec.result === 'string' && safeTrim(rec.result)) return rec.result;
        if (rec.result === false) {
            return 'Pexip từ chối chuyển phòng (result: false) — kiểm tra PIN hoặc quyền Khách của phòng đích';
        }
        if (typeof rec.message === 'string' && safeTrim(rec.message)) return rec.message;
    }
    return '';
}

interface UseRoomBatchCommandsParams {
    mountedRef: MutableRefObject<boolean>;
    ctxRef: MutableRefObject<RoomCommandContext>;
    patchParticipantLocal: (uuid: string | string[] | '*', patch: Partial<PexipParticipant>) => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
    setLastResponse: Dispatch<SetStateAction<string>>;
    setDragNotice: Dispatch<SetStateAction<StageNotice | null>>;
    onOpenRoomByAlias?: (targetAlias: string) => void;
}

export function useRoomBatchCommands({
    mountedRef,
    ctxRef,
    patchParticipantLocal,
    refreshParticipants,
    setLastResponse,
    setDragNotice,
    onOpenRoomByAlias,
}: UseRoomBatchCommandsParams) {
    const [batchProgress, setBatchProgress] = useState<BatchProgressState | null>(null);
    const [transferringState, setTransferringState] = useState<TransferringState | null>(null);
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
            const cleanInput = safeTrim(targetAlias);
            if (!ctx.token || uuids.length === 0 || !cleanInput) return;

            const validUuids = uuids.filter((id) => Boolean(id) && id !== ctx.selfUuid);
            if (validUuids.length === 0) return;

            const inputNorm = cleanInput.toLowerCase();
            const currentNorm = safeTrim(ctx.conferenceAlias).toLowerCase();
            const matchedRoom = ctx.availableRooms?.find(
                (r) =>
                    safeTrim(r.primaryAlias).toLowerCase() === inputNorm ||
                    safeTrim(r.name).toLowerCase() === inputNorm ||
                    coerceAliasList(r.aliases).some((a) => a.toLowerCase() === inputNorm)
            );
            const resolvedTargetAlias = safeTrim(matchedRoom?.primaryAlias) || cleanInput;
            const targetDisplayLabel = matchedRoom?.name
                ? `${matchedRoom.name} (${resolvedTargetAlias})`
                : resolvedTargetAlias;

            const isSameRoom =
                resolvedTargetAlias.toLowerCase() === currentNorm ||
                Boolean(
                    matchedRoom &&
                        (safeTrim(matchedRoom.primaryAlias).toLowerCase() === currentNorm ||
                            coerceAliasList(matchedRoom.aliases).some((a) => a.toLowerCase() === currentNorm))
                );
            if (isSameRoom) {
                setDragNotice({
                    tone: 'error',
                    text: `Không thể chuyển điểm cầu sang chính phòng hiện tại ("${resolvedTargetAlias}").`,
                });
                return;
            }

            const runId = ++batchRunIdRef.current;
            const targetAliasScope = ctx.conferenceAlias;
            const isStale = () =>
                !mountedRef.current ||
                !ctxRef.current.token ||
                ctxRef.current.conferenceAlias !== targetAliasScope ||
                batchRunIdRef.current !== runId;

            const transferLabel = `Chuyển → ${resolvedTargetAlias}`;
            setTransferringState({
                uuids: new Set(validUuids),
                targetAlias: resolvedTargetAlias,
                targetName: matchedRoom?.name,
            });
            if (validUuids.length > 1) {
                setBatchProgress({
                    label: transferLabel,
                    completed: 0,
                    total: validUuids.length,
                    failed: 0,
                });
            }

            const effectiveRole: 'guest' | 'chair' =
                matchedRoom?.allowGuests === false && targetRole === 'guest' ? 'chair' : targetRole;
            const body = JSON.stringify({
                conference_alias: resolvedTargetAlias,
                role: effectiveRole,
                ...(effectiveRole === 'chair' && matchedRoom?.hostPin
                    ? { pin: matchedRoom.hostPin }
                    : {}),
            });
            let lastProgressTs = 0;
            let succeededCount = 0;
            const failedUuids: string[] = [];
            let firstErrorText = '';
            let results: Array<{
                uuid: string;
                target: string;
                status: number;
                data: unknown;
            }> = [];

            try {
                // Giữ nhịp chuyển tiếp ngắn để hiệu ứng trượt & trạng thái "Đang chuyển" luôn hiển thị mượt mà
                await new Promise<void>((resolve) => {
                    window.setTimeout(resolve, TRANSFER_VISUAL_LEAD_MS);
                });
                if (isStale()) return;

                let usedBackendAdminTransfer = false;
                if (ctxRef.current.backendOnline) {
                    try {
                        await opsApi.transferParticipants(validUuids, resolvedTargetAlias, effectiveRole);
                        usedBackendAdminTransfer = true;
                        succeededCount = validUuids.length;
                        results = validUuids.map((uuid) => ({
                            uuid,
                            target: resolvedTargetAlias,
                            status: 200,
                            data: { via: 'management_api', role: effectiveRole },
                        }));
                    } catch (mgmtErr: unknown) {
                        const mgmtMsg = getErrorMessage(mgmtErr);
                        // Chỉ lùi về Client API khi server/ chưa cấu hình PEXIP_HOST (proxy-only);
                        // vẫn thử Client API nếu cần nhưng giữ lại lý do lỗi gốc nếu cả hai đều thất bại.
                        firstErrorText = mgmtMsg;
                    }
                }

                if (!usedBackendAdminTransfer && !isStale()) {
                    results = await runWithConcurrency(
                        validUuids,
                        BATCH_CONCURRENCY,
                        async (uuid) => {
                            const liveCtx = ctxRef.current;
                            if (!liveCtx.token) {
                                failedUuids.push(uuid);
                                return {
                                    ok: false,
                                    result: { uuid, target: resolvedTargetAlias, status: 0, data: 'Đã ngắt kết nối' },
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
                                if (ok) {
                                    succeededCount += 1;
                                } else {
                                    failedUuids.push(uuid);
                                    const errText = extractPexipErrorText(res.data) || `HTTP ${res.status}`;
                                    if (!firstErrorText) firstErrorText = errText;
                                }
                                return {
                                    ok,
                                    result: { uuid, target: resolvedTargetAlias, status: res.status, data: res.data },
                                };
                            } catch (err: unknown) {
                                const msg = getErrorMessage(err);
                                failedUuids.push(uuid);
                                if (!firstErrorText) firstErrorText = msg;
                                return {
                                    ok: false,
                                    result: { uuid, target: resolvedTargetAlias, status: 0, data: msg },
                                };
                            }
                        },
                        {
                            shouldAbort: isStale,
                            onProgress: (completed, failed) => {
                                if (isStale() || validUuids.length <= 1) return;
                                const now = Date.now();
                                if (completed === validUuids.length || now - lastProgressTs >= 80) {
                                    lastProgressTs = now;
                                    setBatchProgress({
                                        label: transferLabel,
                                        completed,
                                        total: validUuids.length,
                                        failed,
                                    });
                                }
                            },
                        }
                    );
                }

                if (isStale()) return;

                const failedCount = failedUuids.length;
                const previewResults = results.length > 50 ? results.slice(0, 50) : results;
                const truncatedHint =
                    results.length > 50 ? `\n... (hiển thị 50/${results.length} bản ghi đầu tiên)` : '';
                setLastResponse(
                    `Batch Transfer → ${resolvedTargetAlias} (${succeededCount}/${validUuids.length} thành công, ${failedCount} lỗi):\n${JSON.stringify(
                        previewResults,
                        null,
                        2
                    )}${truncatedHint}`
                );

                const openTargetAction =
                    succeededCount > 0 && onOpenRoomByAlias
                        ? {
                              actionLabel: 'Mở phòng đích →',
                              onAction: () => onOpenRoomByAlias(resolvedTargetAlias),
                          }
                        : {};

                if (failedCount > 0) {
                    const reasonSuffix = firstErrorText ? ` (${firstErrorText})` : '';
                    setDragNotice({
                        tone: 'error',
                        text: `Điều chuyển sang "${targetDisplayLabel}": ${succeededCount}/${validUuids.length} thành công, ${failedCount} lỗi${reasonSuffix}.`,
                        ...openTargetAction,
                    });
                } else {
                    setDragNotice({
                        tone: 'info',
                        text: `Đã chuyển ${succeededCount} điểm cầu sang phòng "${targetDisplayLabel}".`,
                        ...openTargetAction,
                    });
                }
                void refreshParticipants();
                window.setTimeout(() => {
                    if (mountedRef.current) void refreshParticipants();
                }, 400);
            } finally {
                if (mountedRef.current && batchRunIdRef.current === runId) {
                    setTransferringState(null);
                    setBatchProgress(null);
                }
            }
        },
        [ctxRef, mountedRef, onOpenRoomByAlias, refreshParticipants, setDragNotice, setLastResponse]
    );

    return { batchProgress, transferringState, handleBatchAction, handleBatchTransfer };
}
