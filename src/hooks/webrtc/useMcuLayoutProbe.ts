import { useCallback, useRef, useState, type RefObject } from 'react';
import { ackWebRtcCallApi, createWebRtcCallApi, sendWebRtcCandidateApi } from '@/services';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    disconnectWebRtcCallSilently,
    flushLocalIceCandidates,
    flushRemoteIceCandidates,
    muteMonitorSelfMedia,
    waitForIceCandidates,
    type LocalIceCandidate,
    type RemoteIceCandidate,
    type WebRtcSessionCredentials,
} from './webrtcHelpers';

export interface SyncMcuLayoutResult {
    ok: boolean;
    count: number;
    message: string;
}

interface UseMcuLayoutProbeParams {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    selfUuid: string;
    sessionCtxRef: RefObject<WebRtcSessionCredentials>;
    isMonitorLive: () => boolean;
    onProbeStateChange?: (active: boolean) => void;
    onMonitorStopped?: () => void;
    subscribeLayoutParticipants?: (listener: (uuids: string[]) => void) => () => void;
    getLatestLayoutParticipants?: () => string[];
}

export function useMcuLayoutProbe({
    nodeAddress,
    conferenceAlias,
    token,
    selfUuid,
    sessionCtxRef,
    isMonitorLive,
    onProbeStateChange,
    onMonitorStopped,
    subscribeLayoutParticipants,
    getLatestLayoutParticipants,
}: UseMcuLayoutProbeParams) {
    const [isSyncingLayout, setIsSyncingLayout] = useState(false);

    const isSyncingLayoutRef = useRef(false);
    const probePcRef = useRef<RTCPeerConnection | null>(null);
    const probeCallUuidRef = useRef<string | null>(null);
    const probePendingCandidatesRef = useRef<RemoteIceCandidate[]>([]);

    const handleProbeCandidate = useCallback(
        (payload: { call_uuid?: string; candidate: string; mid?: string }): boolean => {
            if (!probePcRef.current) return false;
            if (
                payload.call_uuid &&
                probeCallUuidRef.current &&
                payload.call_uuid !== probeCallUuidRef.current
            ) {
                return false;
            }
            const probePc = probePcRef.current;
            if (probePc.remoteDescription) {
                void probePc
                    .addIceCandidate(
                        new RTCIceCandidate({
                            candidate: payload.candidate,
                            sdpMid: payload.mid ?? '0',
                        })
                    )
                    .catch(() => undefined);
            } else {
                probePendingCandidatesRef.current.push({
                    candidate: payload.candidate,
                    sdpMid: payload.mid,
                });
            }
            return true;
        },
        []
    );

    const cleanupProbeOnUnload = useCallback(() => {
        const activeProbeCall = probeCallUuidRef.current;
        const ctx = sessionCtxRef.current;
        probeCallUuidRef.current = null;
        probePendingCandidatesRef.current = [];
        if (probePcRef.current) {
            probePcRef.current.onicecandidate = null;
            probePcRef.current.close();
            probePcRef.current = null;
        }
        if (activeProbeCall && ctx.token && ctx.selfUuid && ctx.nodeAddress && ctx.conferenceAlias) {
            void disconnectWebRtcCallSilently(ctx, activeProbeCall, true);
        }
    }, [sessionCtxRef]);

    /**
     * Đồng bộ vị trí slot thật từ Pexip MCU trong ~1 giây rồi TỰ NGẮT WebRTC ngay lập tức:
     * - Trả về mảng `layout.participants` chính xác 100% từ MCU và lưu xuống localStorage.
     * - Ngắt ngay cuộc gọi WebRTC sau khi nhận được event `layout` đầu tiên nên KHÔNG giữ thêm slot trong phòng.
     */
    const syncLayoutOnce = useCallback(async (): Promise<SyncMcuLayoutResult> => {
        if (!token || !selfUuid || !nodeAddress || !conferenceAlias) {
            return { ok: false, count: 0, message: 'Chưa kết nối phiên Pexip.' };
        }
        if (isSyncingLayoutRef.current) {
            return { ok: false, count: 0, message: 'Đang đồng bộ vị trí từ MCU...' };
        }
        if (isMonitorLive()) {
            return {
                ok: true,
                count: 0,
                message: 'Live Monitor đang bật — vị trí đang được đồng bộ trực tiếp từ MCU.',
            };
        }
        if (typeof RTCPeerConnection === 'undefined') {
            return { ok: false, count: 0, message: 'Trình duyệt không hỗ trợ WebRTC.' };
        }

        const creds: WebRtcSessionCredentials = { nodeAddress, conferenceAlias, token, selfUuid };
        isSyncingLayoutRef.current = true;
        setIsSyncingLayout(true);
        onProbeStateChange?.(true);

        let probePc: RTCPeerConnection | null = null;
        let probeCallUuid: string | null = null;
        let unsubscribe: (() => void) | null = null;
        let timeoutId = 0;

        try {
            // Tắt tiếng + tắt hình cho chính `selfUuid` SONG SONG lúc gom ICE (trước khi gọi POST /calls)
            // để giảm tối đa khả năng MCU đẩy phiên probe lên làm điểm cầu video trung gian.
            const preMutePromise = muteMonitorSelfMedia(creds);
            let resolveParticipants: ((uuids: string[]) => void) | null = null;
            const participantsPromise = new Promise<string[]>((resolve) => {
                resolveParticipants = resolve;
            });

            if (subscribeLayoutParticipants) {
                unsubscribe = subscribeLayoutParticipants((uuids) => {
                    if (uuids.length > 0 && resolveParticipants) {
                        const done = resolveParticipants;
                        resolveParticipants = null;
                        done(uuids);
                    }
                });
            }

            const queuedProbeCandidates: LocalIceCandidate[] = [];
            probePendingCandidatesRef.current = [];
            probePc = new RTCPeerConnection({ iceServers: [] });
            probePcRef.current = probePc;
            probePc.onicecandidate = (event) => {
                if (!event.candidate || !event.candidate.candidate) return;
                const cand: LocalIceCandidate = {
                    candidate: event.candidate.candidate,
                    mid: event.candidate.sdpMid ?? '0',
                };
                if (probeCallUuid) {
                    void sendWebRtcCandidateApi({
                        nodeAddress,
                        conferenceAlias,
                        token,
                        participantUuid: selfUuid,
                        callUuid: probeCallUuid,
                        candidate: cand.candidate,
                        mid: cand.mid,
                    }).catch(() => undefined);
                } else {
                    queuedProbeCandidates.push(cand);
                }
            };
            probePc.addTransceiver('audio', { direction: 'recvonly' });
            probePc.addTransceiver('video', { direction: 'recvonly' });

            const offer = await probePc.createOffer();
            await probePc.setLocalDescription(offer);

            await waitForIceCandidates(probePc, 350, 80);
            await preMutePromise;
            if (isMonitorLive()) {
                return { ok: true, count: 0, message: 'Live Monitor đang bật — bỏ qua probe tạm.' };
            }

            const localSdp = probePc.localDescription?.sdp || offer.sdp || '';
            const res = await createWebRtcCallApi({
                nodeAddress,
                conferenceAlias,
                token,
                participantUuid: selfUuid,
                sdp: localSdp,
            });

            if (!isPexipApiSuccess(res) || !res.data.result || typeof res.data.result !== 'object') {
                return {
                    ok: false,
                    count: 0,
                    message: `Không thể đồng bộ vị trí MCU (HTTP ${res.status}).`,
                };
            }

            const result = res.data.result as {
                call_uuid?: string;
                sdp?: string;
                simulated?: boolean;
            };
            if (!result.call_uuid) {
                return { ok: false, count: 0, message: 'Pexip không trả về call_uuid.' };
            }

            probeCallUuid = result.call_uuid;
            probeCallUuidRef.current = probeCallUuid;

            if (result.simulated) {
                const captured = getLatestLayoutParticipants?.() ?? [];
                return {
                    ok: true,
                    count: captured.length,
                    message:
                        captured.length > 0
                            ? `Đã đồng bộ chính xác vị trí ${captured.length} điểm cầu từ MCU mô phỏng.`
                            : 'Đã đồng bộ trạng thái sân khấu từ MCU mô phỏng.',
                };
            }

            if (!result.sdp) {
                return { ok: false, count: 0, message: 'Pexip không trả về SDP answer.' };
            }
            await probePc.setRemoteDescription({ type: 'answer', sdp: result.sdp });

            const pendingProbe = probePendingCandidatesRef.current;
            probePendingCandidatesRef.current = [];
            await flushRemoteIceCandidates(probePc, pendingProbe);
            flushLocalIceCandidates(creds, probeCallUuid, queuedProbeCandidates);

            await ackWebRtcCallApi({
                nodeAddress,
                conferenceAlias,
                token,
                participantUuid: selfUuid,
                callUuid: probeCallUuid,
            });

            const timeoutPromise = new Promise<string[]>((resolve) => {
                timeoutId = window.setTimeout(() => resolve([]), 3500);
            });
            const raced = await Promise.race([participantsPromise, timeoutPromise]);
            window.clearTimeout(timeoutId);
            timeoutId = 0;

            const captured =
                raced.length > 0 ? raced : (getLatestLayoutParticipants?.() ?? []);

            if (captured.length > 0) {
                return {
                    ok: true,
                    count: captured.length,
                    message: `Đã đồng bộ chính xác vị trí ${captured.length} điểm cầu từ MCU và tự ngắt WebRTC (không chiếm slot).`,
                };
            }
            return {
                ok: false,
                count: 0,
                message: 'MCU chưa trả về danh sách participants trong thời gian chờ (phòng trống hoặc chưa có luồng video).',
            };
        } catch (err: unknown) {
            return { ok: false, count: 0, message: `Lỗi đồng bộ vị trí MCU: ${getErrorMessage(err)}` };
        } finally {
            if (timeoutId) window.clearTimeout(timeoutId);
            unsubscribe?.();
            probePcRef.current = null;
            probeCallUuidRef.current = null;
            probePendingCandidatesRef.current = [];
            if (probePc) {
                probePc.onicecandidate = null;
                probePc.close();
            }
            if (probeCallUuid) {
                await disconnectWebRtcCallSilently(creds, probeCallUuid);
            }
            onProbeStateChange?.(false);
            if (!isMonitorLive()) onMonitorStopped?.();
            isSyncingLayoutRef.current = false;
            setIsSyncingLayout(false);
        }
    }, [
        conferenceAlias,
        getLatestLayoutParticipants,
        isMonitorLive,
        nodeAddress,
        onMonitorStopped,
        onProbeStateChange,
        selfUuid,
        subscribeLayoutParticipants,
        token,
    ]);

    return {
        isSyncingLayout,
        syncLayoutOnce,
        handleProbeCandidate,
        cleanupProbeOnUnload,
    };
}
