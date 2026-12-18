import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ackWebRtcCallApi,
    createWebRtcCallApi,
    sendWebRtcCandidateApi,
} from '@/services';
import type { WebRtcSignalHandler } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    createSimulatedConferenceStream,
    type SimulatedLiveStreamHandle,
} from './webrtc/simulatedLiveStream';
import { useMcuLayoutProbe, type SyncMcuLayoutResult } from './webrtc/useMcuLayoutProbe';
import {
    disconnectWebRtcCallSilently,
    flushLocalIceCandidates,
    flushRemoteIceCandidates,
    muteMonitorSelfMedia,
    waitForIceCandidates,
    type LocalIceCandidate,
    type RemoteIceCandidate,
    type WebRtcSessionCredentials,
} from './webrtc/webrtcHelpers';

export type { SyncMcuLayoutResult };
export type LiveMonitorStatus = 'idle' | 'connecting' | 'live' | 'error';

/**
 * Ưu tiên codec H.264 để trình duyệt giải mã bằng GPU (hardware decode),
 * giảm giật/lag và tiết kiệm CPU khi giám sát video + trình chiếu.
 */
function preferH264Codec(transceiver: RTCRtpTransceiver): void {
    if (
        typeof RTCRtpReceiver === 'undefined' ||
        typeof RTCRtpReceiver.getCapabilities !== 'function' ||
        typeof transceiver.setCodecPreferences !== 'function'
    ) {
        return;
    }
    try {
        const caps = RTCRtpReceiver.getCapabilities('video');
        if (!caps || caps.codecs.length === 0) return;
        const h264 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/h264');
        if (h264.length === 0) return;
        const rest = caps.codecs.filter((c) => c.mimeType.toLowerCase() !== 'video/h264');
        transceiver.setCodecPreferences([...h264, ...rest]);
    } catch {
        // Bỏ qua nếu trình duyệt không cho phép thay đổi codec preferences
    }
}

/**
 * Pexip Client REST API v2 hỗ trợ 1 kết nối WebRTC Unified Plan gồm 3 phần media:
 * `m=audio` (âm thanh tổng), `m=video` #1 (camera chính), `m=video` #2 (`a=content:slides` trình chiếu).
 * Chèn `a=content:slides` ngay trước dòng `a=` đầu tiên của khối `m=video` thứ 2 (đúng chuẩn RFC 4566).
 */
function injectSecondVideoSlidesAttribute(sdp: string): string {
    const matches = Array.from(sdp.matchAll(/^m=video\b/gm));
    if (matches.length < 2) return sdp;
    const secondVideoIdx = matches[1].index;
    if (secondVideoIdx === undefined) return sdp;
    const before = sdp.slice(0, secondVideoIdx);
    const slidesSection = sdp.slice(secondVideoIdx);
    if (/^a=content:slides\b/m.test(slidesSection)) return sdp;
    return before + slidesSection.replace(/(^a=)/m, 'a=content:slides\r\n$1');
}

interface UsePexipLiveMonitorParams {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    selfUuid: string;
    registerWebRtcSignalHandler: (handler: WebRtcSignalHandler | null) => void;
    onMonitorStopped?: () => void;
    onProbeStateChange?: (active: boolean) => void;
    subscribeLayoutParticipants?: (listener: (uuids: string[]) => void) => () => void;
    getLatestLayoutParticipants?: () => string[];
}

