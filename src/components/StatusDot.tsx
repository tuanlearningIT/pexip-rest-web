import type { CSSProperties, FC } from 'react';
import { useTranslation } from 'react-i18next';

export type DotState = 'online' | 'connecting' | 'warning' | 'error' | 'disconnected';

export interface StatusDotProps {
    state: DotState;
    size?: number;
    pulse?: boolean;
    title?: string;
    className?: string;
    style?: CSSProperties;
}

const DOT_STYLES: Record<DotState, { bg: string; ring?: string; titleKey: `statusDot.${DotState}` }> = {
    online: {
        bg: 'var(--status-success)',
        titleKey: 'statusDot.online',
    },
    connecting: {
        bg: 'var(--status-info)',
        ring: 'var(--accent-ring)',
        titleKey: 'statusDot.connecting',
    },
    warning: {
        bg: 'var(--status-warning)',
        titleKey: 'statusDot.warning',
    },
    error: {
        bg: 'var(--status-danger)',
        ring: 'var(--status-danger-ring)',
        titleKey: 'statusDot.error',
    },
    disconnected: {
        bg: 'var(--text-dim)',
        titleKey: 'statusDot.disconnected',
    },
};

export const StatusDot: FC<StatusDotProps> = ({
    state,
    size = 7,
    pulse,
    title,
    className,
    style,
}) => {
    const { t } = useTranslation();
    const cfg = DOT_STYLES[state] ?? DOT_STYLES.disconnected;
    const shouldPulse = pulse ?? state === 'connecting';

    return (
        <span
            aria-hidden="true"
            className={`${shouldPulse ? 'ops-live-dot ' : ''}${className ?? ''}`.trim() || undefined}
            title={title || t(cfg.titleKey)}
            style={{
                display: 'inline-block',
                width: size,
                height: size,
                borderRadius: '50%',
                flexShrink: 0,
                backgroundColor: cfg.bg,
                boxShadow: cfg.ring ? `0 0 0 2px ${cfg.ring}` : undefined,
                ...style,
            }}
        />
    );
};
