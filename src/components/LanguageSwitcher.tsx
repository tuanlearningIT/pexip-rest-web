import { useEffect, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { getAppLocale, setAppLocale, type AppLocale } from '@/i18n';
import { Z_INDEX } from '@/styles/zIndex';

export interface LanguageSwitcherProps {
    variant?: 'brandbar' | 'surface' | 'calendar';
    compact?: boolean;
}

const LOCALE_OPTIONS: ReadonlyArray<{ code: AppLocale; label: string }> = [
    { code: 'vi', label: 'Tiếng Việt' },
    { code: 'en', label: 'English' },
];

export const LanguageSwitcher: FC<LanguageSwitcherProps> = ({
    variant = 'brandbar',
    compact = false,
}) => {
    const { t, i18n } = useTranslation();
    const active: AppLocale = i18n.language === 'en' ? 'en' : getAppLocale();
    const [open, setOpen] = useState(false);
    const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 0, right: 8 });
    const triggerRef = useRef<HTMLButtonElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            const target = e.target;
            if (
                target instanceof Node &&
                !triggerRef.current?.contains(target) &&
                !menuRef.current?.contains(target)
            ) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        const onClose = () => setOpen(false);
        window.addEventListener('mousedown', onDown);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', onClose);
        window.addEventListener('scroll', onClose, true);
        return () => {
            window.removeEventListener('mousedown', onDown);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onClose);
            window.removeEventListener('scroll', onClose, true);
        };
    }, [open]);

    const toggleOpen = () => {
        if (open) {
            setOpen(false);
            return;
        }
        const rect = triggerRef.current?.getBoundingClientRect();
        if (rect) {
            const zoom = getCurrentUiZoom();
            const vh = window.innerHeight / zoom;
            const vw = window.innerWidth / zoom;
            setMenuPos({
                top: Math.min(vh - 96, rect.bottom / zoom + 4),
                right: Math.max(8, vw - rect.right / zoom),
            });
        }
        setOpen(true);
    };

    const selectLocale = (next: AppLocale) => {
        setOpen(false);
        if (next !== active) {
            void setAppLocale(next);
        }
    };

    const isBrandbar = variant === 'brandbar';
    const isCalendar = variant === 'calendar';
    const triggerClass = isCalendar
        ? 'inline-flex items-center gap-1 h-8 px-2.5 border border-[var(--cal-border)] bg-[var(--cal-cell)] text-[var(--cal-text)] hover:bg-[var(--cal-hover)] text-[11px] font-bold cursor-pointer shrink-0'
        : `inline-flex items-center justify-center gap-1 text-[11px] font-bold tracking-[0.02em] cursor-pointer shrink-0 border rounded-[var(--radius-sm)] ${
              isBrandbar
                  ? `h-[26px] ${compact ? 'px-1.5' : 'px-[7px]'} bg-[var(--rmx-brandbar-btn-bg)] border-[var(--rmx-brandbar-btn-border)] text-[var(--rmx-brandbar-fg)]`
                  : `h-7 ${compact ? 'px-2' : 'px-[9px]'} bg-[var(--surface-panel)] border-[var(--border-default)] text-[var(--text-primary)]`
          }`;

    return (
        <>
            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-label={t('app.languageLabel')}
                title={active === 'vi' ? t('app.switchToEn') : t('app.switchToVi')}
                onClick={toggleOpen}
                className={triggerClass}
            >
                <span>{active.toUpperCase()}</span>
                <ChevronDown
                    size={11}
                    style={{
                        flexShrink: 0,
                        opacity: 0.78,
                        transform: open ? 'rotate(180deg)' : undefined,
                        transition: 'transform 0.14s ease',
                    }}
                />
            </button>

            {open &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        aria-label={t('app.languageLabel')}
                        className="ops-popover fixed min-w-[148px] p-1 flex flex-col gap-0.5"
                        style={{
                            top: menuPos.top,
                            right: menuPos.right,
                            zIndex: Z_INDEX.popover + 20,
                        }}
                    >
                        {LOCALE_OPTIONS.map(({ code, label }) => {
                            const selected = active === code;
                            return (
                                <button
                                    key={code}
                                    type="button"
                                    role="option"
                                    aria-selected={selected}
                                    className={`flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 rounded-[var(--radius-xs)] text-xs cursor-pointer text-left ${
                                        selected
                                            ? 'bg-[var(--surface-tab-active)] text-[var(--text-accent)] font-bold'
                                            : 'bg-transparent text-[var(--text-primary)] font-medium hover:bg-[var(--surface-tab-hover)]'
                                    }`}
                                    onClick={() => selectLocale(code)}
                                >
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="ops-mono text-[10px] font-bold px-1 py-px rounded-[var(--radius-xs)] bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                                            {code.toUpperCase()}
                                        </span>
                                        <span>{label}</span>
                                    </span>
                                    {selected && (
                                        <Check size={12} className="text-[var(--text-accent)] shrink-0" />
                                    )}
                                </button>
                            );
                        })}
                    </div>,
                    document.body
                )}
        </>
    );
};
