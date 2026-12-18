import { useEffect, useRef, type FC } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { PinMenuState } from './participantTableTypes';

interface ParticipantPinMenuProps {
    menu: PinMenuState;
    totalSlots: number;
    mainSlotCount: number;
    onSelectSlot: (uuid: string, slotIndex: number) => void;
    onClose: () => void;
}

export const ParticipantPinMenu: FC<ParticipantPinMenuProps> = ({
    menu,
    totalSlots,
    mainSlotCount,
    onSelectSlot,
    onClose,
}) => {
    const { t } = useTranslation();
    const pinMenuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const onMouseDown = (e: MouseEvent) => {
            if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) {
                return;
            }
            onClose();
        };
        const onScroll = (e: Event) => {
            if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) {
                return;
            }
            onClose();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('scroll', onScroll, { capture: true, passive: true });
        window.addEventListener('resize', onClose, { passive: true });
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('scroll', onScroll, { capture: true });
            window.removeEventListener('resize', onClose);
            window.removeEventListener('keydown', onKey);
        };
    }, [onClose]);

    const zoom = getCurrentUiZoom();

    return createPortal(
        <div
            ref={pinMenuRef}
            className="ops-panel ops-popover fixed w-[200px] max-h-[220px] overflow-y-auto p-2 shadow-[var(--shadow-popover)]"
            style={{
                left: Math.max(
                    POPOVER_BOUNDS.viewportMargin,
                    Math.min(menu.left, window.innerWidth / zoom - POPOVER_BOUNDS.pinMenuWidth)
                ),
                top: Math.max(
                    POPOVER_BOUNDS.viewportMargin,
                    Math.min(menu.top, window.innerHeight / zoom - POPOVER_BOUNDS.pinMenuHeight)
                ),
                zIndex: Z_INDEX.popover,
            }}
            onMouseDown={(e) => e.stopPropagation()}
        >
            <div className="text-[10.5px] font-bold text-[var(--text-secondary)] mb-1.5 truncate">
                {t('participants.pinMenuHeader', { label: menu.label })}
            </div>
            <div className="grid grid-cols-4 gap-1">
                {Array.from({ length: totalSlots }, (_, idx) => (
                    <button
                        key={idx}
                        type="button"
                        className={`ops-btn ops-btn--xs justify-center font-bold${
                            idx < mainSlotCount ? ' ops-btn--sky-soft' : ''
                        }`}
                        onClick={() => {
                            onSelectSlot(menu.uuid, idx);
                            onClose();
                        }}
                    >
                        #{idx + 1}
                    </button>
                ))}
            </div>
        </div>,
        document.body
    );
};
