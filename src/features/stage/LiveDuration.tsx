import { memo, type FC } from 'react';
import { Clock } from 'lucide-react';
import { useSharedSecondClock } from '../../hooks/useSharedSecondClock';
import { formatDuration } from '../../utils/formatters';

interface LiveDurationProps {
    startTime?: number;
    paused?: boolean;
}

const LiveDurationComponent: FC<LiveDurationProps> = ({ startTime, paused = false }) => {
    const nowSec = useSharedSecondClock(!startTime || paused);

    if (!startTime) return null;
    const sec = Math.max(0, Math.round(nowSec - startTime));
    if (sec <= 0) return null;

    return (
        <span
            className="ops-badge ops-tabular"
            style={{ fontSize: 10.5, fontWeight: 500, color: 'var(--text-muted)' }}
        >
            <Clock size={10} /> {formatDuration(sec)}
        </span>
    );
};

export const LiveDuration = memo(LiveDurationComponent);
