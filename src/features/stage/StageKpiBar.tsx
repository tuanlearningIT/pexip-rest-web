import { memo, type CSSProperties, type FC, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Clock, GripVertical, Radio, Trash2, Tv, X } from 'lucide-react';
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
    <div style={styles.wrap}>
        <div style={styles.compactBar}>
            <div style={{ ...styles.leftMeta, flex: 1, minWidth: 0 }}>
                {layoutPickerSlot ?? (
                    <span className="ops-badge ops-tabular" style={{ fontSize: 10.5 }}>
                        {snapshot.layout}
                    </span>
                )}
                {!isAdaptive && (
                    <span style={styles.metaText} className="ops-tabular">
                        <b>{snapshot.active_slots.length}</b>/{snapshot.total_slots} ô
                    </span>
                )}
                {isAdaptive && (
                    <span style={styles.metaText} className="ops-tabular">
                        AI Adaptive · <b>{snapshot.active_slots.length}</b> điểm cầu
                    </span>
                )}
                {compact ? (
                    compactStripSlot
                ) : (
                    !isAdaptive &&
                    canControl && (
                        <span style={styles.dragHint}>
                            <GripVertical size={11} color="var(--text-dim)" />
                            Kéo thả điểm cầu vào ô để ghim · Kéo ô ↔ ô để hoán đổi
                        </span>
                    )
                )}
                {isSyncing && (
                    <span className="ops-badge ops-badge--sky">⟳ Đang đồng bộ MCU...</span>
                )}
            </div>

            <div style={styles.rightActions}>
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
            <div style={styles.adaptiveModeBox}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 300px' }}>
                    <strong style={{ fontSize: 12, color: 'var(--text-primary)' }}>
                        Chế độ AI Adaptive Composition ({snapshot.layout})
                    </strong>
                    <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        Pexip tự chia khung hình riêng cho từng điểm cầu. Chọn layout cố định nếu cần kéo thả Pin &amp; Spotlight đồng nhất.
                    </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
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
            <div style={styles.queueBanner}>
                <Clock size={12} color="var(--badge-orange-text)" style={{ flexShrink: 0 }} />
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
                    style={{
                        ...styles.toastFloating,
                        borderLeftColor:
                            dragNotice.tone === 'info'
                                ? 'var(--accent-primary)'
                                : 'var(--status-danger)',
                        color:
                            dragNotice.tone === 'info'
                                ? 'var(--text-primary)'
                                : 'var(--badge-red-text)',
                    }}
                >
                    <span style={{ flex: 1, minWidth: 0 }}>{dragNotice.text}</span>
                    {onDismissNotice && (
                        <button
                            type="button"
                            onClick={onDismissNotice}
                            aria-label="Đóng thông báo"
                            title="Đóng thông báo"
                            style={styles.noticeCloseBtn}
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

const styles: Record<string, CSSProperties> = {
    wrap: {
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
    },
    compactBar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        flexWrap: 'wrap',
    },
    leftMeta: {
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        flexWrap: 'wrap',
    },
    metaText: {
        fontSize: 12,
        color: 'var(--text-secondary)',
    },
    dragHint: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        fontSize: 11,
        color: 'var(--text-dim)',
    },
    rightActions: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        flexWrap: 'wrap',
    },
    adaptiveModeBox: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
        padding: '8px 11px',
        borderRadius: 0,
        backgroundColor: 'var(--surface-sub)',
        border: '1px solid var(--border-default)',
    },
    toastFloating: {
        position: 'fixed',
        right: 16,
        bottom: 16,
        zIndex: Z_INDEX.dialog,
        maxWidth: 'min(420px, calc(100vw / var(--ui-zoom, 1) - 32px))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: '9px 12px',
        backgroundColor: 'var(--surface-panel)',
        border: '1px solid var(--border-default)',
        borderLeftWidth: 3,
        boxShadow: 'var(--shadow-popover)',
        fontSize: 'var(--text-sm)',
        lineHeight: 1.4,
    },
    noticeCloseBtn: {
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        opacity: 0.78,
        padding: 2,
        borderRadius: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
    },
    queueBanner: {
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '6px 10px',
        borderRadius: 0,
        backgroundColor: 'var(--badge-orange-bg)',
        border: '1px solid var(--badge-orange-border)',
        color: 'var(--badge-orange-text)',
        fontSize: 11.5,
    },
};
