import { memo, useCallback, useState, type CSSProperties, type FC } from 'react';

interface ClockTabProps {
    busy: boolean;
    onSetClock: (payload: Record<string, unknown>) => void;
    onClockPayloadChange: (payload: Record<string, unknown> | null) => void;
}

export const ClockTab: FC<ClockTabProps> = memo(({ busy, onSetClock, onClockPayloadChange }) => {
    const [clockMode, setClockMode] = useState<'remaining' | 'elapsed' | 'time'>('remaining');
    const [countdownMinutes, setCountdownMinutes] = useState('5');
    const [countdownSeconds, setCountdownSeconds] = useState('0');
    const [clockPrefix, setClockPrefix] = useState('Thời gian còn lại: ');
    const [clockSuffix, setClockSuffix] = useState('');

    const handleClockModeChange = useCallback((mode: 'remaining' | 'elapsed' | 'time') => {
        setClockMode(mode);
        if (mode === 'remaining') setClockPrefix('Thời gian còn lại: ');
        else if (mode === 'elapsed') setClockPrefix('Đã họp: ');
        else setClockPrefix('');
    }, []);

    const handleStartClock = useCallback(() => {
        let payload: Record<string, unknown>;
        if (clockMode === 'remaining') {
            const mins = Math.max(0, parseInt(countdownMinutes, 10) || 0);
            const secs = Math.max(0, parseInt(countdownSeconds, 10) || 0);
            payload = {
                type: 'remaining',
                starting_value: Math.max(1, mins * 60 + secs),
                ...(clockPrefix ? { prefix: clockPrefix } : {}),
                ...(clockSuffix ? { suffix: clockSuffix } : {}),
            };
        } else if (clockMode === 'elapsed') {
            payload = {
                type: 'elapsed',
                ...(clockPrefix ? { prefix: clockPrefix } : {}),
                ...(clockSuffix ? { suffix: clockSuffix } : {}),
            };
        } else {
            payload = {
                type: 'time',
                timezone: 'Asia/Ho_Chi_Minh',
                date: 'dd/mm/yyyy',
                ...(clockPrefix ? { prefix: clockPrefix } : {}),
                ...(clockSuffix ? { suffix: clockSuffix } : {}),
            };
        }
        onClockPayloadChange(payload);
        onSetClock(payload);
    }, [
        clockMode,
        clockPrefix,
        clockSuffix,
        countdownMinutes,
        countdownSeconds,
        onClockPayloadChange,
        onSetClock,
    ]);

    return (
        <div className="ops-subpanel" style={styles.sectionBox}>
            <div style={styles.inlineRow}>
                <select
                    className="ops-select ops-select--sm"
                    value={clockMode}
                    onChange={(e) =>
                        handleClockModeChange(e.target.value as 'remaining' | 'elapsed' | 'time')
                    }
                >
                    <option value="remaining">Đếm ngược (Countdown)</option>
                    <option value="elapsed">Thời gian đã trôi qua (Elapsed)</option>
                    <option value="time">Giờ hệ thống (Asia/Ho_Chi_Minh)</option>
                </select>

                {clockMode === 'remaining' && (
                    <>
                        <input
                            type="number"
                            min={0}
                            className="ops-input ops-input--sm"
                            style={{ width: 72 }}
                            value={countdownMinutes}
                            onChange={(e) => setCountdownMinutes(e.target.value)}
                            placeholder="Phút"
                            title="Số phút đếm ngược"
                        />
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>phút</span>
                        <input
                            type="number"
                            min={0}
                            max={59}
                            className="ops-input ops-input--sm"
                            style={{ width: 68 }}
                            value={countdownSeconds}
                            onChange={(e) => setCountdownSeconds(e.target.value)}
                            placeholder="Giây"
                            title="Số giây đếm ngược"
                        />
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>giây</span>
                    </>
                )}

                <input
                    className="ops-input ops-input--sm"
                    style={{ width: 175 }}
                    value={clockPrefix}
                    onChange={(e) => setClockPrefix(e.target.value)}
                    placeholder="Tiền tố (Prefix)"
                />
                <input
                    className="ops-input ops-input--sm"
                    style={{ width: 125 }}
                    value={clockSuffix}
                    onChange={(e) => setClockSuffix(e.target.value)}
                    placeholder="Hậu tố (Suffix)"
                />

                <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartClock}
                    className="ops-btn ops-btn--sm ops-btn--success"
                >
                    Bật Đồng hồ
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                        onClockPayloadChange(null);
                        onSetClock({});
                    }}
                    className="ops-btn ops-btn--sm ops-btn--danger"
                >
                    Tắt Đồng hồ
                </button>
            </div>
        </div>
    );
});

const styles: Record<string, CSSProperties> = {
    sectionBox: { padding: 12 },
    inlineRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
};
