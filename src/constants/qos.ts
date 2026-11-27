import type { QosQualityLevel } from '../types/pexip';

export const QOS_BADGE_STYLES: Readonly<
    Record<QosQualityLevel, { bg: string; border: string; color: string; label: string }>
> = {
    good: {
        bg: 'var(--badge-emerald-bg)',
        border: 'var(--badge-emerald-border)',
        color: 'var(--badge-emerald-text)',
        label: 'QoS Tốt',
    },
    ok: {
        bg: 'var(--badge-amber-bg)',
        border: 'var(--badge-amber-border)',
        color: 'var(--badge-amber-text)',
        label: 'QoS Khá',
    },
    bad: {
        bg: 'var(--badge-orange-bg)',
        border: 'var(--badge-orange-border)',
        color: 'var(--badge-orange-text)',
        label: 'QoS Kém',
    },
    terrible: {
        bg: 'var(--badge-red-bg)',
        border: 'var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        label: 'QoS Rất kém',
    },
};
