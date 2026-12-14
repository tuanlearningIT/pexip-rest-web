import {
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type FC,
    type KeyboardEvent as ReactKeyboardEvent,
    type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
    Check,
    Clock,
    Copy,
    Edit3,
    ExternalLink,
    Play,
    RotateCcw,
    Trash2,
} from 'lucide-react';
import { resolveCalendarEventMenuFlags } from '@/components/context-menu/contextMenuActions';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import { EVENT_COLOR_PALETTE, VMR_COLOR_PALETTE } from '@/services/pexipSchedulerApi';
import { Z_INDEX } from '@/styles/zIndex';
import type { PexipMeetingEvent } from '@/types/pexipCalendar';

const MENU_WIDTH = 248;

interface EventContextMenuProps {
    event: PexipMeetingEvent;
    x: number;
    y: number;
    defaultColor?: string;
    onOpenRoomNow?: (ev: PexipMeetingEvent) => void;
    onOpenOpsConsole?: (vmrAlias: string) => void;
    onExtend15m?: (ev: PexipMeetingEvent) => void;
    onDuplicate?: (ev: PexipMeetingEvent) => void;
    onSelectColor: (ev: PexipMeetingEvent, color: string) => void;
    onEdit: (ev: PexipMeetingEvent) => void;
    onDelete: (ev: PexipMeetingEvent) => void;
    onClose: () => void;
}

interface MenuActionDef {
    id: string;
    label: string;
    icon: ReactNode;
    hint?: string;
    danger?: boolean;
    disabled?: boolean;
    dividerAfter?: boolean;
    onSelect: () => void;
}

