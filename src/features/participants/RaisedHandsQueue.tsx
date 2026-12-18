import {
    memo,
    useCallback,
    useDeferredValue,
    useEffect,
    useMemo,
    useRef,
    useState,
    type DragEvent,
    type FC,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Hand, Search, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { PexipParticipant } from '@/types/layout';
import { safeTrim } from '@/utils/formatters';

const MAX_INLINE_CHIPS = 6;
const POPOVER_PAGE_SIZE = 30;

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
    const { t } = useTranslation();
    const [customOrder, setCustomOrder] = useState<string[]>([]);
    const [draggingUuid, setDraggingUuid] = useState<string | null>(null);
    const [popoverOpen, setPopoverOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [displayLimit, setDisplayLimit] = useState(POPOVER_PAGE_SIZE);
    const [popoverPos, setPopoverPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);
    const deferredSearch = useDeferredValue(search);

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

    const handleDropOnChip = useCallback(
        (e: DragEvent<HTMLDivElement>, targetIndex: number) => {
            e.preventDefault();
            e.stopPropagation();
            const sourceUuid = draggingUuid || e.dataTransfer.getData('text/plain');
            setDraggingUuid(null);
            if (sourceUuid) moveItem(sourceUuid, targetIndex);
        },
        [draggingUuid, moveItem]
    );

    const count = raisedHands.length;
    const effectiveOpen = popoverOpen && count > 0;

    useEffect(() => {
        if (!effectiveOpen) return;
        const onDown = (e: MouseEvent) => {
            const target = e.target;
            if (
                target instanceof Node &&
                !triggerRef.current?.contains(target) &&
                !popoverRef.current?.contains(target)
            ) {
                setPopoverOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setPopoverOpen(false);
        };
        const onResize = () => setPopoverOpen(false);
        window.addEventListener('mousedown', onDown);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('mousedown', onDown);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onResize);
        };
    }, [effectiveOpen]);

    const filteredHands = useMemo(() => {
        if (!effectiveOpen) return [];
        const q = safeTrim(deferredSearch).toLowerCase();
        if (!q) return raisedHands;
        return raisedHands.filter((p) => {
            const label = (p.overlay_text || p.display_name || p.uri || '').toLowerCase();
            return label.includes(q);
        });
    }, [deferredSearch, effectiveOpen, raisedHands]);

    if (count === 0) return null;

    const inlineHands = raisedHands.slice(0, MAX_INLINE_CHIPS);
    const overflowCount = Math.max(0, count - MAX_INLINE_CHIPS);
    const canReorder = canControl && count > 1;
    const visiblePopoverRows = filteredHands.slice(0, displayLimit);

    const togglePopover = () => {
        if (effectiveOpen) {
            setPopoverOpen(false);
            return;
        }
        const rect = triggerRef.current?.getBoundingClientRect();
        if (rect) {
            const zoom = getCurrentUiZoom();
            const vw = window.innerWidth / zoom;
            const vh = window.innerHeight / zoom;
            const width = 340;
            const maxLeft = Math.max(8, vw - width - 12);
            setPopoverPos({
                top: Math.min(vh - 120, rect.bottom / zoom + 4),
                left: Math.max(8, Math.min(rect.left / zoom, maxLeft)),
            });
        }
        setSearch('');
        setDisplayLimit(POPOVER_PAGE_SIZE);
        setPopoverOpen(true);
    };

    return (
        <div
            data-testid="raise-hand-bar"
            className="px-2 py-1 min-h-[32px] flex items-center flex-wrap gap-y-1 gap-x-1.5 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] shrink-0 overflow-hidden"
        >
            <span className="inline-flex items-center gap-[5px] text-[11.5px] font-semibold text-[var(--text-secondary)] whitespace-nowrap shrink-0">
                <Hand size={13} className="text-[var(--badge-amber-text)]" aria-hidden="true" />
                {t('room.raisedHands.title', { count })}
            </span>

            <div className="flex items-center flex-wrap gap-1 min-w-0 flex-[1_1_140px]">
                {inlineHands.map((p, idx) => {
                    const label = p.overlay_text || p.display_name || t('room.raisedHands.endpointFallback');
                    return (
                        <div
                            key={p.uuid}
                            data-testid={`raise-hand-chip-${p.uuid}`}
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
                            onDrop={(e) => handleDropOnChip(e, idx)}
                            className={`inline-flex items-stretch shrink min-w-0 max-w-[160px] ${
                                draggingUuid === p.uuid ? 'opacity-50' : ''
                            }`}
                        >
                            <button
                                type="button"
                                disabled={busy || !canControl}
                                onClick={() => onGrantFloor(p.uuid)}
                                className="ops-btn ops-btn--xs rounded-r-none border-r-0 justify-start min-w-0 max-w-[138px] pr-1.5 bg-[var(--surface-panel)] text-[var(--text-primary)] border-[var(--border-default)] hover:border-[var(--badge-amber-border)] hover:bg-[var(--surface-tab-hover)] font-medium"
                                title={t('room.raisedHands.grantFloorTitle', { name: label })}
                            >
                                <Hand size={10} className="shrink-0 text-[var(--badge-amber-text)]" aria-hidden="true" />
                                <span className="truncate min-w-0">{label}</span>
                            </button>
                            {canControl && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onLowerHand(p.uuid)}
                                    className="ops-btn ops-btn--xs rounded-l-none border-l border-[var(--border-subtle)] bg-[var(--surface-panel)] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-[5px] min-w-[20px] shrink-0 justify-center"
                                    aria-label={t('room.raisedHands.lowerHandNameAria', { name: label })}
                                    title={t('room.raisedHands.lowerHandTitle')}
                                >
                                    <X size={10} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>

            {(overflowCount > 0 || (canControl && count > 1)) && (
                <div className="inline-flex items-center gap-1 ml-auto shrink-0">
                    {overflowCount > 0 && (
                        <button
                            ref={triggerRef}
                            type="button"
                            onClick={togglePopover}
                            className="ops-btn ops-btn--xs shrink-0 font-semibold text-[var(--text-secondary)] bg-[var(--surface-panel)] gap-[3px]"
                        >
                            <span>{t('room.raisedHands.moreHandsBtn', { count: overflowCount })}</span>
                            <ChevronDown size={11} aria-hidden="true" />
                        </button>
                    )}

                    {canControl && count > 1 && (
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                                setPopoverOpen(false);
                                onLowerAllHands();
                            }}
                            className="ops-btn ops-btn--xs ops-btn--ghost shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1.5 gap-1 font-medium"
                        >
                            <Trash2 size={11} aria-hidden="true" />
                            <span>{t('room.raisedHands.clearAllBtn')}</span>
                        </button>
                    )}
                </div>
            )}

            {effectiveOpen &&
                createPortal(
                    <div
                        ref={popoverRef}
                        role="dialog"
                        aria-label={t('room.raisedHands.title', { count })}
                        className="ops-popover fixed w-[340px] max-w-[calc(100vw-16px)] p-2 flex flex-col gap-1.5"
                        style={{ top: popoverPos.top, left: popoverPos.left, zIndex: Z_INDEX.popover }}
                    >
                        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                            <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                                {t('room.raisedHands.title', { count })}
                            </span>
                            {canControl && (
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                        setPopoverOpen(false);
                                        onLowerAllHands();
                                    }}
                                    className="ops-btn ops-btn--xs ops-btn--ghost text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                >
                                    <Trash2 size={11} aria-hidden="true" /> {t('room.raisedHands.clearAllBtn')}
                                </button>
                            )}
                        </div>
                        <div className="ops-search-box h-6 px-1.5 bg-[var(--surface-input)] border border-[var(--border-default)]">
                            <Search size={11} className="text-[var(--text-dim)] shrink-0" aria-hidden="true" />
                            <input
                                className="ops-bare-input border-0 bg-transparent text-[11px] text-[var(--text-primary)] outline-none w-full"
                                value={search}
                                onChange={(e) => {
                                    setSearch(e.target.value);
                                    setDisplayLimit(POPOVER_PAGE_SIZE);
                                }}
                                placeholder={t('common.search')}
                            />
                        </div>
                        <div className="max-h-[240px] overflow-y-auto flex flex-col gap-1">
                            {visiblePopoverRows.map((p) => {
                                const label =
                                    p.overlay_text ||
                                    p.display_name ||
                                    t('room.raisedHands.endpointFallback');
                                return (
                                    <div
                                        key={p.uuid}
                                        className="flex items-center justify-between gap-1.5 px-1.5 py-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)]"
                                    >
                                        <span className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate min-w-0">
                                            {label}
                                        </span>
                                        {canControl && (
                                            <div className="inline-flex items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        onGrantFloor(p.uuid);
                                                        setPopoverOpen(false);
                                                    }}
                                                    className="ops-btn ops-btn--xs ops-btn--amber-soft"
                                                >
                                                    <Hand size={10} /> {t('room.raisedHands.grantFloorBtn')}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => onLowerHand(p.uuid)}
                                                    className="ops-btn ops-btn--xs w-5 h-5 p-0"
                                                    aria-label={t('room.raisedHands.lowerHandNameAria', { name: label })}
                                                >
                                                    <X size={10} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
};

export const RaisedHandsQueue = memo(RaisedHandsQueueComponent);
