import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { Check, ChevronDown, LayoutGrid, Sparkles } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';
import type { LayoutGeometry } from '@/types/layout';
import { getLayoutAliasNames, resolveLayoutGeometry } from '@/utils/layout';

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

function formatLayoutDisplayName(layout: string): string {
    if (layout === 'ac') return 'AI Adaptive (ac)';
    return layout;
}

const MiniLayoutGlyph: FC<{ layout: string; geometry?: LayoutGeometry; active: boolean }> = memo(
    ({ layout, geometry, active }) => {
        if (layout === 'ac') {
            return (
                <div style={styles.glyphFallback}>
                    <Sparkles size={14} color={active ? 'var(--text-accent)' : 'var(--text-muted)'} />
                </div>
            );
        }

        if (!geometry || !geometry.canvasWidth || !geometry.canvasHeight || geometry.rects.length === 0) {
            return (
                <div style={styles.glyphFallback}>
                    <LayoutGrid size={14} color={active ? 'var(--text-accent)' : 'var(--text-muted)'} />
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
                style={styles.glyphSvg}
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
    const [open, setOpen] = useState(false);
    const wrapRef = useRef<HTMLDivElement | null>(null);

    const currentAliases = useMemo(() => {
        if (!currentLayout) return new Set<string>();
        return new Set(getLayoutAliasNames(currentLayout).map((a) => a.trim().toLowerCase()));
    }, [currentLayout]);

    const allLayouts = useMemo(() => {
        const list = [...quickLayouts];
        if (
            currentLayout &&
            !list.some((item) => currentAliases.has(item.trim().toLowerCase()))
        ) {
            list.unshift(currentLayout);
        }
        return list;
    }, [currentAliases, currentLayout, quickLayouts]);

    useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (wrapRef.current && e.target instanceof Node && !wrapRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        window.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    const activeLabel = currentLayout || allLayouts[0] || 'Bố cục';

    return (
        <div
            ref={wrapRef}
            style={{
                position: 'relative',
                display: fullWidth ? 'flex' : 'inline-flex',
                width: fullWidth ? '100%' : undefined,
            }}
        >
            <button
                type="button"
                disabled={busy}
                aria-label="Chọn bố cục phòng họp"
                aria-haspopup="menu"
                aria-expanded={open}
                title="Đổi bố cục phòng họp"
                onClick={() => setOpen((v) => !v)}
                className={`ops-btn ops-btn--${size}`}
                style={{
                    ...styles.triggerBtn,
                    ...(fullWidth ? styles.triggerBtnFull : undefined),
                    borderColor: open ? 'var(--accent-primary)' : undefined,
                }}
            >
                <span style={styles.triggerLeft}>
                    <LayoutGrid size={size === 'xs' ? 11 : 12} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                    <span className="ops-tabular" style={styles.triggerLabel}>{activeLabel}</span>
                </span>
                <ChevronDown size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
            </button>

            {open && (
                <div
                    className="ops-popover"
                    role="menu"
                    aria-label="Danh sách bố cục phòng họp"
                    style={{
                        ...styles.popover,
                        ...(align === 'left' ? { left: 0, right: 'auto' } : undefined),
                    }}
                >
                    <div style={styles.popoverHead}>
                        <span>Bố cục phòng họp</span>
                        <span style={styles.popoverCount}>{allLayouts.length} mẫu</span>
                    </div>
                    <div style={styles.grid}>
                        {allLayouts.map((layout) => {
                            const isSelected = currentAliases.has(layout.trim().toLowerCase());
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
                                    style={{
                                        ...styles.tileBtn,
                                        ...(isSelected ? styles.tileBtnActive : undefined),
                                    }}
                                    title={formatLayoutDisplayName(layout)}
                                >
                                    <MiniLayoutGlyph
                                        layout={layout}
                                        geometry={resolveLayoutGeometry(layout, layoutGeometries, 0) ?? undefined}
                                        active={isSelected}
                                    />
                                    <span style={styles.tileLabel}>
                                        <span style={styles.tileLabelText}>{layout}</span>
                                        {isSelected && <Check size={10} color="var(--text-accent)" style={{ flexShrink: 0 }} />}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
};

export const SmartLayoutPicker = memo(SmartLayoutPickerComponent);

const styles: Record<string, CSSProperties> = {
    triggerBtn: {
        gap: 6,
        padding: '0 8px',
        fontWeight: 600,
    },
    triggerBtnFull: {
        width: '100%',
        justifyContent: 'space-between',
    },
    triggerLeft: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
    },
    triggerLabel: {
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
    popover: {
        position: 'absolute',
        right: 0,
        left: 'auto',
        top: 'calc(100% + 5px)',
        width: 342,
        maxWidth: 'calc(100vw / var(--ui-zoom, 1) - 24px)',
        maxHeight: 'calc(75vh / var(--ui-zoom, 1))',
        padding: 8,
        zIndex: Z_INDEX.popover,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    popoverHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 5,
        borderBottom: '1px solid var(--border-subtle)',
        fontSize: 11.5,
        fontWeight: 700,
        color: 'var(--text-primary)',
    },
    popoverCount: {
        fontSize: 10.5,
        fontWeight: 500,
        color: 'var(--text-muted)',
    },
    grid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: 5,
        maxHeight: 280,
        overflowY: 'auto',
    },
    tileBtn: {
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        padding: '6px 4px',
        borderRadius: 'var(--radius-sm)',
        border: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-secondary)',
        cursor: 'pointer',
        minWidth: 0,
    },
    tileBtnActive: {
        borderColor: 'var(--accent-primary)',
        backgroundColor: 'var(--surface-tab-active)',
        color: 'var(--text-primary)',
    },
    glyphSvg: {
        display: 'block',
        backgroundColor: 'var(--surface-stage)',
        border: '1px solid var(--border-default)',
        flexShrink: 0,
    },
    glyphFallback: {
        width: 44,
        height: 25,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--surface-stage)',
        border: '1px solid var(--border-default)',
        flexShrink: 0,
    },
    tileLabel: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        width: '100%',
        minWidth: 0,
        padding: '0 3px',
    },
    tileLabelText: {
        display: 'block',
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        textAlign: 'left',
        fontSize: 10.5,
        fontWeight: 600,
    },
};
