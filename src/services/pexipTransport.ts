import type { HttpMethod, RawPexipResponse } from '../types/pexip';
import { safeTrim } from '../utils/formatters';

let useBackendProxy = !(import.meta as { env?: { DEV?: boolean } }).env?.DEV;

/**
 * Chuyển đổi đường dẫn proxy:
 * - Khi backend server/ đang chạy (cả Dev lẫn Production): đi qua `/api/pexip-proxy/:node`
 *   (có Auth/RBAC, Audit Log tự động, TLSv1.2/curl Windows fallback, và Streaming SSE).
 * - Khi chạy Vite standalone không bật server/: tự lùi về `/pexip-proxy/:node` của Vite dev middleware.
 */
export function setUseBackendProxy(enabled: boolean): void {
    useBackendProxy = enabled;
}

export const buildPexipOrigin = (nodeAddress: string): string => {
    const cleanNode = safeTrim(nodeAddress);
    if (useBackendProxy) {
        return `/api/pexip-proxy/${encodeURIComponent(cleanNode)}`;
    }
    if (import.meta.env.DEV) {
        return `/pexip-proxy/${encodeURIComponent(cleanNode)}`;
    }
    return `/api/pexip-proxy/${encodeURIComponent(cleanNode)}`;
};

export const buildConferenceBaseUrl = (nodeAddress: string, conferenceAlias: string): string =>
    `${buildPexipOrigin(nodeAddress)}/api/client/v2/conferences/${encodeURIComponent(
        safeTrim(conferenceAlias)
    )}`;

export async function safeParseJsonRecord(res: Response): Promise<Record<string, unknown> | null> {
    try {
        const parsed = (await res.json()) as unknown;
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
        return null;
    }
}

export async function sendRawPexipRequest(params: {
    nodeAddress: string;
    conferenceAlias: string;
    token?: string;
    basicAuth?: { username: string; password: string };
    method: HttpMethod;
    path: string;
    body?: string;
    keepalive?: boolean;
}): Promise<RawPexipResponse> {
    const { nodeAddress, conferenceAlias, token, basicAuth, method, path, body, keepalive } = params;
    const trimmedPath = safeTrim(path);
    const baseUrl = buildConferenceBaseUrl(nodeAddress, conferenceAlias);

    const url = trimmedPath.startsWith('/api/')
        ? `${buildPexipOrigin(nodeAddress)}${trimmedPath}`
        : `${baseUrl}/${trimmedPath.replace(/^\/+/, '')}`;

    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
    };
    if (basicAuth) {
        headers['Authorization'] = `Basic ${btoa(`${basicAuth.username}:${basicAuth.password}`)}`;
    } else if (token) {
        headers['token'] = token;
    }

    const canSendBody = method === 'POST' || method === 'PATCH';
    const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers,
        body: canSendBody && typeof body === 'string' && safeTrim(body) ? body : undefined,
        keepalive,
    });

    if (res.status === 204) {
        return { status: 204, data: { status: 'no_content' }, isJson: true };
    }

    const text = await res.text();
    try {
        const parsed: unknown = JSON.parse(text);
        if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { status: res.status, data: parsed as Record<string, unknown>, isJson: true };
        }
        return { status: res.status, data: text, isJson: false };
    } catch {
        return { status: res.status, data: text, isJson: false };
    }
}
