import type { CSSProperties, FC } from 'react';

export type DotState = 'online' | 'connecting' | 'warning' | 'error' | 'disconnected';

export interface StatusDotProps {
    state: DotState;
    size?: number;
    pulse?: boolean;
    title?: string;
    className?: string;
    style?: CSSProperties;
}

const DOT_STYLES: Record<DotState, { bg: string; ring?: string; defaultTitle: string }> = {
    online: {
        bg: 'var(--status-success)',
        defaultTitle: 'Đang hoạt động / Trực tuyến',
    },
    connecting: {
        bg: 'var(--status-info)',
        ring: 'var(--accent-ring)',
        defaultTitle: 'Đang kết nối...',
    },
    warning: {
        bg: 'var(--status-warning)',
        defaultTitle: 'Cảnh báo',
    },
    error: {
        bg: 'var(--status-danger)',
        ring: 'var(--status-danger-ring)',
        defaultTitle: 'Lỗi kết nối',
    },
    disconnected: {
        bg: 'var(--text-dim)',
        defaultTitle: 'Ngoại tuyến / Chờ',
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
    const cfg = DOT_STYLES[state] ?? DOT_STYLES.disconnected;
    const shouldPulse = pulse ?? state === 'connecting';

    return (
        <span
            aria-hidden="true"
            className={`${shouldPulse ? 'ops-live-dot ' : ''}${className ?? ''}`.trim() || undefined}
            title={title || cfg.defaultTitle}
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
