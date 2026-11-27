import type { RawPexipResponse } from '../types/pexip';
import { sendRawPexipRequest } from './pexipTransport';

export async function createWebRtcCallApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
    sdp: string;
}): Promise<RawPexipResponse> {
    return sendRawPexipRequest({
        nodeAddress: params.nodeAddress,
        conferenceAlias: params.conferenceAlias,
        token: params.token,
        method: 'POST',
        path: `participants/${encodeURIComponent(params.participantUuid)}/calls`,
        body: JSON.stringify({ call_type: 'WEBRTC', sdp: params.sdp }),
    });
}

export async function ackWebRtcCallApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
    callUuid: string;
}): Promise<RawPexipResponse> {
    return sendRawPexipRequest({
        nodeAddress: params.nodeAddress,
        conferenceAlias: params.conferenceAlias,
        token: params.token,
        method: 'POST',
        path: `participants/${encodeURIComponent(params.participantUuid)}/calls/${encodeURIComponent(params.callUuid)}/ack`,
        body: '{}',
    });
}

export async function sendWebRtcCandidateApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
    callUuid: string;
    candidate: string;
    mid: string;
}): Promise<RawPexipResponse> {
    return sendRawPexipRequest({
        nodeAddress: params.nodeAddress,
        conferenceAlias: params.conferenceAlias,
        token: params.token,
        method: 'POST',
        path: `participants/${encodeURIComponent(params.participantUuid)}/calls/${encodeURIComponent(params.callUuid)}/new_candidate`,
        body: JSON.stringify({ candidate: params.candidate, mid: params.mid }),
    });
}

export async function disconnectWebRtcCallApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
    callUuid: string;
    keepalive?: boolean;
}): Promise<RawPexipResponse> {
    return sendRawPexipRequest({
        nodeAddress: params.nodeAddress,
        conferenceAlias: params.conferenceAlias,
        token: params.token,
        method: 'POST',
        path: `participants/${encodeURIComponent(params.participantUuid)}/calls/${encodeURIComponent(params.callUuid)}/disconnect`,
        body: '{}',
        keepalive: params.keepalive,
    });
}
