import type { QosQualityLevel } from '../types/pexip';

export const QOS_BADGE_STYLES: Readonly<
    Record<QosQualityLevel, { bg: string; border: string; color: string; label: string }>
> = {
    good: {
        bg: 'var(--badge-emerald-bg)',
        border: 'var(--badge-emerald-border)',
        color: 'var(--badge-emerald-text)',
        label: 'Tốt',
    },
    ok: {
        bg: 'var(--badge-amber-bg)',
        border: 'var(--badge-amber-border)',
        color: 'var(--badge-amber-text)',
        label: 'Trung bình',
    },
    bad: {
        bg: 'var(--badge-orange-bg)',
        border: 'var(--badge-orange-border)',
        color: 'var(--badge-orange-text)',
        label: 'Yếu',
    },
    terrible: {
        bg: 'var(--badge-red-bg)',
        border: 'var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        label: 'Kém',
    },
};