export const EventContextMenu: FC<EventContextMenuProps> = ({
    event,
    x,
    y,
    defaultColor,
    onOpenRoomNow,
    onOpenOpsConsole,
    onExtend15m,
    onDuplicate,
    onSelectColor,
    onEdit,
    onDelete,
    onClose,
}) => {
    const menuRef = useRef<HTMLDivElement | null>(null);
    const [activeIdx, setActiveIdx] = useState<number>(-1);
    const [coords, setCoords] = useState<{ left: number; top: number }>(() => {
        const zoom = typeof window !== 'undefined' ? getCurrentUiZoom() : 1;
        return { left: Math.round(x / zoom), top: Math.round(y / zoom) };
    });

    const actions = useMemo<MenuActionDef[]>(() => {
        const list: MenuActionDef[] = [];
        const flags = resolveCalendarEventMenuFlags(event.status, event.vmrAlias);

        if (onOpenRoomNow) {
            list.push({
                id: 'open-now',
                label: 'Mở phòng họp ngay',
                icon: <Play size={13} />,
                disabled: !flags.canOpenNow,
                onSelect: () => onOpenRoomNow(event),
            });
        }
        if (onOpenOpsConsole && event.vmrAlias) {
            list.push({
                id: 'open-console',
                label: 'Vào bảng điều hành (Ops Console)',
                icon: <ExternalLink size={13} />,
                disabled: !flags.canOpenOpsConsole,
                onSelect: () => onOpenOpsConsole(event.vmrAlias),
            });
        }
        if (onExtend15m) {
            list.push({
                id: 'extend-15m',
                label: 'Gia hạn thêm 15 phút',
                icon: <Clock size={13} />,
                disabled: !flags.canExtend,
                onSelect: () => onExtend15m(event),
            });
        }
        if (onDuplicate) {
            list.push({
                id: 'duplicate',
                label: 'Nhân bản lịch họp',
                icon: <Copy size={13} />,
                onSelect: () => onDuplicate(event),
            });
        }
        if (event.vmrAlias) {
            list.push({
                id: 'copy-alias',
                label: 'Sao chép VMR Alias',
                icon: <Copy size={13} />,
                hint: event.vmrAlias,
                dividerAfter: true,
                onSelect: () => void navigator.clipboard?.writeText(event.vmrAlias),
            });
        } else if (list.length > 0) {
            list[list.length - 1].dividerAfter = true;
        }

        list.push({
            id: 'edit',
            label: 'Sửa lịch họp',
            icon: <Edit3 size={13} />,
            onSelect: () => onEdit(event),
        });
        list.push({
            id: 'delete',
            label: 'Xóa lịch họp',
            icon: <Trash2 size={13} />,
            danger: true,
            onSelect: () => onDelete(event),
        });

        return list;
    }, [event, onDelete, onDuplicate, onEdit, onExtend15m, onOpenOpsConsole, onOpenRoomNow]);

    useLayoutEffect(() => {
        const el = menuRef.current;
        if (!el || typeof window === 'undefined') return;
        const zoom = getCurrentUiZoom();
        const vw = window.innerWidth / zoom;
        const vh = window.innerHeight / zoom;
        const margin = POPOVER_BOUNDS.viewportMargin;
        const w = el.offsetWidth || MENU_WIDTH;
        const h = el.offsetHeight || 320;
        const rawX = x / zoom;
        const rawY = y / zoom;
        const left =
            rawX + w <= vw - margin
                ? Math.max(margin, Math.round(rawX))
                : Math.max(margin, Math.round(Math.min(rawX - w, vw - w - margin)));
        const top =
            rawY + h <= vh - margin
                ? Math.max(margin, Math.round(rawY))
                : Math.max(margin, Math.round(Math.min(rawY - h, vh - h - margin)));
        setCoords((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    }, [actions.length, x, y]);

    useEffect(() => {
        menuRef.current?.focus();
    }, []);

    useEffect(() => {
        const onMouseDown = (e: MouseEvent) => {
            if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
                onClose();
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
            }
        };
        const onScroll = (e: Event) => {
            if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
                return;
            }
            onClose();
        };
        const onResize = () => onClose();
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', onResize);
        };
    }, [onClose]);

    const enabledIndices = actions
        .map((act, idx) => (!act.disabled ? idx : -1))
        .filter((idx) => idx >= 0);

    const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
        if (enabledIndices.length === 0) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            const pos = enabledIndices.indexOf(activeIdx);
            setActiveIdx(enabledIndices[(pos + 1) % enabledIndices.length]);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            const pos = enabledIndices.indexOf(activeIdx);
            setActiveIdx(enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length]);
        } else if (e.key === 'Enter' && activeIdx >= 0) {
            const target = actions[activeIdx];
            if (target && !target.disabled) {
                e.preventDefault();
                target.onSelect();
                onClose();
            }
        }
    };

    if (typeof document === 'undefined') return null;

    const fallbackColor = defaultColor ?? VMR_COLOR_PALETTE[0];

    return createPortal(
        <div
            ref={menuRef}
            role="menu"
            tabIndex={-1}
            aria-label={`Menu ngữ cảnh lịch họp ${event.title}`}
            onKeyDown={handleKeyDown}
            style={{
                left: coords.left,
                top: coords.top,
                width: MENU_WIDTH,
                zIndex: Z_INDEX.popover,
            }}
            className="fixed bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl py-1.5 text-xs flex flex-col outline-none select-none"
            onContextMenu={(e) => e.preventDefault()}
        >
            <div className="px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--cal-text-muted)] truncate">
                {event.title}
                {event.vmrAlias ? ` · ${event.vmrAlias}` : ''}
            </div>

            {actions.map((act, idx) => (
                <div key={act.id}>
                    <button
                        type="button"
                        role="menuitem"
                        aria-disabled={act.disabled || undefined}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => {
                            if (act.disabled) return;
                            act.onSelect();
                            onClose();
                        }}
                        className={`w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 border-0 ${
                            activeIdx === idx && !act.disabled
                                ? 'bg-[var(--cal-hover)]'
                                : 'bg-transparent'
                        } ${
                            act.disabled
                                ? 'opacity-45 cursor-not-allowed text-[var(--cal-text-muted)]'
                                : act.danger
                                  ? 'text-rose-500 hover:bg-[var(--cal-hover)] cursor-pointer'
                                  : 'text-[var(--cal-text)] hover:bg-[var(--cal-hover)] cursor-pointer'
                        }`}
                    >
                        <span className="inline-flex items-center gap-2 min-w-0 truncate">
                            <span
                                className={
                                    act.danger
                                        ? 'inline-flex shrink-0 text-rose-500'
                                        : 'inline-flex shrink-0 text-[var(--cal-text-muted)]'
                                }
                            >
                                {act.icon}
                            </span>
                            <span className="font-medium truncate">{act.label}</span>
                        </span>
                        {act.hint && (
                            <span className="ops-mono text-[10.5px] text-[var(--cal-text-muted)] shrink-0">
                                {act.hint}
                            </span>
                        )}
                    </button>
                    {act.dividerAfter && (
                        <div role="separator" className="h-px bg-[var(--cal-border)] my-1" />
                    )}
                </div>
            ))}

            <div role="separator" className="h-px bg-[var(--cal-border)] my-1.5" />

            <div className="px-3 py-1 flex flex-col gap-2">
                <div className="grid grid-cols-8 gap-1.5">
                    {EVENT_COLOR_PALETTE.map((c) => {
                        const active = event.color.toLowerCase() === c.toLowerCase();
                        return (
                            <button
                                key={c}
                                type="button"
                                onClick={() => {
                                    onSelectColor(event, c);
                                    onClose();
                                }}
                                className="w-5 h-5 cal-round border border-black/15 inline-flex items-center justify-center cursor-pointer transition-transform hover:scale-110"
                                style={{ backgroundColor: c }}
                                title={`Đổi màu ${c}`}
                                aria-label={`Chọn màu ${c}`}
                            >
                                {active && <Check size={11} className="text-white" strokeWidth={3} />}
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        onSelectColor(event, fallbackColor);
                        onClose();
                    }}
                    className="w-full h-7 px-2 flex items-center justify-center gap-1.5 border border-[var(--cal-border)] bg-[var(--cal-cell)] hover:bg-[var(--cal-hover)] text-[11px] font-medium text-[var(--cal-text-secondary)] cursor-pointer"
                >
                    <RotateCcw size={11} />
                    <span>Màu mặc định phòng VMR</span>
                </button>
            </div>
        </div>,
        document.body
    );
};
