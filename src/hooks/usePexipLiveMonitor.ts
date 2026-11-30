import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ackWebRtcCallApi,
    createWebRtcCallApi,
    sendWebRtcCandidateApi,
} from '@/services';
import type { ActivePresenterInfo, WebRtcSignalHandler } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import { useMcuLayoutProbe, type SyncMcuLayoutResult } from './webrtc/useMcuLayoutProbe';
import {
    usePresentationStream,
    type PresentationStreamStatus,
} from './webrtc/usePresentationStream';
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

export type { PresentationStreamStatus, SyncMcuLayoutResult };
export type LiveMonitorStatus = 'idle' | 'connecting' | 'live' | 'error';

interface UsePexipLiveMonitorParams {
    isActive: boolean;
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    selfUuid: string;
    presenter: ActivePresenterInfo | null;
    registerWebRtcSignalHandler: (handler: WebRtcSignalHandler | null) => void;
    onMonitorStopped?: () => void;
    onProbeStateChange?: (active: boolean) => void;
    subscribeLayoutParticipants?: (listener: (uuids: string[]) => void) => () => void;
    getLatestLayoutParticipants?: () => string[];
}

export function usePexipLiveMonitor({
    isActive,
    nodeAddress,
    conferenceAlias,
    token,
    selfUuid,
    presenter,
    registerWebRtcSignalHandler,
    onMonitorStopped,
    onProbeStateChange,
    subscribeLayoutParticipants,
    getLatestLayoutParticipants,
}: UsePexipLiveMonitorParams) {
    const [status, setStatus] = useState<LiveMonitorStatus>('idle');
    const [error, setError] = useState<string | null>(null);
    const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

    const pcRef = useRef<RTCPeerConnection | null>(null);
    const callUuidRef = useRef<string | null>(null);
    const statusRef = useRef<LiveMonitorStatus>('idle');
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

    const {
        presentationStatus,
        presentationError,
        presentationStream,
        startPresentationStream,
        stopPresentationStream,
        handlePresentationSignal,
        cleanupPresentationOnUnload,
    } = usePresentationStream({
        isActive,
        token,
        presenter,
        sessionCtxRef,
    });

    const cleanupLocalPc = useCallback(() => {
        if (pcRef.current) {
            pcRef.current.ontrack = null;
            pcRef.current.onicecandidate = null;
            pcRef.current.onconnectionstatechange = null;
            pcRef.current.close();
            pcRef.current = null;
        }
        pendingRemoteCandidatesRef.current = [];
        setRemoteStream(null);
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

    const stopAllMedia = useCallback(async () => {
        await Promise.all([stopMonitor(), stopPresentationStream()]);
    }, [stopMonitor, stopPresentationStream]);

    useEffect(() => {
        const handler: WebRtcSignalHandler = (evtName, data) => {
            if (handlePresentationSignal(evtName, data)) {
                return;
            }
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
        handlePresentationSignal,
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
            cleanupPresentationOnUnload();
        };

        window.addEventListener('pagehide', handleUnload);
        window.addEventListener('beforeunload', handleUnload);
        return () => {
            mountedRef.current = false;
            window.removeEventListener('pagehide', handleUnload);
            window.removeEventListener('beforeunload', handleUnload);
            handleUnload();
        };
    }, [cleanupLocalPc, cleanupPresentationOnUnload, cleanupProbeOnUnload]);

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

            const mediaStream = new MediaStream();
            pc.ontrack = (event) => {
                if (attemptIdRef.current !== attemptId) return;
                if (event.streams[0]) {
                    setRemoteStream(event.streams[0]);
                } else {
                    mediaStream.addTrack(event.track);
                    setRemoteStream(new MediaStream(mediaStream.getTracks()));
                }
            };

            pc.onconnectionstatechange = () => {
                if (!pc || attemptIdRef.current !== attemptId) return;
                const state = pc.connectionState;
                if (state === 'connected') {
                    setStatus('live');
                    setError(null);
                } else if (state === 'failed' || state === 'disconnected') {
                    setError(`Kết nối WebRTC chuyển sang trạng thái: ${state}`);
                    setStatus('error');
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

            pc.addTransceiver('audio', { direction: 'recvonly' });
            pc.addTransceiver('video', { direction: 'recvonly' });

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

            const localSdp = pc.localDescription?.sdp || offer.sdp || '';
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

            const result = res.data.result as { call_uuid?: string; sdp?: string };
            if (!result.call_uuid || !result.sdp) {
                throw new Error('Pexip không trả về call_uuid hoặc SDP answer.');
            }

            createdCallUuid = result.call_uuid;
            if (!mountedRef.current || attemptIdRef.current !== attemptId) {
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
                pc.close();
                return;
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
            presentationStatus,
            presentationError,
            isSyncingLayout,
            startMonitor,
            stopMonitor,
            stopAllMedia,
            startPresentationStream,
            stopPresentationStream,
            syncLayoutOnce,
        }),
        [
            error,
            isSyncingLayout,
            presentationError,
            presentationStatus,
            presentationStream,
            remoteStream,
            startMonitor,
            startPresentationStream,
            status,
            stopAllMedia,
            stopMonitor,
            stopPresentationStream,
            syncLayoutOnce,
        ]
    );
}
