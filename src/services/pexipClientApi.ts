import { PEXIP_OPS_CALL_TAG } from '@contracts/constants';
import { ENV_CONFIG } from '../config/env';
import type { RefreshTokenResult, TokenApiResult } from '../types/pexip';
import { buildConferenceBaseUrl, safeParseJsonRecord } from './pexipTransport';

export async function requestTokenApi(
    nodeAddress: string,
    conferenceAlias: string,
    displayName: string,
    pin?: string,
    fallbackNodes: readonly string[] = ENV_CONFIG.fallbackNodes
): Promise<TokenApiResult> {
    const candidateNodes = Array.from(
        new Set([nodeAddress, ...fallbackNodes].map((n) => n.trim()).filter(Boolean))
    );

    let lastResult: TokenApiResult | null = null;
    let lastError: Error | null = null;
    const attempts: Array<{ node: string; status: number; detail: unknown }> = [];

    for (const node of candidateNodes) {
        const baseUrl = buildConferenceBaseUrl(node, conferenceAlias);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (pin && pin.trim() && pin.trim().toLowerCase() !== 'none') {
            headers['pin'] = pin.trim();
        }

        try {
            const res = await fetch(`${baseUrl}/request_token`, {
                method: 'POST',
                headers,
                signal: AbortSignal.timeout(15_000),
                body: JSON.stringify({
                    display_name: displayName.trim(),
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
