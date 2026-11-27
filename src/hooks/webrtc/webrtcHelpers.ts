import {
    disconnectWebRtcCallApi,
    sendRawPexipRequest,
    sendWebRtcCandidateApi,
} from '@/services';

export interface RemoteIceCandidate {
    candidate: string;
    sdpMid?: string;
}

export interface LocalIceCandidate {
    candidate: string;
    mid: string;
}

export interface WebRtcSessionCredentials {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    selfUuid: string;
}

/**
 * Chờ gom ICE host candidate nhanh trên LAN:
 * - Nếu đã `complete` -> trả về ngay lập tức.
 * - Khi có candidate đầu tiên -> chờ thêm `settleAfterFirstMs` (~100ms) để gom nốt các candidate cùng đợt rồi gửi SDP ngay
 *   (các candidate đến muộn hơn vẫn gửi trickle qua `onicecandidate`).
 * - Giữ `maxWaitMs` làm giới hạn an toàn nếu chưa nhận được candidate nào.
 */
export function waitForIceCandidates(
    pc: RTCPeerConnection,
    maxWaitMs: number,
    settleAfterFirstMs = 100
): Promise<void> {
    return new Promise<void>((resolve) => {
        if (pc.iceGatheringState === 'complete') {
            resolve();
            return;
        }
        let settled = false;
        let settleTimer: number | null = null;

        const finish = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(maxTimer);
            if (settleTimer !== null) window.clearTimeout(settleTimer);
            pc.removeEventListener('icegatheringstatechange', onGathering);
            pc.removeEventListener('icecandidate', onCandidate);
            resolve();
        };

        const onGathering = () => {
            if (pc.iceGatheringState === 'complete') finish();
        };

        const onCandidate = (event: RTCPeerConnectionIceEvent) => {
            if (!event.candidate) {
                finish();
                return;
            }
            if (settleTimer === null && event.candidate.candidate) {
                settleTimer = window.setTimeout(finish, settleAfterFirstMs);
            }
        };

        const maxTimer = window.setTimeout(finish, maxWaitMs);
        pc.addEventListener('icegatheringstatechange', onGathering);
        pc.addEventListener('icecandidate', onCandidate);
    });
}

export async function muteMonitorSelfMedia(creds: WebRtcSessionCredentials): Promise<void> {
    const encoded = encodeURIComponent(creds.selfUuid);
    await Promise.all([
        sendRawPexipRequest({
            nodeAddress: creds.nodeAddress,
            conferenceAlias: creds.conferenceAlias,
            token: creds.token,
            method: 'POST',
            path: `participants/${encoded}/mute`,
            body: '{}',
        }).catch(() => undefined),
        sendRawPexipRequest({
            nodeAddress: creds.nodeAddress,
            conferenceAlias: creds.conferenceAlias,
            token: creds.token,
            method: 'POST',
            path: `participants/${encoded}/video_muted`,
            body: '{}',
        }).catch(() => undefined),
    ]);
}

export async function flushRemoteIceCandidates(
    pc: RTCPeerConnection,
    candidates: RemoteIceCandidate[]
): Promise<void> {
    if (candidates.length === 0) return;
    await Promise.all(
        candidates.map((rc) =>
            pc
                .addIceCandidate(
                    new RTCIceCandidate({ candidate: rc.candidate, sdpMid: rc.sdpMid ?? '0' })
                )
                .catch(() => undefined)
        )
    );
}

export function flushLocalIceCandidates(
    creds: WebRtcSessionCredentials,
    callUuid: string,
    candidates: LocalIceCandidate[]
): void {
    for (const lc of candidates) {
        void sendWebRtcCandidateApi({
            nodeAddress: creds.nodeAddress,
            conferenceAlias: creds.conferenceAlias,
            token: creds.token,
            participantUuid: creds.selfUuid,
            callUuid,
            candidate: lc.candidate,
            mid: lc.mid,
        }).catch(() => undefined);
    }
}

export function disconnectWebRtcCallSilently(
    creds: WebRtcSessionCredentials,
    callUuid: string,
    keepalive = false
): Promise<unknown> {
    return disconnectWebRtcCallApi({
        nodeAddress: creds.nodeAddress,
        conferenceAlias: creds.conferenceAlias,
        token: creds.token,
        participantUuid: creds.selfUuid,
        callUuid,
        keepalive,
    }).catch(() => undefined);
}
