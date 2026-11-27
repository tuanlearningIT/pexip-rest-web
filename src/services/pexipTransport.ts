import type { HttpMethod, NodeHealthResult, RawPexipResponse } from '../types/pexip';

let useBackendProxy = !import.meta.env.DEV;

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
    const cleanNode = nodeAddress.trim();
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
        conferenceAlias.trim()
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
    const trimmedPath = path.trim();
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
        body: canSendBody && body && body.trim() ? body : undefined,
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

export async function checkPexipNodesHealthApi(
    hosts: string[],
    port = 443
): Promise<{ checkedAt: string; results: NodeHealthResult[] }> {
    const uniqueHosts = Array.from(new Set(hosts.map((h) => h.trim()).filter(Boolean)));
    const query = encodeURIComponent(uniqueHosts.join(','));
    const endpoint = useBackendProxy
        ? `/api/health/nodes?hosts=${query}&port=${port}`
        : import.meta.env.DEV
            ? `/pexip-health?hosts=${query}&port=${port}`
            : `/api/health/nodes?hosts=${query}&port=${port}`;

    const res = await fetch(endpoint, { credentials: 'same-origin' });
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} khi kiểm tra kết nối TCP node`);
    }
    return (await res.json()) as { checkedAt: string; results: NodeHealthResult[] };
}
