import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ackWebRtcCallApi, createWebRtcCallApi, sendWebRtcCandidateApi } from '@/services';
import type { ActivePresenterInfo } from '@/types/pexip';
import { getErrorMessage, isPexipApiSuccess } from '@/utils/formatters';
import {
    disconnectWebRtcCallSilently,
    flushLocalIceCandidates,
    flushRemoteIceCandidates,
    waitForIceCandidates,
    type LocalIceCandidate,
    type RemoteIceCandidate,
    type WebRtcSessionCredentials,
} from './webrtcHelpers';

export type PresentationStreamStatus = 'idle' | 'connecting' | 'live' | 'error';

/**
 * Pexip Client REST API v2 nhận diện luồng WebRTC trình chiếu qua thuộc tính SDP `a=content:slides`.
 * Theo chuẩn RFC 4566, dòng `a=` bắt buộc phải nằm SAU `m=`, `c=`, `b=` (chèn ngay trước dòng `a=` đầu tiên của khối `m=video`).
 */
function injectSlidesContentAttribute(sdp: string): string {
    if (/^a=content:slides\b/m.test(sdp)) return sdp;
    const videoIdx = sdp.search(/^m=video\b/m);
    if (videoIdx < 0) return sdp;
    const before = sdp.slice(0, videoIdx);
    const videoPart = sdp.slice(videoIdx);
    return before + videoPart.replace(/(^a=)/m, 'a=content:slides\r\n$1');
}

interface UsePresentationStreamParams {
    isActive: boolean;
    token: string;
    presenter: ActivePresenterInfo | null;
    sessionCtxRef: RefObject<WebRtcSessionCredentials>;
}

/**
 * Luồng WebRTC recvonly riêng cho kênh Trình chiếu (`a=content:slides`) — xem video 30fps
 * mượt mà và phóng to toàn màn hình độc lập với khung Giám sát chính.
 */
