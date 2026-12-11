import { useEffect, useMemo, useRef, type FC } from 'react';
import { Check, Edit3, RotateCcw, Trash2 } from 'lucide-react';
import { getCurrentUiZoom } from '@/constants/layout';
import { EVENT_COLOR_PALETTE, VMR_COLOR_PALETTE } from '@/services/pexipSchedulerApi';
import type { PexipMeetingEvent } from '@/types/pexipCalendar';

const MENU_WIDTH = 228;
const MENU_HEIGHT_EST = 210;

interface EventContextMenuProps {
    event: PexipMeetingEvent;
    x: number;
    y: number;
    defaultColor?: string;
    onSelectColor: (ev: PexipMeetingEvent, color: string) => void;
    onEdit: (ev: PexipMeetingEvent) => void;
    onDelete: (ev: PexipMeetingEvent) => void;
    onClose: () => void;
}

export const EventContextMenu: FC<EventContextMenuProps> = ({
    event,
    x,
    y,
    defaultColor,
    onSelectColor,
    onEdit,
    onDelete,
    onClose,
}) => {
    const menuRef = useRef<HTMLDivElement | null>(null);

    const coords = useMemo(() => {
        if (typeof window === 'undefined') return { left: x, top: y };
        const zoom = getCurrentUiZoom();
        const vw = window.innerWidth / zoom;
        const vh = window.innerHeight / zoom;
        const zx = x / zoom;
        const zy = y / zoom;
        return {
            left: Math.max(8, Math.min(vw - MENU_WIDTH - 8, zx)),
            top: Math.max(8, Math.min(vh - MENU_HEIGHT_EST - 8, zy)),
        };
    }, [x, y]);

    useEffect(() => {
        const onMouseDown = (e: MouseEvent) => {
            if (menuRef.current && e.target instanceof Node && !menuRef.current.contains(e.target)) {
                onClose();
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [onClose]);

    const fallbackColor = defaultColor ?? VMR_COLOR_PALETTE[0];

    return (
        <div
            ref={menuRef}
            role="menu"
            style={{ left: coords.left, top: coords.top, width: MENU_WIDTH }}
            className="fixed z-[65] bg-[var(--cal-modal)] border border-[var(--cal-modal-border)] shadow-2xl py-1.5 text-xs flex flex-col"
            onContextMenu={(e) => e.preventDefault()}
        >
            <button
                type="button"
                onClick={() => {
                    onEdit(event);
                    onClose();
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 bg-transparent border-0 text-[var(--cal-text)] hover:bg-[var(--cal-hover)] cursor-pointer"
            >
                <Edit3 size={14} className="text-[var(--cal-text-muted)]" />
                <span className="font-medium">Sửa lịch họp</span>
            </button>

            <button
                type="button"
                onClick={() => {
                    onDelete(event);
                    onClose();
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 bg-transparent border-0 text-rose-500 hover:bg-[var(--cal-hover)] cursor-pointer"
            >
                <Trash2 size={14} />
                <span className="font-medium">Xóa</span>
            </button>

            <div className="h-px bg-[var(--cal-border)] my-1.5" />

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
        </div>
    );
};
