import { memo, useCallback, useEffect, useRef, useState, type FC } from 'react';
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
import { ConfirmDialog } from '@/components/ConfirmDialog';
import type { ParticipantSelectionFlags } from '@/components/context-menu/contextMenuActions';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import { Z_INDEX } from '@/styles/zIndex';
import type { BatchParticipantAction, QuickSelectMode } from '@/types/pexip';

const LARGE_BATCH_CONFIRM_THRESHOLD = 20;

interface BatchActionsBarProps {
    busy: boolean;
    selectedUuids: string[];
    selectionFlags?: ParticipantSelectionFlags;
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
        selectionFlags,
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

        const [pendingConfirm, setPendingConfirm] = useState<{
            title: string;
            message: string;
            confirmLabel: string;
            danger: boolean;
            action: () => void;
        } | null>(null);

        const triggerAction = (action: BatchParticipantAction, label: string) => {
            if (!hasSelection) return;
            const snapshotUuids = [...selectedUuids];
            if (action === 'disconnect') {
                setPendingConfirm({
                    title: 'Ngắt kết nối hàng loạt',
                    message: `Ngắt kết nối ${snapshotUuids.length} điểm cầu đang chọn?`,
                    confirmLabel: 'Ngắt kết nối',
                    danger: true,
                    action: () => {
                        onBatchAction(snapshotUuids, action);
                        onClearSelection();
                    },
                });
                return;
            }
            if (snapshotUuids.length >= LARGE_BATCH_CONFIRM_THRESHOLD) {
                setPendingConfirm({
                    title: 'Xác nhận thao tác hàng loạt',
                    message: `Xác nhận "${label}" cho ${snapshotUuids.length} điểm cầu đang chọn?`,
                    confirmLabel: 'Xác nhận',
                    danger: false,
                    action: () => onBatchAction(snapshotUuids, action),
                });
                return;
            }
            onBatchAction(snapshotUuids, action);
        };

        const triggerRoleChange = (role: Role, label: string) => {
            if (!hasSelection || !onSetRoleParticipants) return;
            const snapshotUuids = [...selectedUuids];
            if (snapshotUuids.length >= LARGE_BATCH_CONFIRM_THRESHOLD) {
                setPendingConfirm({
                    title: 'Xác nhận đổi vai trò hàng loạt',
                    message: `Xác nhận "${label}" cho ${snapshotUuids.length} điểm cầu đang chọn?`,
                    confirmLabel: 'Xác nhận',
                    danger: false,
                    action: () => onSetRoleParticipants(snapshotUuids, role),
                });
                return;
            }
            onSetRoleParticipants(snapshotUuids, role);
        };

        const pickQuickOption = (mode: QuickSelectMode) => {
            onQuickSelect(mode);
            setMenuOpen(false);
        };

