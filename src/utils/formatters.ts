import type { RawPexipResponse } from '../types/pexip';

export function formatDuration(
    totalSec: number,
    options?: { round?: boolean; padHours?: boolean }
): string {
    const safe = Math.max(
        0,
        options?.round ? Math.round(totalSec) : Math.floor(totalSec)
    );
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const seconds = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hours > 0) {
        const hStr = options?.padHours === false ? String(hours) : pad(hours);
        return `${hStr}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
}

const VI_TIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

const VI_DATETIME_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
});

export function formatTimeVi(date: Date | string = new Date()): string {
    const d = typeof date === 'string' ? new Date(date) : date;
    if (Number.isNaN(d.getTime())) return typeof date === 'string' ? date : '';
    return VI_TIME_FORMATTER.format(d);
}

export function formatDateTimeVi(date: Date | number | string): string {
    const d = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(d.getTime())) return typeof date === 'string' ? date : '';
    return VI_DATETIME_FORMATTER.format(d);
}

export function formatRoleLabel(role?: string): string {
    const normalized = String(role ?? '').toLowerCase();
    if (normalized === 'chair' || normalized === 'host') return 'Chủ tọa';
    return 'Khách';
}

export function getErrorMessage(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

export function isPexipApiSuccess(
    res: RawPexipResponse | null | undefined
): res is { status: number; isJson: true; data: Record<string, unknown> & { status: 'success' } } {
    return Boolean(
        res &&
            res.status >= 200 &&
            res.status < 300 &&
            res.isJson &&
            typeof res.data === 'object' &&
            res.data !== null &&
            res.data.status === 'success' &&
            res.data.result !== false
    );
}

export function readStorageJson<T>(key: string, fallback: T): T {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return fallback;
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

export function writeStorageJson(key: string, value: unknown): void {
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Bỏ qua nếu localStorage bị giới hạn
    }
}

export function safeTrim(value: unknown, fallback = ''): string {
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value).trim();
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const obj = value as {
            resource_uri?: unknown;
            alias?: unknown;
            name?: unknown;
            id?: unknown;
        };
        if (typeof obj.resource_uri === 'string') return obj.resource_uri.trim();
        if (typeof obj.alias === 'string') return obj.alias.trim();
        if (typeof obj.name === 'string') return obj.name.trim();
        if (typeof obj.id === 'string') return obj.id.trim();
        if (typeof obj.id === 'number' && Number.isFinite(obj.id)) return String(obj.id).trim();
    }
    return fallback;
}

export function coerceAliasList(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    for (const item of raw) {
        const clean = safeTrim(item);
        if (clean) out.push(clean);
    }
    return out;
}