export function usePexipLiveMonitor({
    nodeAddress,
    conferenceAlias,
    token,
    selfUuid,
    registerWebRtcSignalHandler,
    onMonitorStopped,
    onProbeStateChange,
    subscribeLayoutParticipants,
    getLatestLayoutParticipants,
}: UsePexipLiveMonitorParams) {
    const [status, setStatus] = useState<LiveMonitorStatus>('idle');
    const [error, setError] = useState<string | null>(null);
    const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
    const [presentationStream, setPresentationStream] = useState<MediaStream | null>(null);

    const pcRef = useRef<RTCPeerConnection | null>(null);
    const simStreamRef = useRef<SimulatedLiveStreamHandle | null>(null);
    const callUuidRef = useRef<string | null>(null);
    const statusRef = useRef<LiveMonitorStatus>('idle');
    const disconnectGraceTimerRef = useRef<number | null>(null);
    const pendingRemoteCandidatesRef = useRef<RemoteIceCandidate[]>([]);
    const sessionCtxRef = useRef<WebRtcSessionCredentials>({
        nodeAddress,
        conferenceAlias,
        token,
        selfUuid,
    });

    useEffect(() => {
        sessionCtxRef.current = { nodeAddress, conferenceAlias, token, selfUuid };
    }, [nodeAddress, conferenceAlias, token, selfUuid]);

    useEffect(() => {
        statusRef.current = status;
    }, [status]);

    const attemptIdRef = useRef(0);
    const mountedRef = useRef(true);

    const isMonitorLive = useCallback(
        () =>
            Boolean(callUuidRef.current) ||
            statusRef.current === 'live' ||
            statusRef.current === 'connecting',
        []
    );

    const { isSyncingLayout, syncLayoutOnce, handleProbeCandidate, cleanupProbeOnUnload } =
        useMcuLayoutProbe({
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
        });

    const cleanupLocalPc = useCallback(() => {
        if (disconnectGraceTimerRef.current !== null) {
            window.clearTimeout(disconnectGraceTimerRef.current);
            disconnectGraceTimerRef.current = null;
        }
        if (pcRef.current) {
            pcRef.current.ontrack = null;
            pcRef.current.onicecandidate = null;
            pcRef.current.onconnectionstatechange = null;
            pcRef.current.close();
            pcRef.current = null;
        }
        if (simStreamRef.current) {
            simStreamRef.current.stop();
            simStreamRef.current = null;
        }
        pendingRemoteCandidatesRef.current = [];
        setRemoteStream(null);
        setPresentationStream(null);
    }, []);

    const stopMonitor = useCallback(async () => {
        attemptIdRef.current += 1;
        const activeCallUuid = callUuidRef.current;
        callUuidRef.current = null;
        cleanupLocalPc();
        onMonitorStopped?.();
        setStatus('idle');
        setError(null);

        const ctx = sessionCtxRef.current;
        if (activeCallUuid && ctx.token && ctx.selfUuid && ctx.nodeAddress && ctx.conferenceAlias) {
            await disconnectWebRtcCallSilently(ctx, activeCallUuid);
        }
    }, [cleanupLocalPc, onMonitorStopped]);

    useEffect(() => {
        const handler: WebRtcSignalHandler = (evtName, data) => {
            if (evtName === 'call_disconnected') {
                const payload = data as { call_uuid?: string } | null;
                if (
                    callUuidRef.current &&
                    (!payload?.call_uuid || payload.call_uuid === callUuidRef.current)
                ) {
                    callUuidRef.current = null;
                    cleanupLocalPc();
                    onMonitorStopped?.();
                    setStatus('idle');
                    setError(null);
                }
                return;
            }

            if (evtName === 'new_candidate' && data && typeof data === 'object') {
                const payload = data as { call_uuid?: string; candidate?: string; mid?: string };
                if (!payload.candidate) return;

                if (
                    handleProbeCandidate({
                        call_uuid: payload.call_uuid,
                        candidate: payload.candidate,
                        mid: payload.mid,
                    })
                ) {
                    return;
                }

                if (
                    payload.call_uuid &&
                    callUuidRef.current &&
                    payload.call_uuid !== callUuidRef.current
                ) {
                    return;
                }
                const pc = pcRef.current;
                if (pc && pc.remoteDescription) {
                    void pc
                        .addIceCandidate(
                            new RTCIceCandidate({
                                candidate: payload.candidate,
                                sdpMid: payload.mid ?? '0',
                            })
                        )
                        .catch(() => undefined);
                } else {
                    pendingRemoteCandidatesRef.current.push({
                        candidate: payload.candidate,
                        sdpMid: payload.mid,
                    });
                }
            }
        };

        registerWebRtcSignalHandler(handler);
        return () => registerWebRtcSignalHandler(null);
    }, [
        cleanupLocalPc,
        handleProbeCandidate,
        onMonitorStopped,
        registerWebRtcSignalHandler,
    ]);

    useEffect(() => {
        if (!token && (pcRef.current || callUuidRef.current)) {
            callUuidRef.current = null;
            cleanupLocalPc();
            queueMicrotask(() => {
                setStatus('idle');
                setError(null);
            });
        }
    }, [cleanupLocalPc, token]);

    useEffect(() => {
        mountedRef.current = true;
        const handleUnload = () => {
            attemptIdRef.current += 1;
            const activeCallUuid = callUuidRef.current;
            const ctx = sessionCtxRef.current;
            if (activeCallUuid && ctx.token && ctx.selfUuid && ctx.nodeAddress && ctx.conferenceAlias) {
                callUuidRef.current = null;
                void disconnectWebRtcCallSilently(ctx, activeCallUuid, true);
            }
            cleanupLocalPc();
            cleanupProbeOnUnload();
        };

        window.addEventListener('pagehide', handleUnload);
        window.addEventListener('beforeunload', handleUnload);
        return () => {
            mountedRef.current = false;
            window.removeEventListener('pagehide', handleUnload);
            window.removeEventListener('beforeunload', handleUnload);
            handleUnload();
        };
    }, [cleanupLocalPc, cleanupProbeOnUnload]);

    const startMonitor = useCallback(async () => {
        const ctx = sessionCtxRef.current;
        if (!ctx.token || !ctx.selfUuid || !ctx.nodeAddress || !ctx.conferenceAlias) return;
        if (typeof RTCPeerConnection === 'undefined') {
            setStatus('error');
            setError('Trình duyệt không hỗ trợ WebRTC RTCPeerConnection.');
            return;
        }

        const creds: WebRtcSessionCredentials = { ...ctx };
        cleanupProbeOnUnload();
        await stopMonitor();
        const attemptId = ++attemptIdRef.current;
        if (!mountedRef.current) return;
        setStatus('connecting');
        setError(null);

        let createdCallUuid: string | null = null;
        let pc: RTCPeerConnection | null = null;

        try {
            pc = new RTCPeerConnection({ iceServers: [] });
            pcRef.current = pc;

            // 1 kết nối WebRTC Unified Plan BUNDLE duy nhất gồm 3 luồng:
            // audio (âm thanh tổng), video #1 (camera chính), video #2 (trình chiếu a=content:slides)
            pc.addTransceiver('audio', { direction: 'recvonly' });
            const mainVideoTransceiver = pc.addTransceiver('video', { direction: 'recvonly' });
            const slidesVideoTransceiver = pc.addTransceiver('video', { direction: 'recvonly' });
            preferH264Codec(mainVideoTransceiver);
            preferH264Codec(slidesVideoTransceiver);

            let audioTrack: MediaStreamTrack | null = null;
            let mainVideoTrack: MediaStreamTrack | null = null;
            let slidesVideoTrack: MediaStreamTrack | null = null;

            const syncStreams = () => {
                if (attemptIdRef.current !== attemptId) return;
                const mainTracks: MediaStreamTrack[] = [];
                if (audioTrack) mainTracks.push(audioTrack);
                if (mainVideoTrack) mainTracks.push(mainVideoTrack);
                setRemoteStream(mainTracks.length > 0 ? new MediaStream(mainTracks) : null);

                const slidesTracks: MediaStreamTrack[] = [];
                if (audioTrack) slidesTracks.push(audioTrack);
                if (slidesVideoTrack) slidesTracks.push(slidesVideoTrack);
                setPresentationStream(slidesVideoTrack ? new MediaStream(slidesTracks) : null);
            };

            pc.ontrack = (event) => {
                if (attemptIdRef.current !== attemptId) return;
                if (event.track.kind === 'audio') {
                    audioTrack = event.track;
                } else if (event.transceiver === slidesVideoTransceiver) {
                    slidesVideoTrack = event.track;
                } else if (event.transceiver === mainVideoTransceiver || !mainVideoTrack) {
                    mainVideoTrack = event.track;
                } else {
                    slidesVideoTrack = event.track;
                }
                syncStreams();
            };

            pc.onconnectionstatechange = () => {
                if (!pc || attemptIdRef.current !== attemptId) return;
                const state = pc.connectionState;
                if (state === 'connected') {
                    if (disconnectGraceTimerRef.current !== null) {
                        window.clearTimeout(disconnectGraceTimerRef.current);
                        disconnectGraceTimerRef.current = null;
                    }
                    setStatus('live');
                    setError(null);
                } else if (state === 'failed') {
                    if (disconnectGraceTimerRef.current !== null) {
                        window.clearTimeout(disconnectGraceTimerRef.current);
                        disconnectGraceTimerRef.current = null;
                    }
                    setError(`Kết nối WebRTC chuyển sang trạng thái: ${state}`);
                    setStatus('error');
                } else if (state === 'disconnected') {
                    if (disconnectGraceTimerRef.current !== null) return;
                    disconnectGraceTimerRef.current = window.setTimeout(() => {
                        disconnectGraceTimerRef.current = null;
                        if (pc && attemptIdRef.current === attemptId && pc.connectionState === 'disconnected') {
                            setError('Kết nối WebRTC bị gián đoạn quá 2.5 giây');
                            setStatus('error');
                        }
                    }, 2500);
                }
            };

            const queuedLocalCandidates: LocalIceCandidate[] = [];
            pc.onicecandidate = (event) => {
                if (!event.candidate || !event.candidate.candidate || attemptIdRef.current !== attemptId) return;
                const cand: LocalIceCandidate = {
                    candidate: event.candidate.candidate,
                    mid: event.candidate.sdpMid ?? '0',
                };
                if (callUuidRef.current) {
                    void sendWebRtcCandidateApi({
                        nodeAddress: creds.nodeAddress,
                        conferenceAlias: creds.conferenceAlias,
                        token: creds.token,
                        participantUuid: creds.selfUuid,
                        callUuid: callUuidRef.current,
                        candidate: cand.candidate,
                        mid: cand.mid,
                    }).catch(() => undefined);
                } else {
                    queuedLocalCandidates.push(cand);
                }
            };

            const offer = await pc.createOffer();
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                pc.close();
                return;
            }
            await pc.setLocalDescription(offer);

            await waitForIceCandidates(pc, 700, 120);
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                pc.close();
                return;
            }

            const rawLocalSdp = pc.localDescription?.sdp || offer.sdp || '';
            const localSdp = injectSecondVideoSlidesAttribute(rawLocalSdp);
            const res = await createWebRtcCallApi({
                nodeAddress: creds.nodeAddress,
                conferenceAlias: creds.conferenceAlias,
                token: creds.token,
                participantUuid: creds.selfUuid,
                sdp: localSdp,
            });

            if (!isPexipApiSuccess(res) || !res.data.result || typeof res.data.result !== 'object') {
                throw new Error(
                    `POST /calls thất bại (HTTP ${res.status}): ${
                        res.isJson ? JSON.stringify(res.data) : res.data
                    }`
                );
            }

            const result = res.data.result as {
                call_uuid?: string;
                sdp?: string;
                simulated?: boolean;
            };
            if (!result.call_uuid) {
                throw new Error('Pexip không trả về call_uuid.');
            }

            createdCallUuid = result.call_uuid;
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
                pc.close();
                return;
            }

            if (result.simulated) {
                pc.ontrack = null;
                pc.onicecandidate = null;
                pc.onconnectionstatechange = null;
                pc.close();
                pcRef.current = null;
                callUuidRef.current = createdCallUuid;
                const sim = createSimulatedConferenceStream({
                    conferenceAlias: creds.conferenceAlias,
                });
                simStreamRef.current = sim;
                setRemoteStream(sim.stream);
                setPresentationStream(null);
                setStatus('live');
                setError(null);
                return;
            }

            if (!result.sdp) {
                throw new Error('Pexip không trả về SDP answer.');
            }

            callUuidRef.current = createdCallUuid;
            await pc.setRemoteDescription({ type: 'answer', sdp: result.sdp });
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                callUuidRef.current = null;
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
                pc.close();
                return;
            }

            const pendingRemote = pendingRemoteCandidatesRef.current;
            pendingRemoteCandidatesRef.current = [];
            await flushRemoteIceCandidates(pc, pendingRemote);
            flushLocalIceCandidates(creds, createdCallUuid, queuedLocalCandidates);

            await ackWebRtcCallApi({
                nodeAddress: creds.nodeAddress,
                conferenceAlias: creds.conferenceAlias,
                token: creds.token,
                participantUuid: creds.selfUuid,
                callUuid: createdCallUuid,
            });
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                callUuidRef.current = null;
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
                pc.close();
                return;
            }

            void muteMonitorSelfMedia(creds);

            if (pc.connectionState !== 'failed' && pc.connectionState !== 'disconnected') {
                setStatus('live');
            }
        } catch (err: unknown) {
            if (createdCallUuid) {
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
            }
            if (attemptIdRef.current === attemptId) {
                cleanupLocalPc();
                callUuidRef.current = null;
                if (mountedRef.current) {
                    setStatus('error');
                    setError(getErrorMessage(err));
                }
            } else {
                pc?.close();
            }
        }
    }, [cleanupLocalPc, cleanupProbeOnUnload, stopMonitor]);

    return useMemo(
        () => ({
            status,
            error,
            remoteStream,
            presentationStream,
            isSyncingLayout,
            startMonitor,
            stopMonitor,
            stopAllMedia: stopMonitor,
            syncLayoutOnce,
        }),
        [
            error,
            isSyncingLayout,
            presentationStream,
            remoteStream,
            startMonitor,
            status,
            stopMonitor,
            syncLayoutOnce,
        ]
    );
}
