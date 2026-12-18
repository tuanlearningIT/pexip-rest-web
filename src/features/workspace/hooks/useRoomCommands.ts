import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    type Dispatch,
    type RefObject,
    type SetStateAction,
} from 'react';
import { sendRawPexipRequest } from '@/services';
import type { PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type { ClusterRoomOverview, HttpMethod, StageNotice } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess, safeTrim } from '@/utils/formatters';
import { getSpotlightTimestamp, isAdaptiveLayout } from '@/utils/layout';
import { findMatchingEndpoint, type RoomCommandContext } from './roomCommandHelpers';
import { useRoomBatchCommands } from './useRoomBatchCommands';
import { useRoomPresetCommand } from './useRoomPresetCommand';

export { findMatchingEndpoint };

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
    selfUuid?: string;
    backendOnline?: boolean;
    availableRooms?: ClusterRoomOverview[];
    onOpenRoomByAlias?: (targetAlias: string) => void;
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
    selfUuid,
    backendOnline,
    availableRooms,
    onOpenRoomByAlias,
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
    const mountedRef = useRef(true);
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    const ctxRef = useRef<RoomCommandContext>({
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
        selfUuid,
        backendOnline,
        availableRooms,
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
            selfUuid,
            backendOnline,
            availableRooms,
        };
    }, [
        availableRooms,
        backendOnline,
        breakoutUuid,
        conferenceAlias,
        currentView,
        mgmtNode,
        mgmtPass,
        mgmtUser,
        resolvedNode,
        selectedUuid,
        selfUuid,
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
                    .replace(/\{uuid\}/g, safeTrim(ctx.selectedUuid))
                    .replace(/\{breakout_uuid\}/g, safeTrim(ctx.breakoutUuid));
                const resolvedBody = (rawBody ?? '')
                    .replace(/\{uuid\}/g, safeTrim(ctx.selectedUuid))
                    .replace(/\{breakout_uuid\}/g, safeTrim(ctx.breakoutUuid));

                syncCalledEndpoint(method, resolvedPath, resolvedBody);

                const isManagementApi = safeTrim(resolvedPath).startsWith('/api/admin/');
                const res = await sendRawPexipRequest({
                    nodeAddress: isManagementApi ? safeTrim(ctx.mgmtNode) : ctx.resolvedNode,
                    conferenceAlias: ctx.conferenceAlias,
                    token: isManagementApi ? undefined : ctx.token,
                    basicAuth: isManagementApi
                        ? { username: safeTrim(ctx.mgmtUser), password: ctx.mgmtPass }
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
            if (!res?.ok) void refreshParticipants();
        },
        [patchParticipantLocal, refreshParticipants, runEndpoint, snapshotRef]
    );

    const handleToggleMute = useCallback(
        (uuid: string, muted: boolean) => {
            void runEndpoint('POST', `participants/${encodeURIComponent(uuid)}/${muted ? 'mute' : 'unmute'}`, '{}');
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
        (text: string) => void runEndpoint('POST', 'set_message_text', JSON.stringify({ text }, null, 2)),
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
            void runEndpoint('POST', 'set_guests_can_present', JSON.stringify({ setting: allow }, null, 2)),
        [runEndpoint]
    );

    const handleStopPresentation = useCallback(async () => {
        if (!ctxRef.current.token) return;
        const takeRes = await runEndpoint('POST', 'take_floor', '{}');
        if (!mountedRef.current || !ctxRef.current.token) return;
        if (takeRes.ok) await runEndpoint('POST', 'release_floor', '{}');
    }, [runEndpoint]);

    const { batchProgress, transferringState, handleBatchAction, handleBatchTransfer } =
        useRoomBatchCommands({
            mountedRef,
            ctxRef,
            patchParticipantLocal,
            refreshParticipants,
            setLastResponse,
            setDragNotice,
            onOpenRoomByAlias,
        });

    const handleApplyPreset = useRoomPresetCommand({
        mountedRef,
        ctxRef,
        participantsRef,
        pinnedSlotMapRef,
        setPinnedSlotMap,
        runEndpoint,
    });

    return useMemo(
        () => ({
            batchProgress,
            transferringState,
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
            transferringState,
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
