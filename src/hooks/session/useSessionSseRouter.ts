import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { recordStageActivity } from '@/context/speakerActivity';
import type { PexipLayoutEvent, PexipParticipant, PexipStageItem } from '@/types/layout';
import type {
    ActivePresenterInfo,
    ConferenceStatusState,
    WebRtcSignalHandler,
} from '@/types/pexip';
import { extractRequestedLayouts } from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';
import { mergeConferenceStatus } from './roomAssetCache';

interface UseSessionSseRouterParams {
    activeAliasRef: MutableRefObject<string>;
    manualDisconnectRef: MutableRefObject<boolean>;
    webRtcSignalHandlerRef: MutableRefObject<WebRtcSignalHandler | null>;
    resetSessionStateRef: MutableRefObject<(noticeReason?: string) => void>;
    handleParticipantSyncBegin: () => void;
    finalizeParticipantSync: () => void;
    handleParticipantSseUpsert: (
        evtName: 'participant_create' | 'participant_update',
        p: PexipParticipant
    ) => void;
    handleParticipantSseDelete: (uuid: string) => void;
    handleStageSseEvent: (stageItems: PexipStageItem[]) => void;
    handleLayoutParticipantsSseEvent: (uuids: string[]) => void;
    recordLayoutEventTiming: (hasParticipants: boolean) => void;
    applyLayoutUpdate: (newLayout: string, source?: string, allowSingleLayout?: boolean) => void;
    setConferenceStatus: Dispatch<SetStateAction<ConferenceStatusState>>;
    setPresenter: Dispatch<SetStateAction<ActivePresenterInfo | null>>;
    setBreakoutUuid: Dispatch<SetStateAction<string>>;
}

export function useSessionSseRouter({
    activeAliasRef,
    manualDisconnectRef,
    webRtcSignalHandlerRef,
    resetSessionStateRef,
    handleParticipantSyncBegin,
    finalizeParticipantSync,
    handleParticipantSseUpsert,
    handleParticipantSseDelete,
    handleStageSseEvent,
    handleLayoutParticipantsSseEvent,
    recordLayoutEventTiming,
    applyLayoutUpdate,
    setConferenceStatus,
    setPresenter,
    setBreakoutUuid,
}: UseSessionSseRouterParams) {
    return useCallback(
        (evtName: string, parsed: unknown) => {
            if (evtName === 'participant_sync_begin') {
                handleParticipantSyncBegin();
                return;
            }
            if (evtName === 'participant_sync_end') {
                finalizeParticipantSync();
                return;
            }
            if (
                (evtName === 'participant_create' || evtName === 'participant_update') &&
                parsed &&
                typeof parsed === 'object' &&
                'uuid' in parsed
            ) {
                handleParticipantSseUpsert(evtName, parsed as PexipParticipant);
                return;
            }
            if (evtName === 'participant_delete' && parsed && typeof parsed === 'object' && 'uuid' in parsed) {
                handleParticipantSseDelete((parsed as { uuid: string }).uuid);
                return;
            }
            if (evtName === 'stage' && Array.isArray(parsed)) {
                const stageItems = parsed as PexipStageItem[];
                recordStageActivity(activeAliasRef.current, stageItems);
                handleStageSseEvent(stageItems);
                return;
            }
            if (evtName === 'layout' && parsed && typeof parsed === 'object') {
                const data = parsed as PexipLayoutEvent;
                const clean = Array.isArray(data.participants)
                    ? data.participants.filter((u): u is string => typeof u === 'string' && safeTrim(u).length > 0)
                    : null;
                recordLayoutEventTiming(Boolean(clean && clean.length > 0));
                if (clean) handleLayoutParticipantsSseEvent(clean);
                const { chairLayout } = extractRequestedLayouts(data.requested_layout);
                const resolvedLayout = (data.view && data.view !== '1:0' ? data.view : '') || chairLayout;
                if (resolvedLayout) {
                    applyLayoutUpdate(resolvedLayout, 'sse:layout', Boolean(chairLayout));
                }
                return;
            }
            if (evtName === 'conference_update' && parsed && typeof parsed === 'object') {
                const props = parsed as {
                    layout?: string;
                    view?: string;
                    locked?: boolean;
                    guests_muted?: boolean;
                    guests_can_present?: boolean;
                    transforms?: { layout?: string; guest_layout?: string };
                };
                setConferenceStatus((prev) => mergeConferenceStatus(prev, props, true));
                const explicitTransformLayout = props.transforms?.layout;
                const newLayout = explicitTransformLayout || props.layout || props.view;
                if (newLayout && (newLayout !== '1:0' || Boolean(explicitTransformLayout))) {
                    applyLayoutUpdate(newLayout, 'sse:conference_update', Boolean(explicitTransformLayout));
                }
                return;
            }
            if (evtName === 'presentation_start' && parsed && typeof parsed === 'object') {
                const info = parsed as { presenter_name?: string; presenter_uri?: string };
                setPresenter({ name: info.presenter_name || 'Đang chia sẻ', uri: info.presenter_uri || '' });
                return;
            }
            if (evtName === 'presentation_stop') {
                setPresenter(null);
                return;
            }
            if (evtName === 'new_candidate' || evtName === 'call_disconnected') {
                webRtcSignalHandlerRef.current?.(evtName, parsed);
                return;
            }
            if (evtName === 'disconnect') {
                const reasonText =
                    parsed &&
                    typeof parsed === 'object' &&
                    'reason' in parsed &&
                    typeof (parsed as { reason?: unknown }).reason === 'string'
                        ? String((parsed as { reason: string }).reason)
                        : 'Phiên bị ngắt từ máy chủ Pexip';
                manualDisconnectRef.current = true;
                resetSessionStateRef.current(`Pexip đã ngắt phiên: ${reasonText}`);
                return;
            }
            if (evtName === 'breakout_begin' && parsed && typeof parsed === 'object' && 'breakout_uuid' in parsed) {
                setBreakoutUuid(String((parsed as { breakout_uuid: string }).breakout_uuid));
            }
        },
        [
            activeAliasRef,
            applyLayoutUpdate,
            finalizeParticipantSync,
            handleLayoutParticipantsSseEvent,
            handleParticipantSseDelete,
            handleParticipantSseUpsert,
            handleParticipantSyncBegin,
            handleStageSseEvent,
            manualDisconnectRef,
            recordLayoutEventTiming,
            resetSessionStateRef,
            setBreakoutUuid,
            setConferenceStatus,
            setPresenter,
            webRtcSignalHandlerRef,
        ]
    );
}
