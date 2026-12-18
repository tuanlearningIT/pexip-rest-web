import type { CSSProperties, FC } from 'react';

interface VirtualSpacerRowProps {
    height: number;
    colSpan: number;
    rowHeight?: number;
}

export const VirtualSpacerRow: FC<VirtualSpacerRowProps> = ({
    height,
    colSpan,
    rowHeight = 28,
}) => {
    if (height <= 0) return null;
    return (
        <tr aria-hidden="true" className="rmx-virtual-spacer-row">
            <td
                colSpan={colSpan}
                className="rmx-virtual-skeleton"
                style={
                    {
                        height,
                        '--rmx-skel-row-h': `${rowHeight}px`,
                    } as CSSProperties
                }
            />
        </tr>
    );
};
