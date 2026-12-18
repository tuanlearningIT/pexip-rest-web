import type { FC, PointerEvent as ReactPointerEvent } from 'react';

interface PaneRowResizerProps {
    label: string;
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
    onReset: () => void;
}

/** Horizontal splitter with a visible pill grip, used between stacked panes. */
export const PaneRowResizer: FC<PaneRowResizerProps> = ({ label, onPointerDown, onReset }) => (
    <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={label}
        title={`${label} (nhấp đúp để đặt lại)`}
        className="rmx-h-resizer"
        onPointerDown={onPointerDown}
        onDoubleClick={onReset}
    >
        <div className="rmx-h-resizer-pill" />
    </div>
);