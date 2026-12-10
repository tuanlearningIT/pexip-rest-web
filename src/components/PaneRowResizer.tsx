import type { FC, PointerEvent as ReactPointerEvent } from 'react';

interface PaneRowResizerProps {
    label: string;
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
    onReset: () => void;
}

/** Horizontal splitter with a visible grip, used between stacked sidebar panes. */
export const PaneRowResizer: FC<PaneRowResizerProps> = ({ label, onPointerDown, onReset }) => (
    <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={label}
        title={`${label} (nhấp đúp để đặt lại)`}
        className="ops-row-resizer ops-row-resizer--grip"
        onPointerDown={onPointerDown}
        onDoubleClick={onReset}
    />
);