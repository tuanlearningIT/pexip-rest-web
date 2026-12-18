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
import { useTranslation } from 'react-i18next';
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
        const { t } = useTranslation();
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
                    title: t('participants.batchDisconnectTitle'),
                    message: t('participants.batchDisconnectMsg', { count: snapshotUuids.length }),
                    confirmLabel: t('participants.disconnectConfirmBtn'),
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
                    title: t('participants.batchConfirmTitle'),
                    message: t('participants.batchConfirmMsg', {
                        label,
                        count: snapshotUuids.length,
                    }),
                    confirmLabel: t('common.confirm'),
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
                    title: t('participants.batchRoleConfirmTitle'),
                    message: t('participants.batchConfirmMsg', {
                        label,
                        count: snapshotUuids.length,
                    }),
                    confirmLabel: t('common.confirm'),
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
                aria-label={t('participants.batchToolbarAria')}
            >
                <div className="relative inline-flex items-center gap-[2px]">
                    <button
                        ref={triggerBtnRef}
                        type="button"
                        disabled={filteredCount === 0}
                        onClick={handleToggleMenu}
                        className={`ops-btn ops-btn--xs h-[21px] px-1.5 gap-1 ${menuOpen ? 'ops-btn--sky-soft' : ''}`}
                        title={t('participants.quickSelectTitle')}
                        aria-label={t('participants.quickSelectAria')}
                        aria-expanded={menuOpen}
                        aria-haspopup="menu"
                    >
                        <Users size={12} className="text-[var(--text-accent)]" />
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
                                    <span>{t('participants.quickSelectAll')}</span>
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
                                    <span>{t('participants.quickSelectGuests')}</span>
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
                                    <span>{t('participants.quickSelectHosts')}</span>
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
                                    <span>{t('participants.quickSelectUnmuted')}</span>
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
                                    <span>{t('participants.quickSelectPoor')}</span>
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
                                    <span>{t('participants.quickSelectRaisedHand')}</span>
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
                                    <span>{t('participants.quickSelectInvert')}</span>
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
                                    <span>{t('participants.quickSelectClear')}</span>
                                </button>
                            </div>,
                            document.body
                        )}
                    <button
                        type="button"
                        disabled={!hasSelection}
                        onClick={onClearSelection}
                        className={`ops-btn ops-btn--xs w-[21px] h-[21px] p-0 ${hasSelection ? 'ops-btn--sky-soft' : ''}`}
                        title={t('participants.batchClearSelectionTitle')}
                        aria-label={t('participants.quickSelectClear')}
                    >
                        <X size={11} />
                    </button>
                </div>

                <span className="ops-divider-v" />

                <div className="inline-flex items-center gap-[2px]">
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canMute : false)}
                        onClick={() => triggerAction('mute', t('participants.batchMuteLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchMuteLabel')}
                        aria-label={t('participants.batchMuteLabel')}
                    >
                        <MicOff size={12} className="text-[var(--text-secondary)]" />
                    </button>
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canUnmute : false)}
                        onClick={() => triggerAction('unmute', t('participants.batchUnmuteLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchUnmuteLabel')}
                        aria-label={t('participants.batchUnmuteLabel')}
                    >
                        <Mic size={12} className="text-[var(--text-secondary)]" />
                    </button>
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canMuteVideo : false)}
                        onClick={() => triggerAction('video_muted', t('participants.batchMuteVideoLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchMuteVideoLabel')}
                        aria-label={t('participants.batchMuteVideoLabel')}
                    >
                        <VideoOff size={12} className="text-[var(--text-secondary)]" />
                    </button>
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canUnmuteVideo : false)}
                        onClick={() => triggerAction('video_unmuted', t('participants.batchUnmuteVideoLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchUnmuteVideoLabel')}
                        aria-label={t('participants.batchUnmuteVideoLabel')}
                    >
                        <Video size={12} className="text-[var(--text-secondary)]" />
                    </button>
                </div>

                <span className="ops-divider-v" />

                <div className="inline-flex items-center gap-[2px]">
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canAllowRxPresentation : false)}
                        onClick={() => triggerAction('allowrxpresentation', t('participants.batchAllowRxLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchAllowRxTitle')}
                        aria-label={t('participants.batchAllowRxLabel')}
                    >
                        <Monitor size={12} className="text-[var(--text-secondary)]" />
                    </button>
                    <button
                        type="button"
                        disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canDenyRxPresentation : false)}
                        onClick={() => triggerAction('denyrxpresentation', t('participants.batchDenyRxLabel'))}
                        className="ops-icon-btn w-[21px] h-[21px] p-0"
                        title={t('participants.batchDenyRxTitle')}
                        aria-label={t('participants.batchDenyRxLabel')}
                    >
                        <MonitorOff size={12} className="text-[var(--text-secondary)]" />
                    </button>
                </div>

                {onSetRoleParticipants && (
                    <>
                        <span className="ops-divider-v" />
                        <div className="inline-flex items-center gap-[2px]">
                            <button
                                type="button"
                                disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canPromoteHost : false)}
                                onClick={() => triggerRoleChange('chair', t('participants.batchPromoteHostTitle'))}
                                className="ops-icon-btn w-[21px] h-[21px] p-0"
                                title={t('participants.batchPromoteHostTitle')}
                                aria-label={t('participants.batchPromoteHostAria')}
                            >
                                <ShieldCheck size={12} className="text-[var(--text-secondary)]" />
                            </button>
                            <button
                                type="button"
                                disabled={busy || !hasSelection || (selectionFlags ? !selectionFlags.canDemoteGuest : false)}
                                onClick={() => triggerRoleChange('guest', t('participants.batchDemoteGuestTitle'))}
                                className="ops-icon-btn w-[21px] h-[21px] p-0"
                                title={t('participants.batchDemoteGuestTitle')}
                                aria-label={t('participants.batchDemoteGuestAria')}
                            >
                                <User size={12} className="text-[var(--text-secondary)]" />
                            </button>
                        </div>
                    </>
                )}

                <span className="ops-divider-v" />

                <button
                    type="button"
                    disabled={busy || !hasSelection}
                    onClick={() => triggerAction('disconnect', t('participants.batchDisconnectGroupLabel'))}
                    className="ops-btn ops-btn--xs ops-btn--red-soft w-[21px] h-[21px] p-0"
                    title={t('participants.batchDisconnectGroupTitle')}
                    aria-label={t('participants.batchDisconnectGroupAria')}
                >
                    <PhoneOff size={12} />
                </button>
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
