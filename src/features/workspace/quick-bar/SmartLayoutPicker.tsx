import { memo, useMemo, type CSSProperties, type FC } from 'react';
import { ChevronDown, LayoutGrid } from 'lucide-react';
import { Z_INDEX } from '@/styles/zIndex';

const PRIMARY_LAYOUT_ORDER = ['1:7', '2:21', '2x2', '3x3', 'ac'];

interface SmartLayoutPickerProps {
    busy: boolean;
    currentLayout: string;
    quickLayouts: string[];
    menuOpen: boolean;
    onToggleMenu: () => void;
    onCloseMenu: () => void;
    onSelectLayout: (layout: string) => void;
}

const SmartLayoutPickerComponent: FC<SmartLayoutPickerProps> = ({
    busy,
    currentLayout,
    quickLayouts,
    menuOpen,
    onToggleMenu,
    onCloseMenu,
    onSelectLayout,
}) => {
    const { pinnedButtons, overflowLayouts } = useMemo(() => {
        const primaries = PRIMARY_LAYOUT_ORDER.filter((l) => quickLayouts.includes(l));
        const base = primaries.length >= 3 ? primaries : quickLayouts.slice(0, 5);
        const visible = [...base];
        if (currentLayout && !visible.includes(currentLayout)) {
            visible.push(currentLayout);
        }
        const extra = quickLayouts.filter((l) => !visible.includes(l));
        return { pinnedButtons: visible, overflowLayouts: extra };
    }, [currentLayout, quickLayouts]);

    return (
        <>
            <LayoutGrid size={12} color="var(--text-dim)" style={{ flexShrink: 0 }} />
            <div className="ops-segmented">
                {pinnedButtons.map((layout) => {
                    const isCurrent = currentLayout === layout;
                    return (
                        <button
                            key={layout}
                            type="button"
                            disabled={busy}
                            onClick={() => onSelectLayout(layout)}
                            className={`ops-segmented__btn${isCurrent ? ' ops-segmented__btn--active' : ''}`}
                            style={{ padding: '3px 7px', fontSize: 11 }}
                        >
                            {layout}
                        </button>
                    );
                })}
            </div>
            {overflowLayouts.length > 0 && (
                <div style={{ position: 'relative' }}>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onToggleMenu}
                        className={`ops-btn ops-btn--xs ${menuOpen ? 'ops-btn--sky-soft' : ''}`}
                        title="Chọn thêm layout mở rộng & tùy chỉnh của Pexip"
                    >
                        Khác <ChevronDown size={11} />
                    </button>
                    {menuOpen && (
                        <div className="ops-popover" style={styles.layoutDropdown}>
                            <div style={styles.layoutDropdownTitle}>Bố cục mở rộng &amp; Tùy chỉnh</div>
                            <div style={styles.layoutGrid}>
                                {overflowLayouts.map((layout) => {
                                    const isCurrent = currentLayout === layout;
                                    const isLongName = layout.length > 10;
                                    return (
                                        <button
                                            key={layout}
                                            type="button"
                                            disabled={busy}
                                            title={layout}
                                            onClick={() => {
                                                onCloseMenu();
                                                onSelectLayout(layout);
                                            }}
                                            className={`ops-btn ops-btn--xs ${isCurrent ? 'ops-btn--sky-soft' : ''}`}
                                            style={{
                                                ...styles.layoutOptionBtn,
                                                gridColumn: isLongName ? '1 / -1' : undefined,
                                            }}
                                        >
                                            <span style={styles.layoutOptionLabel}>{layout}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </>
    );
};

export const SmartLayoutPicker = memo(SmartLayoutPickerComponent);

const styles: Record<string, CSSProperties> = {
    layoutDropdown: {
        position: 'absolute',
        left: 0,
        top: 'calc(100% + 6px)',
        width: 300,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: '60vh',
        overflowY: 'auto',
        padding: 10,
        zIndex: Z_INDEX.popover,
    },
    layoutDropdownTitle: {
        fontSize: 10.5,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
        color: 'var(--text-muted)',
        marginBottom: 7,
    },
    layoutGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: 5,
    },
    layoutOptionBtn: {
        justifyContent: 'flex-start',
        width: '100%',
        minWidth: 0,
        overflow: 'hidden',
    },
    layoutOptionLabel: {
        display: 'block',
        minWidth: 0,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
    },
};
