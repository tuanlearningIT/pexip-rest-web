import { memo, type CSSProperties, type FC } from 'react';

interface VirtualSpacerRowProps {
    height: number;
    colSpan: number;
    rowHeight?: number;
}

export const VirtualSpacerRow: FC<VirtualSpacerRowProps> = memo(function VirtualSpacerRow({
    height,
    colSpan,
    rowHeight = 26,
}) {
    if (height <= 0) return null;
    const spacerStyle = {
        height,
        '--vrow-h': `${rowHeight}px`,
    } as CSSProperties;
    return (
        <tr aria-hidden="true" className="rmx-virtual-spacer-row">
            <td
                colSpan={colSpan}
                className="rmx-virtual-spacer-cell rmx-virtual-spacer-cell--skeleton"
                style={spacerStyle}
            />
        </tr>
    );
});
