import { memo, useMemo, useState, type FC } from 'react';
import { Hand, Mic, X } from 'lucide-react';
import type { PexipParticipant } from '@/types/layout';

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
        <section
            className="bg-[var(--raised-banner-bg)] border border-[var(--raised-banner-border)] px-3.5 py-2.5 mb-3 flex flex-col gap-2 shadow-[var(--raised-banner-shadow)]"
        >
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box ops-icon-box--amber">
                        <Hand size={14} color="var(--badge-amber-text)" />
                    </div>
                    <strong className="text-[12.5px] text-[var(--raised-banner-title)]">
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

            <div className="flex flex-wrap gap-1.5 max-h-[108px] overflow-y-auto">
                {visibleHands.map((p, idx) => (
                    <div
                        key={p.uuid}
                        className="inline-flex items-center gap-1.5 bg-[var(--surface-card)] border border-[var(--badge-amber-border)] px-2.5 py-1"
                    >
                        <span className="ops-badge ops-badge--amber ops-tabular">#{idx + 1}</span>
                        <span className="text-xs font-bold text-[var(--text-primary)]">
                            {p.overlay_text || p.display_name}
                        </span>
                        {canControl && (
                            <div className="inline-flex gap-1 ml-1">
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
                                    className="ops-btn ops-btn--xs min-w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                                    title="Hạ tay (clearbuzz)"
                                    aria-label={`Hạ tay ${p.overlay_text || p.display_name || 'điểm cầu'}`}
                                >
                                    <X size={12} aria-hidden="true" />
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
