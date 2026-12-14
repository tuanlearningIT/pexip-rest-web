import type { RecordingInfo } from '@contracts/recording';
import { formatDuration as baseFormatDuration } from '@/utils/formatters';

export function formatBytes(bytes: number): string {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDuration(sec: number): string {
    return baseFormatDuration(sec, { round: true, padHours: false });
}

export function isRecordingWorking(r: RecordingInfo): boolean {
    return (
        r.transcript?.state === 'pending' ||
        r.transcript?.state === 'running' ||
        r.summary?.state === 'pending' ||
        r.summary?.state === 'running'
    );
}
