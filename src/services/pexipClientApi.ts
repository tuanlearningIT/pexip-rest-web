import { PEXIP_OPS_CALL_TAG } from '@contracts/constants';
import { ENV_CONFIG } from '../config/env';
import type { RefreshTokenResult, TokenApiResult } from '../types/pexip';
import { safeTrim } from '../utils/formatters';
import { buildConferenceBaseUrl, safeParseJsonRecord } from './pexipTransport';

export async function requestTokenApi(
    nodeAddress: string,
    conferenceAlias: string,
    displayName: string,
    pin?: string,
    fallbackNodes: readonly string[] = ENV_CONFIG.fallbackNodes
): Promise<TokenApiResult> {
    const candidateNodes = Array.from(
        new Set([nodeAddress, ...fallbackNodes].map((n) => safeTrim(n)).filter(Boolean))
    );

    let lastResult: TokenApiResult | null = null;
    let lastError: Error | null = null;
    const attempts: Array<{ node: string; status: number; detail: unknown }> = [];

    for (const node of candidateNodes) {
        const baseUrl = buildConferenceBaseUrl(node, conferenceAlias);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const cleanPin = safeTrim(pin);
        if (cleanPin && cleanPin.toLowerCase() !== 'none') {
            headers['pin'] = cleanPin;
        }

        try {
            const res = await fetch(`${baseUrl}/request_token`, {
                method: 'POST',
                headers,
                signal: AbortSignal.timeout(15_000),
                body: JSON.stringify({
                    display_name: safeTrim(displayName),
                    call_tag: PEXIP_OPS_CALL_TAG,
                }),
            });

            const parsed = await safeParseJsonRecord(res);
            const json: Record<string, unknown> = parsed ?? {
                status: 'failed',
                result: `HTTP ${res.status} (không phải JSON)`,
            };
            lastResult = { ok: res.ok, status: res.status, json, node };

            if (res.ok && json.status === 'success') {
                return lastResult;
            }
            attempts.push({
                node,
                status: res.status,
                detail: json.hint ?? json.message ?? json.result ?? json,
            });
        } catch (err) {
            const errorObj = err instanceof Error ? err : new Error(String(err));
            lastError = errorObj;
            attempts.push({ node, status: 0, detail: errorObj.message });
        }
    }

    if (lastResult) {
        return {
            ...lastResult,
            json: { ...lastResult.json, attempts },
        };
    }
    throw lastError ?? new Error(`Không kết nối được tới alias ${conferenceAlias}`);
}

export async function refreshTokenApi(
    nodeAddress: string,
    conferenceAlias: string,
    token: string
): Promise<RefreshTokenResult> {
    const baseUrl = buildConferenceBaseUrl(nodeAddress, conferenceAlias);
    const res = await fetch(`${baseUrl}/refresh_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        signal: AbortSignal.timeout(12_000),
        body: '{}',
    });

    const json = await safeParseJsonRecord(res);
    const resultVal = json?.result;
    const resultObj =
        resultVal && typeof resultVal === 'object'
            ? (resultVal as { token?: string; expires?: string })
            : undefined;
    const reason =
        typeof resultVal === 'string' ? resultVal : !res.ok ? `HTTP ${res.status}` : undefined;

    return {
        ok: res.ok && json?.status === 'success' && Boolean(resultObj?.token),
        status: res.status,
        token: resultObj?.token,
        expires: resultObj?.expires,
        reason,
    };
}

export async function releaseTokenApi(
    nodeAddress: string,
    conferenceAlias: string,
    token: string,
    keepalive = false
): Promise<void> {
    const baseUrl = buildConferenceBaseUrl(nodeAddress, conferenceAlias);
    await fetch(`${baseUrl}/release_token`, {
        method: 'POST',
        headers: { token },
        keepalive,
    }).catch(() => undefined);
}

export interface PersonalLayoutTransform {
    layout: string;
    enable_overlay_text?: boolean;
    enable_active_speaker_indication?: boolean;
    pinning_config?: string;
    dynamic_pinning_config?: {
        name: string;
        slots: Array<{ layout_groups: string[]; show_reserved: boolean }>;
        backfill: boolean;
        remove_self: boolean;
    };
}

/**
 * Chuỗi 3 bước chuẩn Pexip Infinity v42.a cho bố cục riêng từng điểm cầu (Personal Layout):
 * 1) POST /video_mixes/create { mix_name: "main.!<uuid>" }
 * 2) POST /video_mixes/<mix_name>/configure { transform_layout: { ... } }
 * 3) POST /video_mixes/<mix_name>/delete (khi đặt lại về bố cục chung của phòng)
 */
export async function applyPersonalVideoMixApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
    transformLayout: PersonalLayoutTransform;
}): Promise<{ ok: boolean; message?: string }> {
    const { nodeAddress, conferenceAlias, token, participantUuid, transformLayout } = params;
    const baseUrl = buildConferenceBaseUrl(nodeAddress, conferenceAlias);
    const mixName = `main.!${safeTrim(participantUuid).toLowerCase()}`;
    const headers = { 'Content-Type': 'application/json', token };

    const createRes = await fetch(`${baseUrl}/video_mixes/create`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ mix_name: mixName }),
    });
    if (!createRes.ok) {
        const parsed = await safeParseJsonRecord(createRes);
        const rawMsg = safeTrim(parsed?.result);
        const alreadyExists = /already\s+exists|duplicate/i.test(rawMsg);
        if (!alreadyExists) {
            if (/invalid\s+participant/i.test(rawMsg)) {
                return {
                    ok: false,
                    message:
                        'Invalid participant — Pexip MCU từ chối tạo bố cục riêng cho điểm cầu này. Nguyên nhân: chính sách Local/External Policy trên Pexip chưa bật can_receive_personal_mix=true cho điểm cầu (mặc định tắt với SIP/H.323 hoặc khách), hoặc điểm cầu chưa kết nối media video.',
                };
            }
            return {
                ok: false,
                message: rawMsg || `Tạo video_mix thất bại (HTTP ${createRes.status})`,
            };
        }
    }

    const cfgRes = await fetch(`${baseUrl}/video_mixes/${encodeURIComponent(mixName)}/configure`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ transform_layout: transformLayout }),
    });
    const parsedCfg = await safeParseJsonRecord(cfgRes);
    if (!cfgRes.ok || parsedCfg?.status !== 'success') {
        return {
            ok: false,
            message: String(parsedCfg?.result ?? `Cấu hình video_mix thất bại (HTTP ${cfgRes.status})`),
        };
    }
    return { ok: true };
}

export async function deletePersonalVideoMixApi(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token: string;
    participantUuid: string;
}): Promise<{ ok: boolean; message?: string }> {
    const { nodeAddress, conferenceAlias, token, participantUuid } = params;
    const baseUrl = buildConferenceBaseUrl(nodeAddress, conferenceAlias);
    const mixName = `main.!${participantUuid.toLowerCase()}`;
    const res = await fetch(`${baseUrl}/video_mixes/${encodeURIComponent(mixName)}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', token },
        body: '{}',
    });
    const parsed = await safeParseJsonRecord(res);
    if (!res.ok) {
        return {
            ok: false,
            message: String(parsed?.result ?? `Xóa video_mix thất bại (HTTP ${res.status})`),
        };
    }
    return { ok: true };
}

