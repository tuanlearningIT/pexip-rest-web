import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type Dispatch,
    type RefObject,
    type SetStateAction,
} from 'react';
import { PEXIP_V42_ENDPOINTS } from '@/constants/endpoints';
import { sendRawPexipRequest } from '@/services';
import type { PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    ApiEndpointDef,
    BatchParticipantAction,
    BatchProgressState,
    HttpMethod,
    MeetingPreset,
    StageNotice,
} from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    buildDynamicPinningPayload,
    getSpotlightTimestamp,
    isAdaptiveLayout,
} from '@/utils/layout';

const BATCH_CONCURRENCY = 10;

const BATCH_ACTION_LABELS: Readonly<Record<BatchParticipantAction, string>> = {
    mute: 'Tắt tiếng',
    unmute: 'Mở tiếng',
    video_muted: 'Tắt hình',
    video_unmuted: 'Mở hình',
    allowrxpresentation: 'Cho nhận chia sẻ',
    denyrxpresentation: 'Chặn nhận chia sẻ',
    disconnect: 'Ngắt kết nối',
    unlock: 'Duyệt vào phòng',
};

async function runWithConcurrency<T, R>(
    items: readonly T[],
    concurrency: number,
    worker: (item: T) => Promise<{ ok: boolean; result: R }>,
    options?: {
        onProgress?: (completed: number, failed: number) => void;
        shouldAbort?: () => boolean;
    }
): Promise<R[]> {
    const results = new Array<R>(items.length);
    let cursor = 0;
    let completed = 0;
    let failed = 0;
    const workerCount = Math.min(Math.max(1, concurrency), items.length);

    const runWorker = async () => {
        while (true) {
            if (options?.shouldAbort?.()) return;
            const idx = cursor++;
            if (idx >= items.length) return;
            const res = await worker(items[idx]);
            results[idx] = res.result;
            completed += 1;
            if (!res.ok) failed += 1;
            options?.onProgress?.(completed, failed);
        }
    };

    await Promise.all(Array.from({ length: workerCount }, runWorker));
    return results;
}

const COMPILED_ENDPOINT_MATCHERS = PEXIP_V42_ENDPOINTS.map((ep) => {
    const cleanEp = ep.path.trim().replace(/^\/+/, '');
    const epNoQuery = cleanEp.split('?')[0];
    const regexStr =
        '^' +
        epNoQuery
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
            .replace(/\\\{uuid\\\}/g, '[^/]+')
            .replace(/\\\{breakout_uuid\\\}/g, '[^/]+') +
        '$';
    return { ep, cleanEp, regex: new RegExp(regexStr) };
});

export function findMatchingEndpoint(method: HttpMethod, calledPath: string): ApiEndpointDef | undefined {
    const cleanCalled = calledPath.trim().replace(/^\/+/, '');
    const calledNoQuery = cleanCalled.split('?')[0];
    return COMPILED_ENDPOINT_MATCHERS.find(
        ({ ep, cleanEp, regex }) =>
            ep.method === method && (cleanEp === cleanCalled || regex.test(calledNoQuery))
    )?.ep;
}

interface UseRoomCommandsParams {
    token: string;
    sseConnected: boolean;
    conferenceAlias: string;
    resolvedNode: string;
    currentView: string;
    selectedUuid: string;
    breakoutUuid: string;
    mgmtNode: string;
    mgmtUser: string;
    mgmtPass: string;
    snapshotRef: RefObject<RoomSlotsSnapshot | null>;
    pinnedSlotMapRef: RefObject<Record<number, string>>;
    participantsRef: RefObject<PexipParticipant[]>;
    lastKnownLayoutRef: RefObject<string | null>;
    setToken: (nextToken: string) => void;
    setPinnedSlotMap: Dispatch<SetStateAction<Record<number, string>>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLastResponse: Dispatch<SetStateAction<string>>;
    setDragNotice: Dispatch<SetStateAction<StageNotice | null>>;
    syncCalledEndpoint: (method: HttpMethod, path: string, body?: string) => void;
    applyLayoutUpdate: (layout: string, source?: string, allowSingleLayout?: boolean) => void;
    patchParticipantLocal: (uuid: string | string[] | '*', patch: Partial<PexipParticipant>) => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
    syncReflowPinningForLayout: (layout: string, sourceLabel?: 'local' | 'sse') => Promise<void>;
}

