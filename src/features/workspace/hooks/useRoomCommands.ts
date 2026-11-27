import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { PEXIP_V42_ENDPOINTS } from '../../../constants/endpoints';
import { sendRawPexipRequest } from '../../../services';
import type { PexipParticipant, RoomSlotsSnapshot } from '../../../types/layout';
import type {
    ApiEndpointDef,
    BatchParticipantAction,
    HttpMethod,
    MeetingPreset,
    StageNotice,
} from '../../../types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '../../../utils/formatters';
import {
    buildDynamicPinningPayload,
    getSpotlightTimestamp,
    isAdaptiveLayout,
} from '../../../utils/layout';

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
    selfUuid: string;
    sseConnected: boolean;
    conferenceAlias: string;
    resolvedNode: string;
    currentView: string;
    selectedUuid: string;
    breakoutUuid: string;
    mgmtNode: string;
    mgmtUser: string;
    mgmtPass: string;
    snapshotRef: MutableRefObject<RoomSlotsSnapshot | null>;
    pinnedSlotMapRef: MutableRefObject<Record<number, string>>;
    participantsRef: MutableRefObject<PexipParticipant[]>;
    lastKnownLayoutRef: MutableRefObject<string | null>;
    setToken: (nextToken: string) => void;
    setPinnedSlotMap: Dispatch<SetStateAction<Record<number, string>>>;
    setLoading: Dispatch<SetStateAction<boolean>>;
    setLastResponse: Dispatch<SetStateAction<string>>;
    setDragNotice: Dispatch<SetStateAction<StageNotice | null>>;
    syncCalledEndpoint: (method: HttpMethod, path: string, body?: string) => void;
    applyLayoutUpdate: (layout: string, guestLayout?: string, source?: string) => void;
    patchParticipantLocal: (uuid: string | '*', patch: Partial<PexipParticipant>) => void;
    refreshParticipants: (includePinning?: boolean) => Promise<void>;
    syncReflowPinningForLayout: (layout: string, sourceLabel?: 'local' | 'sse') => Promise<void>;
}

export function useRoomCommands({
    token,
    selfUuid,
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
        async (method: HttpMethod, rawPath: string, rawBody?: string) => {
            const ctx = ctxRef.current;
            setLoading(true);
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
                                transforms?: { layout?: string; guest_layout?: string };
                            };
                            if (parsed.transforms?.layout) {
                                const nextLayout = parsed.transforms.layout;
                                lastKnownLayoutRef.current = nextLayout;
                                applyLayoutUpdate(nextLayout, parsed.transforms.guest_layout, 'local_api');
                                await syncReflowPinningForLayout(nextLayout, 'local');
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
                    }
                } else {
                    setLastResponse(`HTTP ${res.status}:\n${String(res.data)}`);
                }
            } catch (err: unknown) {
                setLastResponse(`Request Error: ${getErrorMessage(err)}`);
            } finally {
                setLoading(false);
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

            // Chỉ gửi lệnh spotlighton/spotlightoff lên MCU — vị trí ô cuối cùng cập nhật thuần theo SSE `stage` từ MCU
            await runEndpoint(
                'POST',
                `participants/${encodeURIComponent(uuid)}/${enabled ? 'spotlighton' : 'spotlightoff'}`,
                '{}'
            );
        },
        [runEndpoint, snapshotRef]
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
        (payload: Record<string, unknown>) => {
            void runEndpoint('POST', 'set_clock', JSON.stringify(payload, null, 2));
        },
        [runEndpoint]
    );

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
        if (!selfUuid) return;
        await runEndpoint('POST', `participants/${encodeURIComponent(selfUuid)}/take_floor`, '{}');
        await runEndpoint('POST', `participants/${encodeURIComponent(selfUuid)}/release_floor`, '{}');
    }, [runEndpoint, selfUuid]);

    const handleBatchAction = useCallback(
        async (uuids: string[], action: BatchParticipantAction) => {
            if (!token || uuids.length === 0) return;
            setLoading(true);
            try {
                const results = await Promise.all(
                    uuids.map(async (uuid) => {
                        const res = await sendRawPexipRequest({
                            nodeAddress: resolvedNode,
                            conferenceAlias,
                            token,
                            method: 'POST',
                            path: `participants/${encodeURIComponent(uuid)}/${action}`,
                            body: '{}',
                        });
                        if (res.status >= 200 && res.status < 300) {
                            if (action === 'mute') patchParticipantLocal(uuid, { is_muted: 'YES' });
                            else if (action === 'unmute') patchParticipantLocal(uuid, { is_muted: 'NO' });
                            else if (action === 'video_muted')
                                patchParticipantLocal(uuid, { is_video_muted: true });
                            else if (action === 'video_unmuted')
                                patchParticipantLocal(uuid, { is_video_muted: false });
                        }
                        return { uuid, status: res.status, data: res.data };
                    })
                );
                setLastResponse(
                    `Batch POST /participants/{uuid}/${action} (${uuids.length} điểm cầu):\n${JSON.stringify(
                        results,
                        null,
                        2
                    )}`
                );
                if (!sseConnected || action === 'disconnect' || action === 'unlock') {
                    void refreshParticipants();
                }
            } finally {
                setLoading(false);
            }
        },
        [
            conferenceAlias,
            patchParticipantLocal,
            refreshParticipants,
            resolvedNode,
            setLastResponse,
            setLoading,
            sseConnected,
            token,
        ]
    );

    const handleBatchTransfer = useCallback(
        async (uuids: string[], targetAlias: string, targetRole: 'guest' | 'chair') => {
            if (!token || uuids.length === 0 || !targetAlias) return;
            setLoading(true);
            const body = JSON.stringify({ conference_alias: targetAlias, role: targetRole, pin: '' });
            try {
                const results = await Promise.all(
                    uuids.map(async (uuid) => {
                        const res = await sendRawPexipRequest({
                            nodeAddress: resolvedNode,
                            conferenceAlias,
                            token,
                            method: 'POST',
                            path: `participants/${encodeURIComponent(uuid)}/transfer`,
                            body,
                        });
                        return { uuid, target: targetAlias, status: res.status, data: res.data };
                    })
                );
                setLastResponse(
                    `Batch Transfer → ${targetAlias} (${uuids.length} điểm cầu):\n${JSON.stringify(
                        results,
                        null,
                        2
                    )}`
                );
                void refreshParticipants();
            } finally {
                setLoading(false);
            }
        },
        [conferenceAlias, refreshParticipants, resolvedNode, setLastResponse, setLoading, token]
    );

    const handleApplyPreset = useCallback(
        async (preset: MeetingPreset, dialContacts: boolean) => {
            if (!token) return;
            if (preset.layout) {
                await runEndpoint(
                    'POST',
                    'transform_layout',
                    JSON.stringify(
                        { transforms: { layout: preset.layout, enable_overlay_text: true } },
                        null,
                        2
                    )
                );
            }
            if (preset.pinnedSlotMap && Object.keys(preset.pinnedSlotMap).length > 0) {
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
            if (preset.bannerText) {
                await runEndpoint(
                    'POST',
                    'set_message_text',
                    JSON.stringify({ text: preset.bannerText }, null, 2)
                );
            }
            if (preset.clockPayload) {
                await runEndpoint('POST', 'set_clock', JSON.stringify(preset.clockPayload, null, 2));
            }
            if (dialContacts && preset.dialContacts.length > 0) {
                for (const contact of preset.dialContacts) {
                    await runEndpoint(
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
                }
            }
        },
        [participantsRef, pinnedSlotMapRef, runEndpoint, setPinnedSlotMap, token]
    );

    return useMemo(
        () => ({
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
