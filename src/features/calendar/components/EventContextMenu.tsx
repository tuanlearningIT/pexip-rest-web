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
    CopyPlus,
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

const MENU_WIDTH = 280;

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
                icon: <Play size={14} strokeWidth={1.9} />,
                disabled: !flags.canOpenNow,
                onSelect: () => onOpenRoomNow(event),
            });
        }
        if (onOpenOpsConsole && event.vmrAlias) {
            list.push({
                id: 'open-console',
                label: 'Vào bảng điều hành (Ops Console)',
                icon: <ExternalLink size={14} strokeWidth={1.9} />,
                disabled: !flags.canOpenOpsConsole,
                onSelect: () => onOpenOpsConsole(event.vmrAlias),
            });
        }
        if (onExtend15m) {
            list.push({
                id: 'extend-15m',
                label: 'Gia hạn thêm 15 phút',
                icon: <Clock size={14} strokeWidth={1.9} />,
                disabled: !flags.canExtend,
                onSelect: () => onExtend15m(event),
            });
        }
        if (onDuplicate) {
            list.push({
                id: 'duplicate',
                label: 'Nhân bản lịch họp',
                icon: <CopyPlus size={14} strokeWidth={1.9} />,
                onSelect: () => onDuplicate(event),
            });
        }
        if (event.vmrAlias) {
            list.push({
                id: 'copy-alias',
                label: 'Sao chép VMR Alias',
                icon: <Copy size={14} strokeWidth={1.9} />,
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
            icon: <Edit3 size={14} strokeWidth={1.9} />,
            onSelect: () => onEdit(event),
        });
        list.push({
            id: 'delete',
            label: 'Xóa lịch họp',
            icon: <Trash2 size={14} strokeWidth={1.9} />,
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
        const h = el.offsetHeight || 340;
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
    const isDefaultColor = event.color.toLowerCase() === fallbackColor.toLowerCase();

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
                maxHeight: 'calc(100dvh / var(--ui-zoom, 1) - 16px)',
                zIndex: Z_INDEX.popover,
            }}
            className="ops-popover fixed flex flex-col overflow-y-auto outline-none select-none"
            onContextMenu={(e) => e.preventDefault()}
        >
            {/* Header ngữ cảnh lịch họp */}
            <div className="px-3 py-2 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-inset ring-black/15"
                        style={{ backgroundColor: event.color || fallbackColor }}
                        aria-hidden="true"
                    />
                    <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                        {event.title}
                    </span>
                </div>
                {event.vmrAlias && (
                    <span className="ops-tabular text-[11px] font-medium text-[var(--text-muted)] shrink-0">
                        {event.vmrAlias}
                    </span>
                )}
            </div>

            {/* Danh sách thao tác */}
            <div className="py-1 flex flex-col">
                {actions.map((act, idx) => {
                    const isHighlighted = activeIdx === idx && !act.disabled;
                    return (
                        <div key={act.id}>
                            <button
                                type="button"
                                role="menuitem"
                                aria-disabled={act.disabled || undefined}
                                onMouseEnter={() => setActiveIdx(idx)}
                                onMouseLeave={() => setActiveIdx(-1)}
                                onClick={() => {
                                    if (act.disabled) return;
                                    act.onSelect();
                                    onClose();
                                }}
                                className={`w-full px-3 py-1.5 text-left text-[12px] font-medium flex items-center justify-between gap-2.5 border-0 transition-colors duration-100 focus-visible:outline-none ${
                                    act.disabled
                                        ? 'opacity-45 cursor-not-allowed bg-transparent text-[var(--text-muted)]'
                                        : act.danger
                                          ? `cursor-pointer text-[var(--badge-red-text)] ${
                                                isHighlighted
                                                    ? 'bg-[var(--badge-red-bg)]'
                                                    : 'bg-transparent hover:bg-[var(--badge-red-bg)]'
                                            }`
                                          : `cursor-pointer text-[var(--text-primary)] ${
                                                isHighlighted
                                                    ? 'bg-[var(--surface-tab-hover)]'
                                                    : 'bg-transparent hover:bg-[var(--surface-tab-hover)]'
                                            }`
                                }`}
                            >
                                <span className="inline-flex items-center gap-2.5 min-w-0">
                                    <span
                                        className={
                                            act.danger
                                                ? 'inline-flex shrink-0 text-[var(--badge-red-text)]'
                                                : 'inline-flex shrink-0 text-[var(--text-muted)]'
                                        }
                                    >
                                        {act.icon}
                                    </span>
                                    <span className="truncate whitespace-nowrap">{act.label}</span>
                                </span>
                                {act.hint && (
                                    <span className="ops-tabular text-[11px] font-medium text-[var(--text-dim)] shrink-0">
                                        {act.hint}
                                    </span>
                                )}
                            </button>
                            {act.dividerAfter && (
                                <div
                                    role="separator"
                                    className="h-px bg-[var(--border-subtle)] my-1 mx-2"
                                />
                            )}
                        </div>
                    );
                })}
            </div>

            <div role="separator" className="h-px bg-[var(--border-subtle)]" />

            {/* Bảng chọn màu hiển thị sự kiện */}
            <div className="px-3 py-2.5 bg-[var(--surface-sub)] flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                        Màu hiển thị
                    </span>
                    <button
                        type="button"
                        disabled={isDefaultColor}
                        onClick={() => {
                            onSelectColor(event, fallbackColor);
                            onClose();
                        }}
                        title="Đặt lại theo màu mặc định của phòng VMR"
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium border-0 bg-transparent transition-colors duration-100 ${
                            isDefaultColor
                                ? 'opacity-45 cursor-default text-[var(--text-dim)]'
                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-tab-hover)] cursor-pointer'
                        }`}
                    >
                        <RotateCcw size={11} />
                        <span>Mặc định VMR</span>
                    </button>
                </div>

                <div className="grid grid-cols-8 gap-2 justify-items-center">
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
                                className={`w-5 h-5 p-0 border-0 rounded-full cal-round inline-flex items-center justify-center cursor-pointer transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-1 ${
                                    active
                                        ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface-panel)] scale-105'
                                        : 'ring-1 ring-inset ring-black/15'
                                }`}
                                style={{ backgroundColor: c }}
                                title={`Đổi màu ${c}`}
                                aria-label={`Chọn màu ${c}`}
                                aria-pressed={active}
                            >
                                {active && (
                                    <Check
                                        size={11}
                                        className="text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                                        strokeWidth={3}
                                    />
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>,
        document.body
    );
};
