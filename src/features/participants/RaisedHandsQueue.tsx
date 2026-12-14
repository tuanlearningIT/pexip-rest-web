import { memo, useCallback, useMemo, useState, type DragEvent, type FC } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, Hand, Mic, RotateCcw, X } from 'lucide-react';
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
    const [customOrder, setCustomOrder] = useState<string[]>([]);
    const [draggingUuid, setDraggingUuid] = useState<string | null>(null);

    const chronologicalHands = useMemo(
        () =>
            participants
                .filter((p) => (p.buzz_time ?? 0) > 0)
                .sort((a, b) => (a.buzz_time ?? 0) - (b.buzz_time ?? 0)),
        [participants]
    );

    const raisedHands = useMemo(() => {
        if (customOrder.length === 0 || chronologicalHands.length <= 1) {
            return chronologicalHands;
        }
        const byUuid = new Map(chronologicalHands.map((p) => [p.uuid, p]));
        const ordered: PexipParticipant[] = [];
        const placed = new Set<string>();
        for (const id of customOrder) {
            const found = byUuid.get(id);
            if (found && !placed.has(id)) {
                ordered.push(found);
                placed.add(id);
            }
        }
        for (const p of chronologicalHands) {
            if (!placed.has(p.uuid)) ordered.push(p);
        }
        return ordered;
    }, [chronologicalHands, customOrder]);

    const hasCustomOrder = useMemo(() => {
        if (customOrder.length === 0 || raisedHands.length <= 1) return false;
        return raisedHands.some((p, i) => p.uuid !== chronologicalHands[i]?.uuid);
    }, [chronologicalHands, customOrder.length, raisedHands]);

    const moveItem = useCallback(
        (uuid: string, targetIndex: number) => {
            const currentIds = raisedHands.map((p) => p.uuid);
            const fromIndex = currentIds.indexOf(uuid);
            if (fromIndex < 0) return;
            const clampedTarget = Math.max(0, Math.min(currentIds.length - 1, targetIndex));
            if (fromIndex === clampedTarget) return;
            const next = [...currentIds];
            next.splice(fromIndex, 1);
            next.splice(clampedTarget, 0, uuid);
            setCustomOrder(next);
        },
        [raisedHands]
    );

    const handleDropOnCard = useCallback(
        (e: DragEvent<HTMLDivElement>, targetIndex: number) => {
            e.preventDefault();
            e.stopPropagation();
            const sourceUuid = draggingUuid || e.dataTransfer.getData('text/plain');
            setDraggingUuid(null);
            if (sourceUuid) moveItem(sourceUuid, targetIndex);
        },
        [draggingUuid, moveItem]
    );

    if (raisedHands.length === 0) return null;

    const visibleHands = raisedHands.slice(0, visibleLimit);
    const remainingHands = Math.max(0, raisedHands.length - visibleHands.length);
    const canReorder = canControl && raisedHands.length > 1;

    return (
        <section
            className="bg-[var(--raised-banner-bg)] border border-[var(--raised-banner-border)] px-3.5 py-2.5 mb-3 flex flex-col gap-2 shadow-[var(--raised-banner-shadow)]"
        >
            <div className="ops-panel-header">
                <div className="ops-header-left flex-wrap">
                    <div className="ops-icon-box ops-icon-box--amber">
                        <Hand size={14} color="var(--badge-amber-text)" />
                    </div>
                    <strong className="text-[12.5px] text-[var(--raised-banner-title)]">
                        Yêu cầu phát biểu ({raisedHands.length} điểm cầu đang giơ tay)
                    </strong>
                    {canReorder && (
                        <span className="text-[11px] text-[var(--text-muted)]">
                            · Kéo thả hoặc bấm ◀ ▶ để sắp xếp thứ tự
                        </span>
                    )}
                </div>
                {canControl && (
                    <div className="inline-flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => onGrantFloor(raisedHands[0].uuid)}
                            className="ops-btn ops-btn--xs ops-btn--success"
                            title="Mời điểm cầu đứng đầu hàng chờ (#1) phát biểu ngay"
                        >
                            <Mic size={11} /> Mời #1 ({raisedHands[0].overlay_text || raisedHands[0].display_name})
                        </button>
                        {hasCustomOrder && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => setCustomOrder([])}
                                className="ops-btn ops-btn--xs"
                                title="Khôi phục thứ tự theo thời điểm giơ tay"
                            >
                                <RotateCcw size={11} /> Thứ tự gốc
                            </button>
                        )}
                        {raisedHands.length > 1 && (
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
                )}
            </div>

            <div className="flex flex-wrap gap-1.5 max-h-[116px] overflow-y-auto">
                {visibleHands.map((p, idx) => {
                    const label = p.overlay_text || p.display_name || 'điểm cầu';
                    return (
                        <div
                            key={p.uuid}
                            draggable={canReorder && !busy}
                            onDragStart={(e) => {
                                setDraggingUuid(p.uuid);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', p.uuid);
                            }}
                            onDragEnd={() => setDraggingUuid(null)}
                            onDragOver={(e) => {
                                if (!canReorder) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                            }}
                            onDrop={(e) => handleDropOnCard(e, idx)}
                            className={`inline-flex items-center gap-1.5 bg-[var(--surface-card)] border border-[var(--badge-amber-border)] px-2 py-1 ${
                                canReorder ? 'cursor-grab' : ''
                            } ${draggingUuid === p.uuid ? 'opacity-50' : ''}`}
                        >
                            {canReorder && (
                                <GripVertical
                                    size={11}
                                    className="text-[var(--text-dim)] shrink-0"
                                    aria-hidden="true"
                                />
                            )}
                            <span className="ops-badge ops-badge--amber ops-tabular">#{idx + 1}</span>
                            <span className="text-xs font-bold text-[var(--text-primary)]">{label}</span>
                            {canControl && (
                                <div className="inline-flex items-center gap-0.5 ml-1">
                                    {canReorder && (
                                        <>
                                            <button
                                                type="button"
                                                disabled={busy || idx === 0}
                                                onClick={() => moveItem(p.uuid, idx - 1)}
                                                className="ops-btn ops-btn--xs min-w-[20px] h-[var(--ctrl-xs)] p-0"
                                                title="Đưa lên trước trong thứ tự phát biểu"
                                                aria-label={`Đưa ${label} lên trước`}
                                            >
                                                <ArrowLeft size={10} aria-hidden="true" />
                                            </button>
                                            <button
                                                type="button"
                                                disabled={busy || idx === raisedHands.length - 1}
                                                onClick={() => moveItem(p.uuid, idx + 1)}
                                                className="ops-btn ops-btn--xs min-w-[20px] h-[var(--ctrl-xs)] p-0"
                                                title="Lùi xuống sau trong thứ tự phát biểu"
                                                aria-label={`Lùi ${label} xuống sau`}
                                            >
                                                <ArrowRight size={10} aria-hidden="true" />
                                            </button>
                                        </>
                                    )}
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
                                        aria-label={`Hạ tay ${label}`}
                                    >
                                        <X size={12} aria-hidden="true" />
                                    </button>
                                </div>
                            )}
                        </div>
                    );
                })}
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
