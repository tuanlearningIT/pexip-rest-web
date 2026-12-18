import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type Dispatch,
    type MutableRefObject,
    type SetStateAction,
} from 'react';
import { opsApi } from '@/services';
import type { PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    HttpMethod,
    MeetingPreset,
    SessionDisconnectNotice,
    StageNotice,
} from '@/types/pexip';
import { getErrorMessage, safeTrim } from '@/utils/formatters';

interface UseRoomLifecycleActionsParams {
    backendOnline: boolean;
    backendConfId?: string;
    conferenceAlias: string;
    currentView: string;
    token: string;
    sseConnected: boolean;
    isRoomActiveOnCluster: boolean;
    disconnectNotice: SessionDisconnectNotice | null;
    isEndingConference: boolean;
    setIsEndingConference: Dispatch<SetStateAction<boolean>>;
    isEndingConferenceRef: MutableRefObject<boolean>;
    isConnectedRef: MutableRefObject<boolean>;
    manualDisconnectRef: MutableRefObject<boolean>;
    snapshotRef: MutableRefObject<RoomSlotsSnapshot | null>;
    participantsRef: MutableRefObject<PexipParticipant[]>;
    setToken: (nextToken: string) => void;
    setDragNotice: (notice: StageNotice | null) => void;
    clearDisconnectNotice: () => void;
    suppressAutoReconnect: () => void;
    releaseToken: () => Promise<void>;
    stopAllMedia: () => Promise<void>;
    resetQos: () => void;
    syncLayoutOnce: () => Promise<{ ok: boolean; message: string }>;
    markMcuSyncFinished: () => void;
    runEndpoint: (
        method: HttpMethod,
        rawPath: string,
        rawBody?: string,
        options?: { trackLoading?: boolean; skipLayoutReflow?: boolean }
    ) => Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;
    handleApplyPreset: (preset: MeetingPreset, dialContacts: boolean) => Promise<void>;
    onCloseModals: () => void;
}

