import { memo, useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, LayoutGrid, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentUiZoom } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { LayoutGeometry } from '@/types/layout';
import { getLayoutAliasNames, resolveLayoutGeometry } from '@/utils/layout';
import { safeTrim } from '@/utils/formatters';

export interface SmartLayoutPickerProps {
    busy: boolean;
    currentLayout: string;
    quickLayouts: string[];
    layoutGeometries?: Record<string, LayoutGeometry>;
    onSelectLayout: (layout: string) => void;
    align?: 'left' | 'right';
    size?: 'sm' | 'xs';
    fullWidth?: boolean;
}

const MiniLayoutGlyph: FC<{ layout: string; geometry?: LayoutGeometry; active: boolean }> = memo(
    ({ layout, geometry, active }) => {
        if (layout === 'ac') {
            return (
                <div className="w-[44px] h-[25px] flex items-center justify-center bg-[var(--surface-stage)] border border-[var(--border-default)] shrink-0">
                    <Sparkles size={14} className={active ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'} />
                </div>
            );
        }

        if (!geometry || !geometry.canvasWidth || !geometry.canvasHeight || geometry.rects.length === 0) {
            return (
                <div className="w-[44px] h-[25px] flex items-center justify-center bg-[var(--surface-stage)] border border-[var(--border-default)] shrink-0">
                    <LayoutGrid size={14} className={active ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'} />
                </div>
            );
        }

        const x0 = geometry.canvasX ?? 0;
        const y0 = geometry.canvasY ?? 0;
        const w = geometry.canvasWidth;
        const h = geometry.canvasHeight;
        const gap = Math.max(w, h) * 0.015;
        const maxArea = Math.max(...geometry.rects.map((r) => r.width * r.height));

        return (
            <svg
                viewBox={`${x0} ${y0} ${w} ${h}`}
                width="44"
                height="25"
                className="block bg-[var(--surface-stage)] border border-[var(--border-default)] shrink-0"
                aria-hidden="true"
            >
                {geometry.rects.map((r, idx) => {
                    const isMainTile = r.width * r.height >= maxArea * 0.92;
                    return (
                        <rect
                            key={r.slot ?? idx}
                            x={r.x + gap}
                            y={r.y + gap}
                            width={Math.max(1, r.width - gap * 2)}
                            height={Math.max(1, r.height - gap * 2)}
                            fill={
                                active
                                    ? isMainTile
                                        ? 'var(--accent-primary)'
                                        : 'color-mix(in srgb, var(--accent-primary) 42%, var(--surface-panel))'
                                    : isMainTile
                                        ? 'var(--text-muted)'
                                        : 'var(--border-strong)'
                            }
                        />
                    );
                })}
            </svg>
        );
    }
);

const SmartLayoutPickerComponent: FC<SmartLayoutPickerProps> = ({
    busy,
    currentLayout,
    quickLayouts,
    layoutGeometries,
    onSelectLayout,
    align = 'right',
    size = 'sm',
    fullWidth = false,
}) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [popoverPos, setPopoverPos] = useState<{ left: number; top?: number; bottom?: number }>({
        left: 0,
        top: 0,
    });
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const popoverRef = useRef<HTMLDivElement | null>(null);

    const currentAliases = useMemo(() => {
        if (!currentLayout) return new Set<string>();
        return new Set(getLayoutAliasNames(currentLayout).map((a) => safeTrim(a).toLowerCase()).filter(Boolean));
    }, [currentLayout]);

    const allLayouts = useMemo(() => {
        const list = [...quickLayouts];
        if (
            currentLayout &&
            !list.some((item) => currentAliases.has(safeTrim(item).toLowerCase()))
        ) {
            list.unshift(currentLayout);
        }
        return list;
    }, [currentAliases, currentLayout, quickLayouts]);

    const updatePosition = useCallback(() => {
        const el = wrapRef.current;
        if (!el) return;
        const zoom = getCurrentUiZoom();
        const rect = el.getBoundingClientRect();
        const rLeft = rect.left / zoom;
        const rRight = rect.right / zoom;
        const rTop = rect.top / zoom;
        const rBottom = rect.bottom / zoom;
        const popW = 342;
        const popMaxH = 340;
        const vw = window.innerWidth / zoom;
        const vh = window.innerHeight / zoom;
        let left = align === 'left' ? rLeft : rRight - popW;
        left = Math.max(12, Math.min(vw - popW - 12, left));
        const spaceBelow = vh - rBottom - 10;
        const spaceAbove = rTop - 10;
        if (spaceBelow < popMaxH && spaceAbove > spaceBelow) {
            setPopoverPos({ left, bottom: vh - rTop + 5 });
        } else {
            setPopoverPos({ left, top: rBottom + 5 });
        }
    }, [align]);

    useEffect(() => {
        if (!open) return;
        updatePosition();
        const onDocClick = (e: MouseEvent) => {
            const target = e.target;
            if (!(target instanceof Node)) return;
            if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
            setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', updatePosition, { passive: true });
        window.addEventListener('scroll', updatePosition, { capture: true, passive: true });
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, { capture: true });
        };
    }, [open, updatePosition]);

    const activeLabel = currentLayout || allLayouts[0] || t('mosaic.layoutFallback');

    return (
        <div
            ref={wrapRef}
            className={`relative ${fullWidth ? 'flex w-full' : 'inline-flex'}`}
        >
            <button
                type="button"
                disabled={busy}
                aria-label={t('mosaic.pickerTriggerAria')}
                aria-haspopup="menu"
                aria-expanded={open}
                title={t('mosaic.pickerTriggerTitle', { layout: activeLabel })}
                onClick={() => {
                    if (!open) updatePosition();
                    setOpen((v) => !v);
                }}
                className={`ops-btn ops-btn--${size} gap-1.5 px-2 font-semibold !justify-between ${
                    fullWidth ? 'w-full' : 'rmx-layout-picker-btn'
                } ${open ? 'border-[var(--accent-primary)]' : ''}`}
            >
                <span className="inline-flex items-center gap-[5px] min-w-0">
                    <LayoutGrid size={size === 'xs' ? 11 : 12} className="text-[var(--text-secondary)] shrink-0" />
                    <span className="ops-tabular truncate ops-cmd-label">{activeLabel}</span>
                </span>
                <ChevronDown size={11} className="ops-cmd-chevron text-[var(--text-dim)] shrink-0" />
            </button>

            {open &&
                createPortal(
                    <div
                        ref={popoverRef}
                        className="ops-popover fixed w-[342px] p-2 flex flex-col gap-1.5 rounded-none"
                        role="menu"
                        aria-label={t('mosaic.pickerListAria')}
                        style={{
                            left: popoverPos.left,
                            top: popoverPos.top,
                            bottom: popoverPos.bottom,
                            zIndex: Z_INDEX.popover + 20,
                            maxWidth: 'calc(100vw - 24px)',
                            maxHeight: '75vh',
                            borderRadius: 0,
                        }}
                    >
                        <div className="flex items-center justify-between pb-[5px] border-b border-[var(--border-subtle)] text-[11.5px] font-bold text-[var(--text-primary)]">
                            <span>{t('mosaic.pickerHeader')}</span>
                            <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
                                {t('mosaic.templateCount', { count: allLayouts.length })}
                            </span>
                        </div>
                        <div className="grid grid-cols-3 gap-[5px] max-h-[280px] overflow-y-auto">
                            {allLayouts.map((layout) => {
                                const isSelected = currentAliases.has(safeTrim(layout).toLowerCase());
                                return (
                                    <button
                                        key={layout}
                                        type="button"
                                        disabled={busy}
                                        role="menuitemradio"
                                        aria-checked={isSelected}
                                        onClick={() => {
                                            setOpen(false);
                                            if (!isSelected) onSelectLayout(layout);
                                        }}
                                        className={`flex flex-col items-center justify-center gap-1 px-1 py-1.5 border cursor-pointer min-w-0 ${
                                            isSelected
                                                ? 'border-[var(--accent-primary)] bg-[var(--surface-tab-active)] text-[var(--text-primary)]'
                                                : 'border-[var(--border-subtle)] bg-[var(--surface-sub)] text-[var(--text-secondary)]'
                                        }`}
                                        title={layout === 'ac' ? t('mosaic.adaptiveLabel') : layout}
                                    >
                                        <MiniLayoutGlyph
                                            layout={layout}
                                            geometry={resolveLayoutGeometry(layout, layoutGeometries, 0) ?? undefined}
                                            active={isSelected}
                                        />
                                        <span className="flex items-center justify-center gap-[3px] w-full min-w-0 px-[3px]">
                                            <span className="block min-w-0 truncate text-left text-[10.5px] font-semibold">
                                                {layout}
                                            </span>
                                            {isSelected && <Check size={10} className="text-[var(--text-accent)] shrink-0" />}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
};

export const SmartLayoutPicker = memo(SmartLayoutPickerComponent);
