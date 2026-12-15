import { memo, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clock, GripVertical, Loader2, Radio, Trash2, Tv, X } from 'lucide-react';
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
    isSyncing,
    hasAnySpotlight,
    pinnedCount = 0,
    compact = false,
    compactStripSlot,
    liveMonitorActive,
    layoutPickerSlot,
    dragNotice,
    isSyncingMcu = false,
    onSyncMcuLayout,
    onStartLiveMonitor,
    onSwitchLayout,
    onClearSpotlights,
    onDismissNotice,
}) => (
    <div className="flex flex-col gap-[7px]">
        <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
                {!isAdaptive && (
                    <span className="ops-tabular text-xs text-[var(--text-secondary)]">
                        <b>{snapshot.active_slots.length}</b>/{snapshot.total_slots} ô
                    </span>
                )}
                {isAdaptive && (
                    <span className="ops-tabular text-xs text-[var(--text-secondary)]">
                        AI Adaptive · <b>{snapshot.active_slots.length}</b> điểm cầu
                    </span>
                )}
                {compact ? (
                    compactStripSlot
                ) : (
                    !isAdaptive &&
                    canControl && (
                        <span className="inline-flex items-center gap-[3px] text-[11px] text-[var(--text-dim)]">
                            <GripVertical size={11} color="var(--text-dim)" />
                            Kéo thả điểm cầu vào ô để ghim · Kéo ô ↔ ô để hoán đổi
                        </span>
                    )
                )}
                {isSyncing && (
                    <span className="ops-badge ops-badge--sky">
                        <Loader2 size={10} className="ops-spin" aria-hidden="true" /> Đang đồng bộ MCU...
                    </span>
                )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
                {layoutPickerSlot ?? (
                    <span className="ops-badge ops-tabular text-[10.5px]">
                        {snapshot.layout}
                    </span>
                )}
                {onSyncMcuLayout && (
                    <button
                        type="button"
                        disabled={isSyncingMcu || liveMonitorActive}
                        onClick={onSyncMcuLayout}
                        className="ops-btn ops-btn--xs"
                        title={
                            liveMonitorActive
                                ? 'Live Monitor đang bật — vị trí đang đồng bộ trực tiếp từ MCU'
                                : 'Đồng bộ vị trí thật từ MCU (1-shot, tự ngắt WebRTC ngay)'
                        }
                    >
                        <Radio size={11} />
                        {isSyncingMcu ? 'Đang đồng bộ...' : 'Đồng bộ MCU'}
                    </button>
                )}
                {!isAdaptive && canControl && hasAnySpotlight && onClearSpotlights && (
                    <button
                        type="button"
                        disabled={isSyncing}
                        onClick={onClearSpotlights}
                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                        title="Bỏ ghim toàn bộ ô để hệ thống tự động sắp xếp"
                    >
                        <Trash2 size={11} /> Bỏ ghim{pinnedCount > 0 ? ` (${pinnedCount})` : ''}
                    </button>
                )}
            </div>
        </div>

        {!compact && isAdaptive && (
            <div className="flex items-center justify-between flex-wrap gap-2 px-3 py-2 bg-[var(--surface-sub)] border border-[var(--border-default)]">
                <div className="flex flex-col gap-0.5 flex-[1_1_300px]">
                    <strong className="text-xs text-[var(--text-primary)]">
                        Chế độ AI Adaptive Composition ({snapshot.layout})
                    </strong>
                    <span className="text-[11.5px] text-[var(--text-secondary)]">
                        Pexip tự chia khung hình riêng cho từng điểm cầu. Chọn layout cố định nếu cần kéo thả Pin &amp; Spotlight đồng nhất.
                    </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                    {!liveMonitorActive && onStartLiveMonitor && (
                        <button
                            type="button"
                            onClick={onStartLiveMonitor}
                            className="ops-btn ops-btn--xs ops-btn--primary"
                        >
                            <Tv size={11} /> Bật Giám sát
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
                                Đổi {fixedLayout}
                            </button>
                        ))}
                </div>
            </div>
        )}

        {!isAdaptive && snapshot.queued_spotlight_uuids.length > 0 && (
            <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[var(--badge-orange-bg)] border border-[var(--badge-orange-border)] text-[var(--badge-orange-text)] text-[11.5px]">
                <Clock size={12} color="var(--badge-orange-text)" className="shrink-0" />
                <span>
                    <b>Hàng đợi Spotlight ({snapshot.queued_spotlight_uuids.length}):</b> Cả{' '}
                    <b>{snapshot.main_slot_count}</b> ô chính đã đầy — điểm cầu chờ sẽ tự lên ô chính khi tắt bớt 1 Spotlight.
                </span>
            </div>
        )}

        {dragNotice &&
            typeof document !== 'undefined' &&
            createPortal(
                <div
                    role="status"
                    aria-live="polite"
                    className={`fixed right-4 bottom-4 flex items-center justify-between gap-2.5 px-3 py-2 bg-[var(--surface-panel)] border border-[var(--border-default)] border-l-[3px] shadow-[var(--shadow-popover)] text-[length:var(--text-sm)] leading-snug ${dragNotice.tone === 'info'
                        ? 'border-l-[var(--accent-primary)] text-[var(--text-primary)]'
                        : 'border-l-[var(--status-danger)] text-[var(--badge-red-text)]'
                        }`}
                    style={{
                        zIndex: Z_INDEX.dialog,
                        maxWidth: 'min(420px, calc(100vw / var(--ui-zoom, 1) - 32px))',
                    }}
                >
                    <span className="flex-1 min-w-0">{dragNotice.text}</span>
                    {onDismissNotice && (
                        <button
                            type="button"
                            onClick={onDismissNotice}
                            aria-label="Đóng thông báo"
                            title="Đóng thông báo"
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

export const StageKpiBar = memo(StageKpiBarComponent);
