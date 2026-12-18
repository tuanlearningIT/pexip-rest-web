import {
    memo,
    useEffect,
    useLayoutEffect,
    useState,
    type FC,
    type KeyboardEvent as ReactKeyboardEvent,
    type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { ContextMenuActionItem, ContextMenuEntry } from './contextMenuTypes';

interface ContextMenuProps {
    x: number;
    y: number;
    items: ReadonlyArray<ContextMenuEntry>;
    menuRef: RefObject<HTMLDivElement | null>;
    onClose: () => void;
    ariaLabel?: string;
}

const MENU_MIN_W = 228;
const SUBMENU_MIN_W = 200;

export function computeContextMenuCoords(params: {
    x: number;
    y: number;
    zoom: number;
    viewportWidth: number;
    viewportHeight: number;
    menuWidth: number;
    menuHeight: number;
    margin: number;
    submenuWidth?: number;
}): { left: number; top: number; flipLeft: boolean } {
    const safeZoom = params.zoom > 0 ? params.zoom : 1;
    const vw = params.viewportWidth / safeZoom;
    const vh = params.viewportHeight / safeZoom;
    const margin = params.margin;
    const w = params.menuWidth;
    const h = params.menuHeight;
    const rawX = params.x / safeZoom;
    const rawY = params.y / safeZoom;

    const left =
        rawX + w <= vw - margin
            ? Math.max(margin, Math.round(rawX))
            : rawX - w >= margin
              ? Math.round(rawX - w)
              : Math.max(margin, Math.round(vw - w - margin));

    // Lật lên trên nếu đủ chỗ; nếu viewport hẹp thì neo sát đáy (vh - h - margin) thay vì bật lên mép trên
    const top =
        rawY + h <= vh - margin
            ? Math.max(margin, Math.round(rawY))
            : rawY - h >= margin
              ? Math.round(rawY - h)
              : Math.max(margin, Math.round(vh - h - margin));

    const flipLeft = left + w + (params.submenuWidth ?? SUBMENU_MIN_W) > vw - margin;
    return { left, top, flipLeft };
}

function isActionEntry(entry: ContextMenuEntry): entry is ContextMenuActionItem {
    return !entry.kind || entry.kind === 'action';
}

export const ContextMenu: FC<ContextMenuProps> = memo(
    ({ x, y, items, menuRef, onClose, ariaLabel = 'Trình đơn ngữ cảnh' }) => {
        const [coords, setCoords] = useState<{ left: number; top: number; flipLeft: boolean }>(() => {
            const zoom = typeof window !== 'undefined' ? getCurrentUiZoom() : 1;
            return { left: Math.round(x / zoom), top: Math.round(y / zoom), flipLeft: false };
        });
        const [openSubId, setOpenSubId] = useState<string | null>(null);
        const [activeIdx, setActiveIdx] = useState<number>(-1);

        useLayoutEffect(() => {
            const el = menuRef.current;
            if (!el || typeof window === 'undefined') return;
            const next = computeContextMenuCoords({
                x,
                y,
                zoom: getCurrentUiZoom(),
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                menuWidth: el.offsetWidth || MENU_MIN_W,
                menuHeight: el.offsetHeight || 220,
                margin: POPOVER_BOUNDS.viewportMargin,
                submenuWidth: SUBMENU_MIN_W,
            });

            setCoords((prev) =>
                prev.left === next.left && prev.top === next.top && prev.flipLeft === next.flipLeft
                    ? prev
                    : next
            );
        }, [items, menuRef, x, y]);

        useEffect(() => {
            menuRef.current?.focus();
        }, [menuRef]);

        const enabledIndices = items
            .map((it, idx) => (isActionEntry(it) && !it.disabled ? idx : -1))
            .filter((idx) => idx >= 0);

        const handleKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
            if (enabledIndices.length === 0) return;
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                const pos = enabledIndices.indexOf(activeIdx);
                const next = enabledIndices[(pos + 1) % enabledIndices.length];
                setActiveIdx(next);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const pos = enabledIndices.indexOf(activeIdx);
                const next =
                    enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
                setActiveIdx(next);
            } else if (e.key === 'Enter' && activeIdx >= 0) {
                const target = items[activeIdx];
                if (target && isActionEntry(target) && !target.disabled) {
                    e.preventDefault();
                    if (target.children && target.children.length > 0) {
                        setOpenSubId((cur) => (cur === target.id ? null : target.id));
                    } else if (target.onSelect) {
                        target.onSelect();
                        onClose();
                    }
                }
            }
        };

        if (typeof document === 'undefined' || items.length === 0) return null;

        return createPortal(
            <div
                ref={menuRef}
                role="menu"
                tabIndex={-1}
                aria-label={ariaLabel}
                onKeyDown={handleKeyDown}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                    left: coords.left,
                    top: coords.top,
                    minWidth: MENU_MIN_W,
                    maxHeight: 'calc(100dvh / var(--ui-zoom, 1) - 16px)',
                    zIndex: Z_INDEX.popover,
                }}
                className="ops-popover fixed py-1 flex flex-col overflow-visible outline-none select-none"
            >
                {items.map((entry, idx) => {
                    if (entry.kind === 'divider') {
                        return (
                            <div
                                key={entry.id}
                                role="separator"
                                className="h-px bg-[var(--border-subtle)] my-1 mx-1.5"
                            />
                        );
                    }
                    if (entry.kind === 'header') {
                        return (
                            <div
                                key={entry.id}
                                title={entry.label}
                                className="px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate max-w-[260px]"
                            >
                                {entry.label}
                            </div>
                        );
                    }

                    const hasSub = Boolean(entry.children && entry.children.length > 0);
                    const isSubOpen = hasSub && openSubId === entry.id && !entry.disabled;
                    const isHighlighted = activeIdx === idx;

                    return (
                        <div
                            key={entry.id}
                            className="relative"
                            onMouseEnter={() => {
                                setActiveIdx(idx);
                                setOpenSubId(hasSub && !entry.disabled ? entry.id : null);
                            }}
                        >
                            <button
                                type="button"
                                role="menuitem"
                                aria-disabled={entry.disabled || undefined}
                                aria-haspopup={hasSub ? 'menu' : undefined}
                                aria-expanded={hasSub ? isSubOpen : undefined}
                                title={entry.tooltip || entry.label}
                                onClick={() => {
                                    if (entry.disabled) return;
                                    if (hasSub) {
                                        setOpenSubId((cur) => (cur === entry.id ? null : entry.id));
                                        return;
                                    }
                                    entry.onSelect?.();
                                    onClose();
                                }}
                                className={`ops-menu-item ${
                                    entry.danger && !entry.disabled ? 'ops-menu-item--danger' : ''
                                } flex items-center justify-between gap-2.5 w-full px-2.5 py-1.5 border-0 text-left text-[12px] font-medium ${
                                    isHighlighted && !entry.disabled
                                        ? entry.danger
                                            ? 'bg-[var(--badge-red-bg)]'
                                            : 'bg-[var(--surface-tab-hover)]'
                                        : 'bg-transparent'
                                } ${
                                    entry.disabled
                                        ? 'opacity-45 cursor-not-allowed text-[var(--text-muted)]'
                                        : entry.danger
                                          ? 'text-[var(--badge-red-text)] cursor-pointer'
                                          : 'text-[var(--text-primary)] cursor-pointer'
                                }`}
                            >
                                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                                    {entry.icon && (
                                        <span
                                            className={`inline-flex shrink-0 ${
                                                entry.danger && !entry.disabled
                                                    ? 'text-[var(--badge-red-text)]'
                                                    : 'text-[var(--text-muted)]'
                                            }`}
                                        >
                                            {entry.icon}
                                        </span>
                                    )}
                                    <span className="truncate">{entry.label}</span>
                                </span>
                                <span className="inline-flex items-center gap-1.5 shrink-0">
                                    {entry.hint && (
                                        <span className="ops-tabular text-[10.5px] font-semibold text-[var(--text-dim)]">
                                            {entry.hint}
                                        </span>
                                    )}
                                    {hasSub && <ChevronRight size={12} className="text-[var(--text-dim)]" />}
                                </span>
                            </button>

                            {isSubOpen && entry.children && (
                                <div
                                    role="menu"
                                    style={{
                                        minWidth: SUBMENU_MIN_W,
                                        maxHeight: 280,
                                        zIndex: Z_INDEX.popover + 1,
                                    }}
                                    className={`ops-popover absolute top-0 py-1 flex flex-col overflow-y-auto ${
                                        coords.flipLeft ? 'right-full mr-0.5' : 'left-full ml-0.5'
                                    }`}
                                >
                                    {entry.children.map((sub) => {
                                        if (sub.kind === 'divider') {
                                            return (
                                                <div
                                                    key={sub.id}
                                                    role="separator"
                                                    className="h-px bg-[var(--border-subtle)] my-1 mx-1.5"
                                                />
                                            );
                                        }
                                        if (sub.kind === 'header') {
                                            return (
                                                <div
                                                    key={sub.id}
                                                    title={sub.label}
                                                    className="px-2.5 py-1 text-[10px] font-bold uppercase text-[var(--text-muted)] truncate"
                                                >
                                                    {sub.label}
                                                </div>
                                            );
                                        }
                                        return (
                                            <button
                                                key={sub.id}
                                                type="button"
                                                role="menuitem"
                                                aria-disabled={sub.disabled || undefined}
                                                title={sub.tooltip || sub.label}
                                                onClick={() => {
                                                    if (sub.disabled) return;
                                                    sub.onSelect?.();
                                                    onClose();
                                                }}
                                                className={`ops-menu-item ${
                                                    sub.danger && !sub.disabled
                                                        ? 'ops-menu-item--danger'
                                                        : ''
                                                } flex items-center justify-between gap-2 w-full px-2.5 py-1.5 border-0 bg-transparent text-left text-[12px] font-medium ${
                                                    sub.disabled
                                                        ? 'opacity-45 cursor-not-allowed text-[var(--text-muted)]'
                                                        : sub.danger
                                                          ? 'text-[var(--badge-red-text)] cursor-pointer'
                                                          : 'text-[var(--text-primary)] cursor-pointer'
                                                }`}
                                            >
                                                <span className="inline-flex items-center gap-2 truncate">
                                                    {sub.icon && (
                                                        <span
                                                            className={`inline-flex shrink-0 ${
                                                                sub.danger && !sub.disabled
                                                                    ? 'text-[var(--badge-red-text)]'
                                                                    : 'text-[var(--text-muted)]'
                                                            }`}
                                                        >
                                                            {sub.icon}
                                                        </span>
                                                    )}
                                                    <span className="truncate">{sub.label}</span>
                                                </span>
                                                {sub.hint && (
                                                    <span className="ops-tabular text-[10.5px] text-[var(--text-dim)] shrink-0">
                                                        {sub.hint}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>,
            document.body
        );
    }
);