export function useRoomCommands({
    token,
    sseConnected,
    conferenceAlias,
    resolvedNode,
    currentView,
    selectedUuid,
    breakoutUuid,
    mgmtNode,
    mgmtUser,
    mgmtPass,
    snapshotRef,
    pinnedSlotMapRef,
    participantsRef,
    lastKnownLayoutRef,
    setToken,
    setPinnedSlotMap,
    setLoading,
    setLastResponse,
    setDragNotice,
    syncCalledEndpoint,
    applyLayoutUpdate,
    patchParticipantLocal,
    refreshParticipants,
    syncReflowPinningForLayout,
}: UseRoomCommandsParams) {
    const [batchProgress, setBatchProgress] = useState<BatchProgressState | null>(null);
    const batchRunIdRef = useRef(0);
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const ctxRef = useRef({
        token,
        sseConnected,
        conferenceAlias,
        resolvedNode,
        currentView,
        selectedUuid,
        breakoutUuid,
        mgmtNode,
        mgmtUser,
        mgmtPass,
    });

    useEffect(() => {
        ctxRef.current = {
            token,
            sseConnected,
            conferenceAlias,
            resolvedNode,
            currentView,
            selectedUuid,
            breakoutUuid,
            mgmtNode,
            mgmtUser,
            mgmtPass,
        };
    }, [
        breakoutUuid,
        conferenceAlias,
        currentView,
        mgmtNode,
        mgmtPass,
        mgmtUser,
        resolvedNode,
        selectedUuid,
        sseConnected,
        token,
    ]);

    const runEndpoint = useCallback(
        async (
            method: HttpMethod,
            rawPath: string,
            rawBody?: string,
            options?: { trackLoading?: boolean; skipLayoutReflow?: boolean }
        ): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }> => {
            const ctx = ctxRef.current;
            const trackLoading = Boolean(options?.trackLoading);
            if (trackLoading) setLoading(true);
            try {
                const resolvedPath = rawPath
                    .replace(/\{uuid\}/g, ctx.selectedUuid.trim())
                    .replace(/\{breakout_uuid\}/g, ctx.breakoutUuid.trim());

                const resolvedBody = (rawBody ?? '')
                    .replace(/\{uuid\}/g, ctx.selectedUuid.trim())
                    .replace(/\{breakout_uuid\}/g, ctx.breakoutUuid.trim());

                syncCalledEndpoint(method, resolvedPath, resolvedBody);

                const isManagementApi = resolvedPath.trim().startsWith('/api/admin/');
                const res = await sendRawPexipRequest({
                    nodeAddress: isManagementApi ? ctx.mgmtNode.trim() : ctx.resolvedNode,
                    conferenceAlias: ctx.conferenceAlias,
                    token: isManagementApi ? undefined : ctx.token,
                    basicAuth: isManagementApi
                        ? { username: ctx.mgmtUser.trim(), password: ctx.mgmtPass }
                        : undefined,
                    method,
                    path: resolvedPath,
                    body: resolvedBody,
                });

                if (
                    !mountedRef.current ||
                    (!isManagementApi && ctxRef.current.conferenceAlias !== ctx.conferenceAlias)
                ) {
                    return { ok: false, status: res.status, error: 'Phiên đã thay đổi.' };
                }

                if (res.isJson) {
                    setLastResponse(JSON.stringify(res.data, null, 2));
                    const isOkSuccess = isPexipApiSuccess(res);
                    const resultObj = res.data.result as { token?: string } | undefined;

                    if (isOkSuccess && resolvedPath === 'refresh_token' && resultObj?.token) {
                        setToken(resultObj.token);
                    }
                    if (isOkSuccess && resolvedPath === 'transform_layout' && resolvedBody) {
                        try {
                            const parsed = JSON.parse(resolvedBody) as {
                                transforms?: { layout?: string };
                            };
                            if (parsed.transforms?.layout) {
                                const nextLayout = parsed.transforms.layout;
                                lastKnownLayoutRef.current = nextLayout;
                                applyLayoutUpdate(nextLayout, 'local_api');
                                if (!options?.skipLayoutReflow) {
                                    await syncReflowPinningForLayout(nextLayout, 'local');
                                }
                            }
                        } catch {
                            // Bỏ qua nếu body không phải JSON hợp lệ
                        }
                    }

                    if (isOkSuccess) {
                        const partAction = resolvedPath.match(/^participants\/([^/]+)\/([^/?]+)$/);
                        if (partAction) {
                            const targetUuid = decodeURIComponent(partAction[1]);
                            const action = partAction[2];
                            if (action === 'spotlighton') {
                                const maxSpotlight = participantsRef.current.reduce((max, item) => {
                                    const ts = getSpotlightTimestamp(item);
                                    return ts > max ? ts : max;
                                }, 0);
                                patchParticipantLocal(targetUuid, {
                                    spotlight: Math.max(Date.now() / 1000, maxSpotlight + 0.001),
                                });
                            } else if (action === 'spotlightoff') {
                                patchParticipantLocal(targetUuid, { spotlight: 0 });
                            } else if (action === 'mute') {
                                patchParticipantLocal(targetUuid, { is_muted: 'YES' });
                            } else if (action === 'unmute') {
                                patchParticipantLocal(targetUuid, { is_muted: 'NO' });
                            } else if (action === 'video_muted') {
                                patchParticipantLocal(targetUuid, { is_video_muted: true });
                            } else if (action === 'video_unmuted') {
                                patchParticipantLocal(targetUuid, { is_video_muted: false });
                            }
                            if (!ctxRef.current.sseConnected) void refreshParticipants();
                        } else if (resolvedPath === 'clearspotlights') {
                            patchParticipantLocal('*', { spotlight: 0 });
                            if (!ctxRef.current.sseConnected) void refreshParticipants();
                        }
                        return { ok: true, status: res.status, data: res.data };
                    }

                    const errText =
                        typeof res.data.result === 'string'
                            ? res.data.result
                            : `HTTP ${res.status} (${String(res.data.status ?? 'failed')})`;
                    return { ok: false, status: res.status, data: res.data, error: errText };
                }

                setLastResponse(`HTTP ${res.status}:\n${String(res.data)}`);
                return {
                    ok: false,
                    status: res.status,
                    data: res.data,
                    error: `HTTP ${res.status}: ${String(res.data)}`,
                };
            } catch (err: unknown) {
                const msg = getErrorMessage(err);
                setLastResponse(`Request Error: ${msg}`);
                return { ok: false, status: 0, error: msg };
            } finally {
                if (trackLoading && mountedRef.current) setLoading(false);
            }
        },
        [
            applyLayoutUpdate,
            lastKnownLayoutRef,
            participantsRef,
            patchParticipantLocal,
            refreshParticipants,
            setLastResponse,
            setLoading,
            setToken,
            syncCalledEndpoint,
            syncReflowPinningForLayout,
        ]
    );

    const handleQuickLayout = useCallback(
        (layout: string) => {
            setDragNotice(null);
            void runEndpoint(
                'POST',
                'transform_layout',
                JSON.stringify({ transforms: { layout, enable_overlay_text: true } }, null, 2)
            );
        },
        [runEndpoint, setDragNotice]
    );

    const handleToggleSpotlight = useCallback(
        async (uuid: string, enabled: boolean) => {
            const activeLayout = snapshotRef.current?.layout || ctxRef.current.currentView;
            if (isAdaptiveLayout(activeLayout)) return;

            patchParticipantLocal(uuid, { spotlight: enabled ? Date.now() / 1000 : 0 });
            const res = await runEndpoint(
                'POST',
                `participants/${encodeURIComponent(uuid)}/${enabled ? 'spotlighton' : 'spotlightoff'}`,
                '{}'
            );
            if (!res?.ok) {
                void refreshParticipants();
            }
        },
        [patchParticipantLocal, refreshParticipants, runEndpoint, snapshotRef]
    );

    const handleToggleMute = useCallback(
        (uuid: string, muted: boolean) => {
            void runEndpoint(
                'POST',
                `participants/${encodeURIComponent(uuid)}/${muted ? 'mute' : 'unmute'}`,
                '{}'
            );
        },
        [runEndpoint]
    );

    const handleToggleVideoMute = useCallback(
        (uuid: string, videoMuted: boolean) => {
            void runEndpoint(
                'POST',
                `participants/${encodeURIComponent(uuid)}/${videoMuted ? 'video_muted' : 'video_unmuted'}`,
                '{}'
            );
        },
        [runEndpoint]
    );

    const handleDisconnectParticipant = useCallback(
        (uuid: string) => {
            void runEndpoint('POST', `participants/${encodeURIComponent(uuid)}/disconnect`, '{}');
        },
        [runEndpoint]
    );

    const handleGrantFloor = useCallback(
        async (uuid: string) => {
            const enc = encodeURIComponent(uuid);
            patchParticipantLocal(uuid, { buzz_time: 0 });
            await Promise.all([
                runEndpoint('POST', `participants/${enc}/unmute`, '{}'),
                runEndpoint('POST', `participants/${enc}/clearbuzz`, '{}'),
                handleToggleSpotlight(uuid, true),
            ]);
        },
        [handleToggleSpotlight, patchParticipantLocal, runEndpoint]
    );

    const handleLowerHand = useCallback(
        async (uuid: string) => {
            await runEndpoint('POST', `participants/${encodeURIComponent(uuid)}/clearbuzz`, '{}');
            patchParticipantLocal(uuid, { buzz_time: 0 });
        },
        [patchParticipantLocal, runEndpoint]
    );

    const handleLowerAllHands = useCallback(async () => {
        await runEndpoint('POST', 'clearallbuzz', '{}');
        patchParticipantLocal('*', { buzz_time: 0 });
    }, [patchParticipantLocal, runEndpoint]);

    const handleSetBanner = useCallback(
        (text: string) => {
            void runEndpoint('POST', 'set_message_text', JSON.stringify({ text }, null, 2));
        },
        [runEndpoint]
    );

    const handleSetClock = useCallback(
        (payload: Record<string, unknown>) =>
            runEndpoint('POST', 'set_clock', JSON.stringify(payload, null, 2)),
        [runEndpoint]
    );

    const handleGetClock = useCallback(async (): Promise<{
        ok: boolean;
        clock?: Record<string, unknown> | null;
        error?: string;
    }> => {
        const ctx = ctxRef.current;
        if (!ctx.token) return { ok: false, error: 'Chưa có token phòng họp.' };
        try {
            const res = await sendRawPexipRequest({
                nodeAddress: ctx.resolvedNode,
                conferenceAlias: ctx.conferenceAlias,
                token: ctx.token,
                method: 'GET',
                path: 'get_clock',
            });
            if (isPexipApiSuccess(res)) {
                const rawResult = res.data.result;
                const clockObj =
                    rawResult && typeof rawResult === 'object' && !Array.isArray(rawResult)
                        ? (rawResult as Record<string, unknown>)
                        : null;
                return {
                    ok: true,
                    clock: clockObj && typeof clockObj.type === 'string' ? clockObj : null,
                };
            }
            const errText =
                res.isJson && typeof res.data.result === 'string'
                    ? res.data.result
                    : `HTTP ${res.status}`;
            return { ok: false, error: errText };
        } catch (err: unknown) {
            return { ok: false, error: getErrorMessage(err) };
        }
    }, []);

    const handleDialOut = useCallback(
        (params: {
            destination: string;
            protocol: 'sip' | 'h323' | 'rtmp' | 'mssip';
            role: 'GUEST' | 'HOST';
            sourceDisplayName: string;
        }) => {
            const payload: Record<string, unknown> = {
                role: params.role,
                destination: params.destination,
                protocol: params.protocol,
                ...(params.sourceDisplayName ? { source_display_name: params.sourceDisplayName } : {}),
            };
            void runEndpoint('POST', 'dial', JSON.stringify(payload, null, 2));
        },
        [runEndpoint]
    );

    const handleToggleLock = useCallback(
        (lock: boolean) => void runEndpoint('POST', lock ? 'lock' : 'unlock', '{}'),
        [runEndpoint]
    );

    const handleToggleMuteGuests = useCallback(
        (mute: boolean) => void runEndpoint('POST', mute ? 'muteguests' : 'unmuteguests', '{}'),
        [runEndpoint]
    );

    const handleToggleGuestsCanPresent = useCallback(
        (allow: boolean) =>
            void runEndpoint(
                'POST',
                'set_guests_can_present',
                JSON.stringify({ setting: allow }, null, 2)
            ),
        [runEndpoint]
    );

    const handleStopPresentation = useCallback(async () => {
        if (!ctxRef.current.token) return;
        const takeRes = await runEndpoint('POST', 'take_floor', '{}');
        if (!mountedRef.current || !ctxRef.current.token) return;
        if (takeRes.ok) {
            await runEndpoint('POST', 'release_floor', '{}');
        }
    }, [runEndpoint]);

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
            if (action === 'mute') {
                patchParticipantLocal(uuids, { is_muted: 'YES' });
            } else if (action === 'unmute') {
                patchParticipantLocal(uuids, { is_muted: 'NO' });
            } else if (action === 'video_muted') {
                patchParticipantLocal(uuids, { is_video_muted: true });
            } else if (action === 'video_unmuted') {
                patchParticipantLocal(uuids, { is_video_muted: false });
            }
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

                if (failedCount > 0) {
                    void refreshParticipants();
                }

                const previewResults = results.length > 50 ? results.slice(0, 50) : results;
                const truncatedHint =
                    results.length > 50
                        ? `\n... (hiển thị 50/${results.length} bản ghi đầu tiên)`
                        : '';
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
        [patchParticipantLocal, refreshParticipants, setDragNotice, setLastResponse]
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
                setBatchProgress({
                    label: transferLabel,
                    completed: 0,
                    total: uuids.length,
                    failed: 0,
                });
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
                                result: {
                                    uuid,
                                    target: targetAlias,
                                    status: 0,
                                    data: getErrorMessage(err),
                                },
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
                    results.length > 50
                        ? `\n... (hiển thị 50/${results.length} bản ghi đầu tiên)`
                        : '';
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
        [refreshParticipants, setDragNotice, setLastResponse]
    );

    const handleApplyPreset = useCallback(
        async (preset: MeetingPreset, dialContacts: boolean) => {
            const initialAlias = ctxRef.current.conferenceAlias;
            const canContinue = () =>
                mountedRef.current &&
                Boolean(ctxRef.current.token) &&
                ctxRef.current.conferenceAlias === initialAlias;
            if (!canContinue()) return;
            const hasExplicitPins = Boolean(
                preset.pinnedSlotMap && Object.keys(preset.pinnedSlotMap).length > 0
            );
            if (preset.layout) {
                await runEndpoint(
                    'POST',
                    'transform_layout',
                    JSON.stringify(
                        { transforms: { layout: preset.layout, enable_overlay_text: true } },
                        null,
                        2
                    ),
                    { skipLayoutReflow: hasExplicitPins }
                );
            }
            if (!canContinue()) return;
            if (hasExplicitPins && preset.pinnedSlotMap) {
                const presentSet = new Set(participantsRef.current.map((p) => p.uuid));
                const matchedPins: Record<number, string> = {};
                for (const [idxStr, uuid] of Object.entries(preset.pinnedSlotMap)) {
                    if (presentSet.has(uuid)) matchedPins[Number(idxStr)] = uuid;
                }
                if (Object.keys(matchedPins).length > 0) {
                    const bodyJson = JSON.stringify(buildDynamicPinningPayload(matchedPins), null, 2);
                    pinnedSlotMapRef.current = matchedPins;
                    setPinnedSlotMap(matchedPins);
                    await runEndpoint('POST', 'set_pinning_config', bodyJson);
                }
            }
            if (!canContinue()) return;
            const parallelTasks: Promise<unknown>[] = [];
            if (preset.bannerText) {
                parallelTasks.push(
                    runEndpoint(
                        'POST',
                        'set_message_text',
                        JSON.stringify({ text: preset.bannerText }, null, 2)
                    )
                );
            }
            if (preset.clockPayload) {
                parallelTasks.push(
                    runEndpoint('POST', 'set_clock', JSON.stringify(preset.clockPayload, null, 2))
                );
            }
            if (dialContacts && preset.dialContacts.length > 0) {
                parallelTasks.push(
                    runWithConcurrency(
                        preset.dialContacts,
                        4,
                        async (contact) => {
                            const res = await runEndpoint(
                                'POST',
                                'dial',
                                JSON.stringify(
                                    {
                                        role: contact.role,
                                        destination: contact.destination,
                                        protocol: contact.protocol,
                                        source_display_name: contact.name,
                                    },
                                    null,
                                    2
                                )
                            );
                            return { ok: res.ok, result: res };
                        },
                        { shouldAbort: () => !canContinue() }
                    )
                );
            }
            if (parallelTasks.length > 0) {
                await Promise.all(parallelTasks);
            }
        },
        [participantsRef, pinnedSlotMapRef, runEndpoint, setPinnedSlotMap]
    );

    return useMemo(
        () => ({
            batchProgress,
            runEndpoint,
            handleQuickLayout,
            handleToggleSpotlight,
            handleToggleMute,
            handleToggleVideoMute,
            handleDisconnectParticipant,
            handleGrantFloor,
            handleLowerHand,
            handleLowerAllHands,
            handleSetBanner,
            handleSetClock,
            handleGetClock,
            handleDialOut,
            handleToggleLock,
            handleToggleMuteGuests,
            handleToggleGuestsCanPresent,
            handleStopPresentation,
            handleBatchAction,
            handleBatchTransfer,
            handleApplyPreset,
        }),
        [
            batchProgress,
            handleApplyPreset,
            handleBatchAction,
            handleBatchTransfer,
            handleDialOut,
            handleDisconnectParticipant,
            handleGrantFloor,
            handleLowerAllHands,
            handleLowerHand,
            handleQuickLayout,
            handleSetBanner,
            handleSetClock,
            handleGetClock,
            handleStopPresentation,
            handleToggleGuestsCanPresent,
            handleToggleLock,
            handleToggleMute,
            handleToggleMuteGuests,
            handleToggleSpotlight,
            handleToggleVideoMute,
            runEndpoint,
        ]
    );
}