export function usePresentationStream({
    isActive,
    token,
    presenter,
    sessionCtxRef,
}: UsePresentationStreamParams) {
    const [presentationStatus, setPresentationStatus] = useState<PresentationStreamStatus>('idle');
    const [presentationError, setPresentationError] = useState<string | null>(null);
    const [presentationStream, setPresentationStream] = useState<MediaStream | null>(null);

    const pcRef = useRef<RTCPeerConnection | null>(null);
    const callUuidRef = useRef<string | null>(null);
    const pendingRemoteCandidatesRef = useRef<RemoteIceCandidate[]>([]);
    const attemptIdRef = useRef(0);
    const mountedRef = useRef(true);
    const manuallyStoppedRef = useRef(false);

    const cleanupLocalPc = useCallback(() => {
        if (pcRef.current) {
            pcRef.current.ontrack = null;
            pcRef.current.onicecandidate = null;
            pcRef.current.onconnectionstatechange = null;
            pcRef.current.close();
            pcRef.current = null;
        }
        pendingRemoteCandidatesRef.current = [];
        setPresentationStream(null);
    }, []);

    const stopPresentationStreamInternal = useCallback(async () => {
        attemptIdRef.current += 1;
        const activeCallUuid = callUuidRef.current;
        callUuidRef.current = null;
        cleanupLocalPc();
        setPresentationStatus('idle');
        setPresentationError(null);

        const ctx = sessionCtxRef.current;
        if (activeCallUuid && ctx.token && ctx.selfUuid && ctx.nodeAddress && ctx.conferenceAlias) {
            await disconnectWebRtcCallSilently(ctx, activeCallUuid);
        }
    }, [cleanupLocalPc, sessionCtxRef]);

    const stopPresentationStream = useCallback(async () => {
        manuallyStoppedRef.current = true;
        await stopPresentationStreamInternal();
    }, [stopPresentationStreamInternal]);

    const handlePresentationSignal = useCallback(
        (evtName: string, data: unknown): boolean => {
            if (!data || typeof data !== 'object') return false;

            if (evtName === 'call_disconnected') {
                const payload = data as { call_uuid?: string };
                if (payload.call_uuid && callUuidRef.current && payload.call_uuid === callUuidRef.current) {
                    callUuidRef.current = null;
                    cleanupLocalPc();
                    setPresentationStatus('idle');
                    setPresentationError(null);
                    return true;
                }
                return false;
            }

            if (evtName === 'new_candidate') {
                const payload = data as { call_uuid?: string; candidate?: string; mid?: string };
                if (
                    !payload.candidate ||
                    !payload.call_uuid ||
                    !callUuidRef.current ||
                    payload.call_uuid !== callUuidRef.current
                ) {
                    return false;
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
                return true;
            }

            return false;
        },
        [cleanupLocalPc]
    );

    const cleanupPresentationOnUnload = useCallback(() => {
        attemptIdRef.current += 1;
        const activeCallUuid = callUuidRef.current;
        const ctx = sessionCtxRef.current;
        if (activeCallUuid && ctx.token && ctx.selfUuid && ctx.nodeAddress && ctx.conferenceAlias) {
            callUuidRef.current = null;
            void disconnectWebRtcCallSilently(ctx, activeCallUuid, true);
        }
        cleanupLocalPc();
    }, [cleanupLocalPc, sessionCtxRef]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            cleanupPresentationOnUnload();
        };
    }, [cleanupPresentationOnUnload]);

    const startPresentationStream = useCallback(async () => {
        const ctx = sessionCtxRef.current;
        if (!ctx.token || !ctx.selfUuid || !ctx.nodeAddress || !ctx.conferenceAlias) return;
        manuallyStoppedRef.current = false;
        if (typeof RTCPeerConnection === 'undefined') {
            setPresentationStatus('error');
            setPresentationError('Trình duyệt không hỗ trợ WebRTC RTCPeerConnection.');
            return;
        }

        const creds: WebRtcSessionCredentials = { ...ctx };
        await stopPresentationStreamInternal();
        if (!mountedRef.current || manuallyStoppedRef.current) return;
        const attemptId = ++attemptIdRef.current;
        setPresentationStatus('connecting');
        setPresentationError(null);

        let createdCallUuid: string | null = null;
        let pc: RTCPeerConnection | null = null;

        try {
            pc = new RTCPeerConnection({ iceServers: [] });
            pcRef.current = pc;

            const mediaStream = new MediaStream();
            pc.ontrack = (event) => {
                if (attemptIdRef.current !== attemptId) return;
                if (event.streams[0]) {
                    setPresentationStream(event.streams[0]);
                } else {
                    mediaStream.addTrack(event.track);
                    setPresentationStream(new MediaStream(mediaStream.getTracks()));
                }
            };

            pc.onconnectionstatechange = () => {
                if (!pc || attemptIdRef.current !== attemptId) return;
                const state = pc.connectionState;
                if (state === 'connected') {
                    setPresentationStatus('live');
                    setPresentationError(null);
                } else if (state === 'failed' || state === 'disconnected') {
                    setPresentationError(`Luồng trình chiếu WebRTC: ${state}`);
                    setPresentationStatus('error');
                }
            };

            const queuedLocalCandidates: LocalIceCandidate[] = [];
            pc.onicecandidate = (event) => {
                if (!event.candidate || !event.candidate.candidate || attemptIdRef.current !== attemptId) {
                    return;
                }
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

            const rawLocalSdp = pc.localDescription?.sdp || offer.sdp || '';
            const localSdp = injectSlidesContentAttribute(rawLocalSdp);
            const res = await createWebRtcCallApi({
                nodeAddress: creds.nodeAddress,
                conferenceAlias: creds.conferenceAlias,
                token: creds.token,
                participantUuid: creds.selfUuid,
                sdp: localSdp,
            });

            if (!isPexipApiSuccess(res) || !res.data.result || typeof res.data.result !== 'object') {
                throw new Error(
                    `POST /calls (presentation) thất bại (HTTP ${res.status}): ${
                        res.isJson ? JSON.stringify(res.data) : res.data
                    }`
                );
            }

            const result = res.data.result as { call_uuid?: string; sdp?: string };
            if (!result.call_uuid || !result.sdp) {
                throw new Error('Pexip không trả về call_uuid hoặc SDP answer cho kênh trình chiếu.');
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

            if (pc.connectionState !== 'failed' && pc.connectionState !== 'disconnected') {
                setPresentationStatus('live');
                setPresentationError(null);
            }
        } catch (err: unknown) {
            if (createdCallUuid) {
                void disconnectWebRtcCallSilently(creds, createdCallUuid, !mountedRef.current);
            }
            if (attemptIdRef.current === attemptId) {
                cleanupLocalPc();
                callUuidRef.current = null;
                if (mountedRef.current) {
                    setPresentationStatus('error');
                    setPresentationError(getErrorMessage(err));
                }
            } else {
                pc?.close();
            }
        }
    }, [cleanupLocalPc, sessionCtxRef, stopPresentationStreamInternal]);

    const isConnected = Boolean(token);
    const presenterKey = presenter ? `${presenter.uri}|${presenter.name}` : '';

    // Chỉ tự động bật video 30fps khi tab đang mở (isActive), tự dừng khi ẩn tab hoặc kết thúc chia sẻ
    useEffect(() => {
        if (!isConnected || !presenterKey || !isActive) {
            if (!presenterKey) {
                manuallyStoppedRef.current = false;
            }
            if (pcRef.current || callUuidRef.current) {
                queueMicrotask(() => {
                    if (mountedRef.current) void stopPresentationStreamInternal();
                });
            }
            return;
        }
        if (!manuallyStoppedRef.current && !pcRef.current && !callUuidRef.current) {
            queueMicrotask(() => {
                if (mountedRef.current && !manuallyStoppedRef.current && !pcRef.current) {
                    void startPresentationStream();
                }
            });
        }
    }, [isActive, isConnected, presenterKey, startPresentationStream, stopPresentationStreamInternal]);

    return {
        presentationStatus,
        presentationError,
        presentationStream,
        startPresentationStream,
        stopPresentationStream,
        handlePresentationSignal,
        cleanupPresentationOnUnload,
    };
}
