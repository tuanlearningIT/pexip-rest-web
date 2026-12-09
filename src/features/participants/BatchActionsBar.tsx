import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type FC } from 'react';
import { createPortal } from 'react-dom';
import {
    ChevronDown,
    Mic,
    MicOff,
    Monitor,
    MonitorOff,
    PhoneOff,
    ShieldCheck,
    User,
    Users,
    Video,
    VideoOff,
    X,
} from 'lucide-react';
import type { Role } from '@contracts/cluster';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { BatchParticipantAction, QuickSelectMode } from '@/types/pexip';

const LARGE_BATCH_CONFIRM_THRESHOLD = 20;

interface BatchActionsBarProps {
    busy: boolean;
    selectedUuids: string[];
    filteredCount: number;
    guestCount: number;
    hostCount: number;
    unmutedCount: number;
    poorCount: number;
    raisedHandCount: number;
    onQuickSelect: (mode: QuickSelectMode) => void;
    onClearSelection: () => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
}

export const BatchActionsBar: FC<BatchActionsBarProps> = memo(
    ({
        busy,
        selectedUuids,
        filteredCount,
        guestCount,
        hostCount,
        unmutedCount,
        poorCount,
        raisedHandCount,
        onQuickSelect,
        onClearSelection,
        onBatchAction,
        onSetRoleParticipants,
    }) => {
        const [menuOpen, setMenuOpen] = useState(false);
        const [menuPos, setMenuPos] = useState<{
            left: number;
            top?: number;
            bottom?: number;
            maxHeight: number;
        } | null>(null);
        const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
        const menuPopoverRef = useRef<HTMLDivElement | null>(null);
        const hasSelection = selectedUuids.length > 0;

        const computeMenuPosition = useCallback(() => {
            const btn = triggerBtnRef.current;
            if (!btn) return null;
            const zoom = getCurrentUiZoom();
            const rect = btn.getBoundingClientRect();
            const top = rect.top / zoom;
            const bottom = rect.bottom / zoom;
            const leftRaw = rect.left / zoom;
            const viewW = window.innerWidth / zoom;
            const viewH = window.innerHeight / zoom;
            const margin = POPOVER_BOUNDS.viewportMargin;
            const estimatedHeight = POPOVER_BOUNDS.batchMenuHeight;
            const spaceBelow = viewH - bottom - margin;
            const spaceAbove = top - margin;
            const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
            const left = Math.max(margin, Math.min(leftRaw, viewW - 225 - margin));

            if (openUpward) {
                return {
                    left,
                    bottom: Math.round(viewH - top + 4),
                    maxHeight: Math.max(120, Math.floor(spaceAbove - 4)),
                };
            }
            return {
                left,
                top: Math.round(bottom + 4),
                maxHeight: Math.max(120, Math.floor(spaceBelow - 4)),
            };
        }, []);

        const handleToggleMenu = useCallback(() => {
            if (menuOpen) {
                setMenuOpen(false);
                return;
            }
            setMenuPos(computeMenuPosition());
            setMenuOpen(true);
        }, [computeMenuPosition, menuOpen]);

        useEffect(() => {
            if (!menuOpen) return;
            const onDocMouseDown = (e: MouseEvent) => {
                const target = e.target;
                if (!(target instanceof Node)) return;
                if (
                    triggerBtnRef.current?.contains(target) ||
                    menuPopoverRef.current?.contains(target)
                ) {
                    return;
                }
                setMenuOpen(false);
            };
            const onKeyDown = (e: KeyboardEvent) => {
                if (e.key === 'Escape') {
                    e.stopPropagation();
                    setMenuOpen(false);
                }
            };
            let rafId = 0;
            const onViewportChange = () => {
                if (rafId) return;
                rafId = window.requestAnimationFrame(() => {
                    rafId = 0;
                    const next = computeMenuPosition();
                    if (next) setMenuPos(next);
                });
            };
            document.addEventListener('mousedown', onDocMouseDown);
            window.addEventListener('keydown', onKeyDown);
            window.addEventListener('resize', onViewportChange, { passive: true });
            window.addEventListener('scroll', onViewportChange, { capture: true, passive: true });
            return () => {
                if (rafId) window.cancelAnimationFrame(rafId);
                document.removeEventListener('mousedown', onDocMouseDown);
                window.removeEventListener('keydown', onKeyDown);
                window.removeEventListener('resize', onViewportChange);
                window.removeEventListener('scroll', onViewportChange, true);
            };
        }, [computeMenuPosition, menuOpen]);

        const triggerAction = (action: BatchParticipantAction, label: string) => {
            if (!hasSelection) return;
            if (action === 'disconnect') {
                if (!window.confirm(`Ngắt kết nối ${selectedUuids.length} điểm cầu đang chọn?`)) {
                    return;
                }
                onBatchAction(selectedUuids, action);
                onClearSelection();
                return;
            }
            if (
                selectedUuids.length >= LARGE_BATCH_CONFIRM_THRESHOLD &&
                !window.confirm(`Xác nhận "${label}" cho ${selectedUuids.length} điểm cầu đang chọn?`)
            ) {
                return;
            }
            onBatchAction(selectedUuids, action);
        };

        const triggerRoleChange = (role: Role, label: string) => {
            if (!hasSelection || !onSetRoleParticipants) return;
            if (
                selectedUuids.length >= LARGE_BATCH_CONFIRM_THRESHOLD &&
                !window.confirm(`Xác nhận "${label}" cho ${selectedUuids.length} điểm cầu đang chọn?`)
            ) {
                return;
            }
            onSetRoleParticipants(selectedUuids, role);
        };

        const pickQuickOption = (mode: QuickSelectMode) => {
            onQuickSelect(mode);
            setMenuOpen(false);
        };

        return (
            <div style={styles.bar} role="toolbar" aria-label="Thao tác nhanh điểm cầu">
                <div style={{ position: 'relative', display: 'inline-flex' }}>
                    <button
                        ref={triggerBtnRef}
                        type="button"
                        disabled={filteredCount === 0}
                        onClick={handleToggleMenu}
                        className={`ops-btn ops-btn--xs ${menuOpen ? 'ops-btn--sky-soft' : ''}`}
                        style={styles.quickBtn}
                        title="Tùy chọn chọn nhanh (Guest, Đang mở mic, Kém, Đảo chọn...)"
                        aria-label="Chọn nhanh điểm cầu"
                        aria-expanded={menuOpen}
                        aria-haspopup="menu"
                    >
                        <Users size={12} />
                        <ChevronDown size={10} />
                    </button>

                    {menuOpen &&
                        menuPos &&
                        createPortal(
                            <div
                                ref={menuPopoverRef}
                                className="ops-popover"
                                style={{
                                    ...styles.quickMenu,
                                    left: menuPos.left,
                                    top: menuPos.top,
                                    bottom: menuPos.bottom,
                                    maxHeight: menuPos.maxHeight,
                                }}
                                role="menu"
                            >
                            <button
                                type="button"
                                role="menuitem"
                                disabled={filteredCount === 0}
                                onClick={() => pickQuickOption('all')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Chọn tất cả đang lọc</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {filteredCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={guestCount === 0}
                                onClick={() => pickQuickOption('guests')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Chỉ chọn Guest</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {guestCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={hostCount === 0}
                                onClick={() => pickQuickOption('hosts')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Chỉ chọn Host</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {hostCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={unmutedCount === 0}
                                onClick={() => pickQuickOption('unmuted')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Đang mở mic (chưa tắt tiếng)</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {unmutedCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={poorCount === 0}
                                onClick={() => pickQuickOption('poor')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Chất lượng kém</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {poorCount}
                                </span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={raisedHandCount === 0}
                                onClick={() => pickQuickOption('raised_hand')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Đang giơ tay</span>
                                <span className="ops-tabular" style={styles.menuCount}>
                                    {raisedHandCount}
                                </span>
                            </button>
                            <div style={styles.menuDivider} />
                            <button
                                type="button"
                                role="menuitem"
                                disabled={filteredCount === 0}
                                onClick={() => pickQuickOption('invert')}
                                className="ops-menu-item"
                                style={styles.menuItem}
                            >
                                <span>Đảo ngược lựa chọn</span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                disabled={!hasSelection}
                                onClick={() => {
                                    onClearSelection();
                                    setMenuOpen(false);
                                }}
                                className="ops-menu-item"
                                style={{ ...styles.menuItem, color: 'var(--badge-red-text)' }}
                            >
                                <span>Bỏ chọn tất cả</span>
                            </button>
                        </div>,
                            document.body
                        )}
                </div>

                {hasSelection && (
                    <div style={styles.contextualGroup}>
                        <span style={styles.sep} />
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('mute', 'Tắt tiếng nhóm')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Tắt tiếng nhóm"
                            aria-label="Tắt tiếng nhóm"
                        >
                            <MicOff size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('unmute', 'Mở tiếng nhóm')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Mở tiếng nhóm"
                            aria-label="Mở tiếng nhóm"
                        >
                            <Mic size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('video_muted', 'Tắt hình nhóm')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Tắt hình nhóm"
                            aria-label="Tắt hình nhóm"
                        >
                            <VideoOff size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('video_unmuted', 'Mở hình nhóm')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Mở hình nhóm"
                            aria-label="Mở hình nhóm"
                        >
                            <Video size={12} />
                        </button>

                        <span style={styles.sep} />

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('allowrxpresentation', 'Cho phép nhóm nhận chia sẻ')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Cho phép nhóm nhận nội dung chia sẻ"
                            aria-label="Cho phép nhóm nhận chia sẻ"
                        >
                            <Monitor size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('denyrxpresentation', 'Chặn nhóm nhận chia sẻ')}
                            className="ops-btn ops-btn--xs"
                            style={styles.iconBtn}
                            title="Chặn nhóm nhận nội dung chia sẻ"
                            aria-label="Chặn nhóm nhận chia sẻ"
                        >
                            <MonitorOff size={12} />
                        </button>

                        {onSetRoleParticipants && (
                            <>
                                <span style={styles.sep} />
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => triggerRoleChange('chair', 'Nâng nhóm đã chọn lên Host')}
                                    className="ops-btn ops-btn--xs"
                                    style={styles.iconBtn}
                                    title="Nâng nhóm đã chọn lên Host"
                                    aria-label="Nâng lên Host"
                                >
                                    <ShieldCheck size={12} />
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => triggerRoleChange('guest', 'Chuyển nhóm đã chọn thành Guest')}
                                    className="ops-btn ops-btn--xs"
                                    style={styles.iconBtn}
                                    title="Chuyển nhóm đã chọn thành Guest"
                                    aria-label="Chuyển thành Guest"
                                >
                                    <User size={12} />
                                </button>
                            </>
                        )}

                        <span style={styles.sep} />

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('disconnect', 'Ngắt kết nối nhóm')}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            style={styles.iconBtn}
                            title="Ngắt kết nối nhóm đã chọn"
                            aria-label="Ngắt nhóm"
                        >
                            <PhoneOff size={12} />
                        </button>

                        <button
                            type="button"
                            onClick={onClearSelection}
                            className="ops-btn ops-btn--xs ops-btn--sky-soft"
                            style={styles.clearBtn}
                            title="Bỏ chọn tất cả điểm cầu đang chọn (Esc)"
                            aria-label="Bỏ chọn tất cả"
                        >
                            <span className="ops-tabular">Chọn {selectedUuids.length}</span>
                            <X size={11} />
                        </button>
                    </div>
                )}
            </div>
        );
    }
);

const styles: Record<string, CSSProperties> = {
    bar: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        flexWrap: 'wrap',
    },
    contextualGroup: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        flexWrap: 'wrap',
    },
    quickBtn: {
        height: 'var(--ctrl-xs)',
        padding: '0 7px',
        gap: 4,
    },
    quickMenu: {
        position: 'fixed',
        minWidth: 220,
        padding: 4,
        borderRadius: 'var(--radius-md)',
        display: 'flex',
        flexDirection: 'column',
        gap: 1,
        overflowY: 'auto',
        zIndex: Z_INDEX.popover,
    },
    menuItem: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        width: '100%',
        padding: '6px 8px',
        border: 'none',
        borderRadius: 'var(--radius-xs)',
        backgroundColor: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 'var(--text-sm)',
        fontWeight: 500,
        textAlign: 'left',
        cursor: 'pointer',
    },
    menuCount: {
        fontSize: 10.5,
        fontWeight: 700,
        color: 'var(--text-muted)',
    },
    menuDivider: {
        height: 1,
        backgroundColor: 'var(--border-subtle)',
        margin: '3px 4px',
    },
    iconBtn: {
        width: 24,
        height: 24,
        padding: 0,
    },
    clearBtn: {
        height: 24,
        padding: '0 6px',
        gap: 4,
        marginLeft: 2,
        fontSize: 11,
        fontWeight: 700,
    },
    sep: {
        width: 1,
        height: 14,
        backgroundColor: 'var(--border-default)',
        margin: '0 2px',
    },
};
