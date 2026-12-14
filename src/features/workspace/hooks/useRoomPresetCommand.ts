import {
    useCallback,
    type Dispatch,
    type MutableRefObject,
    type RefObject,
    type SetStateAction,
} from 'react';
import type { PexipParticipant } from '@/types/layout';
import type { MeetingPreset } from '@/types/pexip';
import { buildDynamicPinningPayload } from '@/utils/layout';
import {
    runWithConcurrency,
    type RoomCommandContext,
    type RunRoomEndpoint,
} from './roomCommandHelpers';

interface UseRoomPresetCommandParams {
    mountedRef: MutableRefObject<boolean>;
    ctxRef: MutableRefObject<RoomCommandContext>;
    participantsRef: RefObject<PexipParticipant[]>;
    pinnedSlotMapRef: RefObject<Record<number, string>>;
    setPinnedSlotMap: Dispatch<SetStateAction<Record<number, string>>>;
    runEndpoint: RunRoomEndpoint;
}

export function useRoomPresetCommand({
    mountedRef,
    ctxRef,
    participantsRef,
    pinnedSlotMapRef,
    setPinnedSlotMap,
    runEndpoint,
}: UseRoomPresetCommandParams) {
    return useCallback(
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
        [ctxRef, mountedRef, participantsRef, pinnedSlotMapRef, runEndpoint, setPinnedSlotMap]
    );
}
