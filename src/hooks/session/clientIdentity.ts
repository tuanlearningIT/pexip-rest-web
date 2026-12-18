import { safeTrim } from '@/utils/formatters';

const CLIENT_INSTANCE_STORAGE_KEY = 'pexip_ops_client_instance_v1';

let cachedClientInstanceId: string | null = null;

export function getClientInstanceId(): string {
    if (cachedClientInstanceId) return cachedClientInstanceId;
    try {
        const existing = window.sessionStorage.getItem(CLIENT_INSTANCE_STORAGE_KEY);
        if (existing && /^[a-z0-9]{4,8}$/i.test(existing)) {
            cachedClientInstanceId = existing;
            return existing;
        }
    } catch {
        // ignore storage errors
    }
    const generated = Math.random().toString(36).slice(2, 6);
    cachedClientInstanceId = generated;
    try {
        window.sessionStorage.setItem(CLIENT_INSTANCE_STORAGE_KEY, generated);
    } catch {
        // ignore storage errors
    }
    return generated;
}

export function buildUniqueOperatorDisplayName(rawName: string): string {
    const clean = safeTrim(rawName) || 'Meeting_Operator';
    const tag = getClientInstanceId();
    if (clean.endsWith(`[${tag}]`)) return clean;
    return `${clean} [${tag}]`;
}
