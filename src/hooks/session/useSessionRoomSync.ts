import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { sendRawPexipRequest } from '@/services';
import type { LayoutGeometry, PexipParticipant } from '@/types/layout';
import type { ConferenceStatusState } from '@/types/pexip';
import { isPexipApiSuccess } from '@/utils/formatters';
import { parsePinningConfigToSlotMap, syncCustomLayoutsFromBackend } from '@/utils/layout';
import {
    cacheNodeLayoutAssets,
    getFreshNodeLayoutAssets,
    mergeConferenceStatus,
    parseAvailableLayoutsResult,
    parseLayoutSvgsResult,
} from './roomAssetCache';

interface UseSessionRoomSyncParams {
    mountedRef: MutableRefObject<boolean>;
    tokenRef: MutableRefObject<string>;
    activeNodeRef: MutableRefObject<string>;
    activeAliasRef: MutableRefObject<string>;
    selfUuidRef: MutableRefObject<string>;
    botDisplayNameRef: MutableRefObject<string>;
    participantsBufferRef: MutableRefObject<Record<string, PexipParticipant>>;
    isSyncingRef: MutableRefObject<boolean>;
    hasSseSyncedSessionRef: MutableRefObject<boolean>;
    setLayoutGeometries: Dispatch<SetStateAction<Record<string, LayoutGeometry>>>;
    setAvailableLayouts: Dispatch<SetStateAction<string[]>>;
    setConferenceStatus: Dispatch<SetStateAction<ConferenceStatusState>>;
    setPinnedSlotMap: Dispatch<SetStateAction<Record<number, string>>>;
    applyParticipantsList: (
        rawList: PexipParticipant[],
        myUuid: string,
        myName: string,
        cleanupCtx?: { node: string; token: string; role: string }
    ) => PexipParticipant[];
    disconnectParticipant: (node: string, token: string, uuid: string) => void;
}