        return (
            <div
                className="inline-flex items-center gap-[3px] flex-wrap"
                role="toolbar"
                aria-label="Thao tác nhanh điểm cầu"
            >
                <div className="relative inline-flex">
                    <button
                        ref={triggerBtnRef}
                        type="button"
                        disabled={filteredCount === 0}
                        onClick={handleToggleMenu}
                        className={`ops-btn ops-btn--xs h-[var(--ctrl-xs)] px-[7px] gap-1 ${menuOpen ? 'ops-btn--sky-soft' : ''}`}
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
                                className="ops-popover fixed min-w-[220px] p-1 flex flex-col gap-px overflow-y-auto rounded-none"
                                style={{
                                    left: menuPos.left,
                                    top: menuPos.top,
                                    bottom: menuPos.bottom,
                                    maxHeight: menuPos.maxHeight,
                                    zIndex: Z_INDEX.popover,
                                    borderRadius: 0,
                                }}
                                role="menu"
                            >
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={filteredCount === 0}
                                    onClick={() => pickQuickOption('all')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Chọn tất cả đang lọc</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {filteredCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={guestCount === 0}
                                    onClick={() => pickQuickOption('guests')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Chỉ chọn Guest</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {guestCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={hostCount === 0}
                                    onClick={() => pickQuickOption('hosts')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Chỉ chọn Host</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {hostCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={unmutedCount === 0}
                                    onClick={() => pickQuickOption('unmuted')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Đang mở mic (chưa tắt tiếng)</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {unmutedCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={poorCount === 0}
                                    onClick={() => pickQuickOption('poor')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Chất lượng kém</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {poorCount}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={raisedHandCount === 0}
                                    onClick={() => pickQuickOption('raised_hand')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Đang giơ tay</span>
                                    <span className="ops-tabular text-[10.5px] font-bold text-[var(--text-muted)]">
                                        {raisedHandCount}
                                    </span>
                                </button>
                                <div className="h-px bg-[var(--border-subtle)] my-[3px] mx-1" />
                                <button
                                    type="button"
                                    role="menuitem"
                                    disabled={filteredCount === 0}
                                    onClick={() => pickQuickOption('invert')}
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--text-primary)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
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
                                    className="ops-menu-item flex items-center justify-between gap-2.5 w-full px-2 py-1.5 border-0 bg-transparent text-[var(--badge-red-text)] text-[length:var(--text-sm)] font-medium text-left cursor-pointer"
                                >
                                    <span>Bỏ chọn tất cả</span>
                                </button>
                            </div>,
                            document.body
                        )}
                </div>

                {hasSelection && (
                    <div className="inline-flex items-center gap-[3px] flex-wrap">
                        <span className="w-px h-3.5 bg-[var(--border-default)] mx-0.5" />
                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canMute : false)}
                            onClick={() => triggerAction('mute', 'Tắt tiếng nhóm')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Tắt tiếng nhóm"
                            aria-label="Tắt tiếng nhóm"
                        >
                            <MicOff size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canUnmute : false)}
                            onClick={() => triggerAction('unmute', 'Mở tiếng nhóm')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Mở tiếng nhóm"
                            aria-label="Mở tiếng nhóm"
                        >
                            <Mic size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canMuteVideo : false)}
                            onClick={() => triggerAction('video_muted', 'Tắt hình nhóm')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Tắt hình nhóm"
                            aria-label="Tắt hình nhóm"
                        >
                            <VideoOff size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canUnmuteVideo : false)}
                            onClick={() => triggerAction('video_unmuted', 'Mở hình nhóm')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Mở hình nhóm"
                            aria-label="Mở hình nhóm"
                        >
                            <Video size={12} />
                        </button>

                        <span className="w-px h-3.5 bg-[var(--border-default)] mx-0.5" />

                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canAllowRxPresentation : false)}
                            onClick={() => triggerAction('allowrxpresentation', 'Cho phép nhóm nhận chia sẻ')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Cho phép nhóm nhận nội dung chia sẻ"
                            aria-label="Cho phép nhóm nhận chia sẻ"
                        >
                            <Monitor size={12} />
                        </button>
                        <button
                            type="button"
                            disabled={busy || (selectionFlags ? !selectionFlags.canDenyRxPresentation : false)}
                            onClick={() => triggerAction('denyrxpresentation', 'Chặn nhóm nhận chia sẻ')}
                            className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Chặn nhóm nhận nội dung chia sẻ"
                            aria-label="Chặn nhóm nhận chia sẻ"
                        >
                            <MonitorOff size={12} />
                        </button>

                        {onSetRoleParticipants && (
                            <>
                                <span className="w-px h-3.5 bg-[var(--border-default)] mx-0.5" />
                                <button
                                    type="button"
                                    disabled={busy || (selectionFlags ? !selectionFlags.canPromoteHost : false)}
                                    onClick={() => triggerRoleChange('chair', 'Nâng nhóm đã chọn lên Host')}
                                    className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                                    title="Nâng nhóm đã chọn lên Host"
                                    aria-label="Nâng lên Host"
                                >
                                    <ShieldCheck size={12} />
                                </button>
                                <button
                                    type="button"
                                    disabled={busy || (selectionFlags ? !selectionFlags.canDemoteGuest : false)}
                                    onClick={() => triggerRoleChange('guest', 'Chuyển nhóm đã chọn thành Guest')}
                                    className="ops-btn ops-btn--xs w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                                    title="Chuyển nhóm đã chọn thành Guest"
                                    aria-label="Chuyển thành Guest"
                                >
                                    <User size={12} />
                                </button>
                            </>
                        )}

                        <span className="w-px h-3.5 bg-[var(--border-default)] mx-0.5" />

                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => triggerAction('disconnect', 'Ngắt kết nối nhóm')}
                            className="ops-btn ops-btn--xs ops-btn--red-soft w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                            title="Ngắt kết nối nhóm đã chọn"
                            aria-label="Ngắt nhóm"
                        >
                            <PhoneOff size={12} />
                        </button>

                        <button
                            type="button"
                            onClick={onClearSelection}
                            className="ops-btn ops-btn--xs ops-btn--sky-soft h-6 px-1.5 gap-1 ml-0.5 text-[11px] font-bold"
                            title="Bỏ chọn tất cả điểm cầu đang chọn (Esc)"
                            aria-label="Bỏ chọn tất cả"
                        >
                            <span className="ops-tabular">Chọn {selectedUuids.length}</span>
                            <X size={11} />
                        </button>
                    </div>
                )}
                {pendingConfirm && (
                    <ConfirmDialog
                        title={pendingConfirm.title}
                        message={pendingConfirm.message}
                        confirmLabel={pendingConfirm.confirmLabel}
                        danger={pendingConfirm.danger}
                        onCancel={() => setPendingConfirm(null)}
                        onConfirm={() => {
                            const act = pendingConfirm.action;
                            setPendingConfirm(null);
                            act();
                        }}
                    />
                )}
            </div>
        );
    }
);
