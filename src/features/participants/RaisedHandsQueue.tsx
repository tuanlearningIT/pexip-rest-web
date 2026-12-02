import { memo, useMemo, useState, type CSSProperties, type FC } from 'react';
import { Hand, Mic, X } from 'lucide-react';
import type { PexipParticipant } from '../../types/layout';

const MAX_VISIBLE_HANDS_STEP = 30;

interface RaisedHandsQueueProps {
    participants: PexipParticipant[];
    canControl: boolean;
    busy?: boolean;
    onGrantFloor: (uuid: string) => void;
    onLowerHand: (uuid: string) => void;
    onLowerAllHands: () => void;
}

const RaisedHandsQueueComponent: FC<RaisedHandsQueueProps> = ({
    participants,
    canControl,
    busy = false,
    onGrantFloor,
    onLowerHand,
    onLowerAllHands,
}) => {
    const [visibleLimit, setVisibleLimit] = useState(MAX_VISIBLE_HANDS_STEP);

    const raisedHands = useMemo(
        () =>
            participants
                .filter((p) => (p.buzz_time ?? 0) > 0)
                .sort((a, b) => (a.buzz_time ?? 0) - (b.buzz_time ?? 0)),
        [participants]
    );

    if (raisedHands.length === 0) return null;

    const visibleHands = raisedHands.slice(0, visibleLimit);
    const remainingHands = Math.max(0, raisedHands.length - visibleHands.length);

    return (
        <section style={styles.banner}>
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box ops-icon-box--amber">
                        <Hand size={14} color="var(--badge-amber-text)" />
                    </div>
                    <strong style={{ fontSize: 12.5, color: 'var(--raised-banner-title)' }}>
                        Yêu cầu phát biểu ({raisedHands.length} điểm cầu đang giơ tay)
                    </strong>
                </div>
                {canControl && raisedHands.length > 1 && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onLowerAllHands}
                        className="ops-btn ops-btn--xs ops-btn--amber-soft"
                    >
                        Hạ tay tất cả
                    </button>
                )}
            </div>

            <div style={styles.queueRow}>
                {visibleHands.map((p, idx) => (
                    <div key={p.uuid} style={styles.handChip}>
                        <span className="ops-badge ops-badge--amber ops-tabular">#{idx + 1}</span>
                        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                            {p.overlay_text || p.display_name}
                        </span>
                        {canControl && (
                            <div style={{ display: 'inline-flex', gap: 5, marginLeft: 4 }}>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onGrantFloor(p.uuid)}
                                    className="ops-btn ops-btn--xs ops-btn--success"
                                    title="Mở mic + Spotlight + Hạ tay trong 1 click"
                                >
                                    <Mic size={11} /> Cho phát biểu
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onLowerHand(p.uuid)}
                                    className="ops-btn ops-btn--xs"
                                    style={{ width: 24, padding: 0 }}
                                    title="Hạ tay (clearbuzz)"
                                >
                                    <X size={12} />
                                </button>
                            </div>
                        )}
                    </div>
                ))}
                {remainingHands > 0 && (
                    <button
                        type="button"
                        onClick={() => setVisibleLimit((v) => v + MAX_VISIBLE_HANDS_STEP)}
                        className="ops-btn ops-btn--xs ops-btn--amber-soft"
                    >
                        +{Math.min(MAX_VISIBLE_HANDS_STEP, remainingHands)} / còn {remainingHands} người giơ tay
                    </button>
                )}
            </div>
        </section>
    );
};

export const RaisedHandsQueue = memo(RaisedHandsQueueComponent);

const styles: Record<string, CSSProperties> = {
    banner: {
        background: 'var(--raised-banner-bg)',
        border: '1px solid var(--raised-banner-border)',
        borderRadius: 'var(--radius-lg)',
        padding: '10px 14px',
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        boxShadow: 'var(--raised-banner-shadow)',
    },
    queueRow: { display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 108, overflowY: 'auto' },
    handChip: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        backgroundColor: 'var(--surface-card)',
        border: '1px solid var(--badge-amber-border)',
        borderRadius: 'var(--radius-md)',
        padding: '5px 9px',
    },
};