export function useSessionRoomSync({
    mountedRef,
    tokenRef,
    activeNodeRef,
    activeAliasRef,
    selfUuidRef,
    botDisplayNameRef,
    participantsBufferRef,
    isSyncingRef,
    hasSseSyncedSessionRef,
    setLayoutGeometries,
    setAvailableLayouts,
    setConferenceStatus,
    setPinnedSlotMap,
    applyParticipantsList,
    disconnectParticipant,
}: UseSessionRoomSyncParams) {
    const fetchInitialRoomData = useCallback(
        async (node: string, activeToken: string, myUuid: string, myName: string, myRole: string) => {
            void syncCustomLayoutsFromBackend();
            const cachedAssets = getFreshNodeLayoutAssets(node);
            const hasFreshAssets = Boolean(cachedAssets);

            if (cachedAssets) {
                setLayoutGeometries(cachedAssets.geometries);
                setAvailableLayouts(cachedAssets.availableLayouts);
            }

            const activeAlias = activeAliasRef.current;
            const [svgsRes, participantsRes, layoutsRes, pinningRes, statusRes] = await Promise.all([
                hasFreshAssets
                    ? Promise.resolve(null)
                    : sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'layout_svgs' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'participants' }).catch(() => null),
                hasFreshAssets
                    ? Promise.resolve(null)
                    : sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'available_layouts' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'get_pinning_config' }).catch(() => null),
                sendRawPexipRequest({ nodeAddress: node, conferenceAlias: activeAlias, token: activeToken, method: 'GET', path: 'conference_status' }).catch(() => null),
            ]);

            if (!mountedRef.current || tokenRef.current !== activeToken) return;

            if (isPexipApiSuccess(statusRes) && statusRes.data.result && typeof statusRes.data.result === 'object') {
                const st = statusRes.data.result as {
                    locked?: unknown;
                    guests_muted?: unknown;
                    guests_can_present?: unknown;
                };
                setConferenceStatus((prev) => mergeConferenceStatus(prev, st, false));
            }

            let parsedGeometries: Record<string, LayoutGeometry> | null = cachedAssets?.geometries ?? null;
            if (isPexipApiSuccess(svgsRes) && svgsRes.data.result && typeof svgsRes.data.result === 'object') {
                parsedGeometries = parseLayoutSvgsResult(svgsRes.data.result as Record<string, string>);
                setLayoutGeometries(parsedGeometries);
            }

            let parsedLayouts: string[] | null = cachedAssets?.availableLayouts ?? null;
            if (isPexipApiSuccess(layoutsRes) && Array.isArray(layoutsRes.data.result)) {
                parsedLayouts = parseAvailableLayoutsResult(layoutsRes.data.result);
                setAvailableLayouts(parsedLayouts);
            }

            if (!hasFreshAssets && parsedGeometries && parsedLayouts) {
                cacheNodeLayoutAssets(node, parsedGeometries, parsedLayouts);
            }

            let loadedParticipants: PexipParticipant[] = Object.values(participantsBufferRef.current);
            if (isPexipApiSuccess(participantsRes) && Array.isArray(participantsRes.data.result)) {
                const rawList = participantsRes.data.result as PexipParticipant[];
                if (!isSyncingRef.current && !hasSseSyncedSessionRef.current) {
                    loadedParticipants = applyParticipantsList(rawList, myUuid, myName, {
                        node,
                        token: activeToken,
                        role: myRole,
                    });
                } else if (myRole === 'HOST' && myName) {
                    for (const p of rawList) {
                        if (p.uuid !== myUuid && p.display_name === myName) {
                            disconnectParticipant(node, activeToken, p.uuid);
                        }
                    }
                }
            }

            if (isPexipApiSuccess(pinningRes)) {
                setPinnedSlotMap(parsePinningConfigToSlotMap(pinningRes.data.result, loadedParticipants));
            }
        },
        [
            activeAliasRef,
            applyParticipantsList,
            disconnectParticipant,
            hasSseSyncedSessionRef,
            isSyncingRef,
            mountedRef,
            participantsBufferRef,
            setAvailableLayouts,
            setConferenceStatus,
            setLayoutGeometries,
            setPinnedSlotMap,
            tokenRef,
        ]
    );

    const refreshParticipants = useCallback(
        async (includePinning = false) => {
            const activeToken = tokenRef.current;
            if (!activeToken) return;
            const activeAlias = activeAliasRef.current;
            const [participantsRes, pinningRes] = await Promise.all([
                sendRawPexipRequest({
                    nodeAddress: activeNodeRef.current,
                    conferenceAlias: activeAlias,
                    token: activeToken,
                    method: 'GET',
                    path: 'participants',
                }).catch(() => null),
                includePinning
                    ? sendRawPexipRequest({
                          nodeAddress: activeNodeRef.current,
                          conferenceAlias: activeAlias,
                          token: activeToken,
                          method: 'GET',
                          path: 'get_pinning_config',
                      }).catch(() => null)
                    : Promise.resolve(null),
            ]);

            if (!mountedRef.current || tokenRef.current !== activeToken) return;

            let loadedParticipants: PexipParticipant[] = Object.values(participantsBufferRef.current);
            if (isPexipApiSuccess(participantsRes) && Array.isArray(participantsRes.data.result)) {
                loadedParticipants = applyParticipantsList(
                    participantsRes.data.result as PexipParticipant[],
                    selfUuidRef.current,
                    botDisplayNameRef.current
                );
            }

            if (isPexipApiSuccess(pinningRes)) {
                setPinnedSlotMap(parsePinningConfigToSlotMap(pinningRes.data.result, loadedParticipants));
            }
        },
        [
            activeAliasRef,
            activeNodeRef,
            applyParticipantsList,
            botDisplayNameRef,
            mountedRef,
            participantsBufferRef,
            selfUuidRef,
            setPinnedSlotMap,
            tokenRef,
        ]
    );

    return { fetchInitialRoomData, refreshParticipants };
}