export function useRoomLifecycleActions({
    backendOnline,
    backendConfId,
    conferenceAlias,
    currentView,
    token,
    sseConnected,
    isRoomActiveOnCluster,
    disconnectNotice,
    isEndingConference,
    setIsEndingConference,
    isEndingConferenceRef,
    isConnectedRef,
    manualDisconnectRef,
    snapshotRef,
    participantsRef,
    setToken,
    setDragNotice,
    clearDisconnectNotice,
    suppressAutoReconnect,
    releaseToken,
    stopAllMedia,
    resetQos,
    syncLayoutOnce,
    markMcuSyncFinished,
    runEndpoint,
    handleApplyPreset,
    onCloseModals,
}: UseRoomLifecycleActionsParams) {
    const [roomActionBusy, setRoomActionBusy] = useState(false);
    const [drawerBusy, setDrawerBusy] = useState(false);
    const [opsToolbarBusy, setOpsToolbarBusy] = useState(false);
    const endDisconnectResolverRef = useRef<(() => void) | null>(null);

    const handleStartRecording = useCallback(async () => {
        setRoomActionBusy(true);
        try {
            const targetId = backendConfId ?? safeTrim(conferenceAlias);
            await opsApi.startRecording(targetId, snapshotRef.current?.layout || currentView);
            setDragNotice({
                tone: 'info',
                text: 'Đã gửi lệnh ghi hình Dual-Stream tới máy chủ Recording...',
            });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi bật ghi hình: ${getErrorMessage(err)}` });
        } finally {
            setRoomActionBusy(false);
        }
    }, [backendConfId, conferenceAlias, currentView, setDragNotice, snapshotRef]);

    const handleStopRecording = useCallback(async () => {
        setRoomActionBusy(true);
        try {
            const targetId = backendConfId ?? safeTrim(conferenceAlias);
            await opsApi.stopRecording(targetId, snapshotRef.current?.layout || currentView);
            setDragNotice({
                tone: 'info',
                text: 'Đã dừng ghi hình Dual-Stream — máy chủ Recording đang chốt file MP4.',
            });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi dừng ghi hình: ${getErrorMessage(err)}` });
        } finally {
            setRoomActionBusy(false);
        }
    }, [backendConfId, conferenceAlias, currentView, setDragNotice, snapshotRef]);

    useEffect(() => {
        if (!isEndingConference) return;
        const pexipDisconnected = Boolean(disconnectNotice) || !token;
        const clusterInactive = !backendOnline || !isRoomActiveOnCluster;
        if (pexipDisconnected && clusterInactive) {
            endDisconnectResolverRef.current?.();
            endDisconnectResolverRef.current = null;
        }
    }, [backendOnline, disconnectNotice, isEndingConference, isRoomActiveOnCluster, token]);

    const handleEndConference = useCallback(async () => {
        if (isEndingConferenceRef.current) return;
        manualDisconnectRef.current = true;
        suppressAutoReconnect();
        isEndingConferenceRef.current = true;
        setIsEndingConference(true);
        setRoomActionBusy(true);
        onCloseModals();

        const waitForDisconnect =
            (sseConnected && isConnectedRef.current) || (backendOnline && isRoomActiveOnCluster)
                ? new Promise<void>((resolve) => {
                      const timer = window.setTimeout(() => {
                          endDisconnectResolverRef.current = null;
                          resolve();
                      }, 15000);
                      endDisconnectResolverRef.current = () => {
                          window.clearTimeout(timer);
                          endDisconnectResolverRef.current = null;
                          resolve();
                      };
                  })
                : Promise.resolve();
        try {
            if (backendOnline) {
                const targetId = backendConfId ?? safeTrim(conferenceAlias);
                await opsApi.endConference(targetId);
            } else {
                await runEndpoint('POST', 'disconnect', '{}');
            }
            await waitForDisconnect;
            const stopMediaPromise = stopAllMedia();
            resetQos();
            const releasePromise = isConnectedRef.current ? releaseToken() : Promise.resolve();
            if (isConnectedRef.current) setToken('');
            clearDisconnectNotice();
            await Promise.allSettled([stopMediaPromise, releasePromise]);
            setDragNotice({ tone: 'info', text: `Đã kết thúc phòng họp ${conferenceAlias}.` });
        } catch (err) {
            setDragNotice({ tone: 'error', text: `Lỗi kết thúc phòng: ${getErrorMessage(err)}` });
        } finally {
            endDisconnectResolverRef.current?.();
            endDisconnectResolverRef.current = null;
            isEndingConferenceRef.current = false;
            setIsEndingConference(false);
            setRoomActionBusy(false);
        }
    }, [
        backendConfId,
        backendOnline,
        clearDisconnectNotice,
        conferenceAlias,
        isConnectedRef,
        isEndingConferenceRef,
        isRoomActiveOnCluster,
        manualDisconnectRef,
        onCloseModals,
        releaseToken,
        resetQos,
        runEndpoint,
        setDragNotice,
        setIsEndingConference,
        setToken,
        sseConnected,
        stopAllMedia,
        suppressAutoReconnect,
    ]);

    const handleStartTemplateFromDrawer = useCallback(
        (templateId: string) => {
            setDrawerBusy(true);
            void opsApi
                .startTemplate(templateId)
                .then(() => {
                    setDragNotice({ tone: 'info', text: 'Đã khởi chạy mẫu cuộc họp thành công.' });
                })
                .catch((err) => {
                    setDragNotice({ tone: 'error', text: `Lỗi chạy mẫu: ${getErrorMessage(err)}` });
                })
                .finally(() => setDrawerBusy(false));
        },
        [setDragNotice]
    );

    const handleSyncMcuLayout = useCallback(async () => {
        setDragNotice({ tone: 'info', text: 'Đang lấy thứ tự vị trí slot từ MCU (~1s)...' });
        const result = await syncLayoutOnce();
        markMcuSyncFinished();
        const latestParticipants = participantsRef.current;
        const allVideoMuted =
            latestParticipants.length > 0 && latestParticipants.every((p) => Boolean(p.is_video_muted));
        if (!result.ok && allVideoMuted) {
            setDragNotice({
                tone: 'info',
                text: 'Các điểm cầu trong phòng đang tắt camera — đang hiển thị vị trí theo danh sách điểm cầu.',
            });
            return;
        }
        setDragNotice({ tone: result.ok ? 'info' : 'error', text: result.message });
    }, [markMcuSyncFinished, participantsRef, setDragNotice, syncLayoutOnce]);

    const handleApplyPresetSafe = useCallback(
        (preset: MeetingPreset, dialContacts: boolean) => {
            setOpsToolbarBusy(true);
            void handleApplyPreset(preset, dialContacts)
                .catch(() => undefined)
                .finally(() => setOpsToolbarBusy(false));
        },
        [handleApplyPreset]
    );

    const handleStartRecordingClick = useCallback(() => void handleStartRecording(), [handleStartRecording]);
    const handleStopRecordingClick = useCallback(() => void handleStopRecording(), [handleStopRecording]);
    const handleEndConferenceClick = useCallback(() => void handleEndConference(), [handleEndConference]);
    const handleSyncMcuLayoutClick = useCallback(() => void handleSyncMcuLayout(), [handleSyncMcuLayout]);

    return {
        roomActionBusy,
        drawerBusy,
        opsToolbarBusy,
        handleStartRecordingClick,
        handleStopRecordingClick,
        handleEndConferenceClick,
        handleStartTemplateFromDrawer,
        handleSyncMcuLayoutClick,
        handleApplyPresetSafe,
    };
}
