import { memo, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Tv, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Z_INDEX } from '@/styles/zIndex';
import type { RoomSlotsSnapshot } from '@/types/layout';
import type { StageNotice } from '@/types/pexip';

interface StageKpiBarProps {
    snapshot: RoomSlotsSnapshot;
    isAdaptive: boolean;
    canControl: boolean;
    isSyncing: boolean;
    hasAnySpotlight: boolean;
    pinnedCount?: number;
    compact?: boolean;
    compactStripSlot?: ReactNode;
    liveMonitorActive: boolean;
    layoutPickerSlot?: ReactNode;
    dragNotice?: StageNotice | null;
    isSyncingMcu?: boolean;
    onSyncMcuLayout?: () => void;
    onStartLiveMonitor?: () => void;
    onSwitchLayout?: (layout: string) => void;
    onClearSpotlights?: () => void;
    onDismissNotice?: () => void;
}

const StageKpiBarComponent: FC<StageKpiBarProps> = ({
    snapshot,
    isAdaptive,
    canControl,
    isSyncing: _isSyncing,
    hasAnySpotlight: _hasAnySpotlight,
    pinnedCount: _pinnedCount = 0,
    compact = false,
    compactStripSlot,
    liveMonitorActive,
    dragNotice,
    onStartLiveMonitor,
    onSwitchLayout,
    onClearSpotlights: _onClearSpotlights,
    onDismissNotice,
}) => {
    const { t } = useTranslation();
    const showTopRow = isAdaptive || compact;

    if (!showTopRow && !(!compact && isAdaptive) && !dragNotice) {
        return null;
    }

    return (
        <div className="flex flex-col gap-[7px]">
            {showTopRow && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                        {isAdaptive && (
                            <span className="ops-tabular text-xs text-[var(--text-secondary)]">
                                {t('room.stage.adaptiveCount', { count: snapshot.active_slots.length })}
                            </span>
                        )}
                        {compact ? compactStripSlot : null}
                    </div>
                </div>
            )}

        {!compact && isAdaptive && (
            <div className="flex items-center justify-between flex-wrap gap-2 px-3 py-2 bg-[var(--surface-sub)] border border-[var(--border-default)]">
                <div className="flex flex-col gap-0.5 flex-[1_1_300px]">
                    <strong className="text-xs text-[var(--text-primary)]">
                        {t('room.stage.adaptiveBannerTitle', { layout: snapshot.layout })}
                    </strong>
                    <span className="text-[11.5px] text-[var(--text-secondary)]">
                        {t('room.stage.adaptiveBannerDesc')}
                    </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                    {!liveMonitorActive && onStartLiveMonitor && (
                        <button
                            type="button"
                            onClick={onStartLiveMonitor}
                            className="ops-btn ops-btn--xs ops-btn--primary"
                        >
                            <Tv size={11} /> {t('room.stage.startMonitorBtn')}
                        </button>
                    )}
                    {canControl &&
                        onSwitchLayout &&
                        (['1:7', '2x2', '3x3'] as const).map((fixedLayout) => (
                            <button
                                key={fixedLayout}
                                type="button"
                                onClick={() => onSwitchLayout(fixedLayout)}
                                className="ops-btn ops-btn--xs ops-btn--sky-soft"
                            >
                                {t('room.stage.switchLayoutBtn', { layout: fixedLayout })}
                            </button>
                        ))}
                </div>
            </div>
        )}

        {!isAdaptive && snapshot.queued_spotlight_uuids.length > 0 && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[var(--badge-orange-bg)] border border-[var(--badge-orange-border)] text-[var(--badge-orange-text)] text-[11.5px]">
                <Clock size={12} color="var(--badge-orange-text)" className="shrink-0" />
                <span>
                    <b>
                        {t('room.stage.spotlightQueuePrefix', {
                            count: snapshot.queued_spotlight_uuids.length,
                        })}
                    </b>{' '}
                    {t('room.stage.spotlightQueueBody', {
                        mainCount: snapshot.main_slot_count,
                    })}
                </span>
            </div>
        )}

        {dragNotice &&
            typeof document !== 'undefined' &&
            createPortal(
                <div
                    role="status"
                    aria-live="polite"
                    className={`ops-transfer-toast fixed right-4 bottom-[calc(var(--footer-h)+10px)] flex items-center justify-between gap-2.5 px-3 py-2 bg-[var(--surface-panel)] border border-[var(--border-default)] border-l-[3px] shadow-[var(--shadow-popover)] text-[length:var(--text-sm)] leading-snug ${dragNotice.tone === 'info'
                        ? 'border-l-[var(--accent-primary)] text-[var(--text-primary)]'
                        : 'border-l-[var(--status-danger)] text-[var(--badge-red-text)]'
                        }`}
                    style={{
                        zIndex: Z_INDEX.dialog,
                        maxWidth: 'min(480px, calc(100vw / var(--ui-zoom, 1) - 32px))',
                    }}
                >
                    <span className="flex-1 min-w-0">{dragNotice.text}</span>
                    {dragNotice.actionLabel && dragNotice.onAction && (
                        <button
                            type="button"
                            onClick={() => {
                                dragNotice.onAction?.();
                                onDismissNotice?.();
                            }}
                            className="ops-btn ops-btn--xs ops-btn--sky-soft shrink-0"
                        >
                            {dragNotice.actionLabel}
                        </button>
                    )}
                    {onDismissNotice && (
                        <button
                            type="button"
                            onClick={onDismissNotice}
                            aria-label={t('common.closeNotification')}
                            title={t('common.closeNotification')}
                            className="border-0 bg-transparent text-inherit opacity-75 p-0.5 inline-flex items-center justify-center cursor-pointer shrink-0"
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>,
                document.body
            )}
    </div>
    );
};

export const StageKpiBar = memo(StageKpiBarComponent);
