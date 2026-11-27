import { memo, useState, type CSSProperties, type FC } from 'react';
import { Braces, Clock, GripVertical, Radio, RefreshCw, RotateCcw, Tv, X } from 'lucide-react';
import type { RoomSlotsSnapshot } from '../../types/layout';
import type { ConnectTimingMetrics, StageNotice } from '../../types/pexip';
import { buildDynamicPinningPayload } from '../../utils/layout';

const EMPTY_PINNED_MAP: Record<number, string> = {};

interface StageKpiBarProps {
    snapshot: RoomSlotsSnapshot;
    isAdaptive: boolean;
    canControl: boolean;
    isSyncing: boolean;
    hasAnySpotlight: boolean;
    liveMonitorActive: boolean;
    dragNotice?: StageNotice | null;
    connectTiming?: ConnectTimingMetrics | null;
    pinnedSlotMap?: Record<number, string>;
    isSyncingMcu?: boolean;
    onSyncMcuLayout?: () => void;
    onRefresh?: () => void;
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
    liveMonitorActive,
    dragNotice,
    pinnedSlotMap = EMPTY_PINNED_MAP,
    isSyncingMcu = false,
    onSyncMcuLayout,
    onRefresh,
    onStartLiveMonitor,
    onSwitchLayout,
    onClearSpotlights,
    onDismissNotice,
}) => {
    const [showPinJson, setShowPinJson] = useState(false);
    const hasPins = Object.keys(pinnedSlotMap).length > 0;

    return (
        <div style={styles.wrap}>
            {/* 1 dòng Stage Header siêu gọn (thay thế 4 thẻ KPI + 2 banner debug) */}
            <div style={styles.compactBar}>
                <div style={styles.leftMeta}>
                    <span className="ops-badge ops-badge--sky ops-tabular" style={{ fontSize: 11 }}>
                        {snapshot.layout}
                    </span>
                    {!isAdaptive && (
                        <span style={styles.metaText} className="ops-tabular">
                            <b>{snapshot.main_slot_count}</b> chính ·{' '}
                            <b>{snapshot.active_slots.length}</b>/{snapshot.total_slots} ô đang hiển thị
                        </span>
                    )}
                    {isAdaptive && (
                        <span style={styles.metaText} className="ops-tabular">
                            AI Adaptive · <b>{snapshot.active_slots.length}</b> điểm cầu
                        </span>
                    )}
                    {!isAdaptive && canControl && (
                        <span style={styles.dragHint}>
                            <GripVertical size={12} color="var(--text-dim)" />
                            Kéo thả ô để ghim MCU
                        </span>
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
                            className="ops-btn ops-btn--xs ops-btn--sky-soft"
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
                    {onRefresh && (
                        <button
                            type="button"
                            onClick={onRefresh}
                            className="ops-btn ops-btn--xs"
                            title="Làm mới danh sách điểm cầu & pinning config"
                        >
                            <RefreshCw size={11} />
                        </button>
                    )}
                    {!isAdaptive && canControl && (
                        <button
                            type="button"
                            onClick={() => setShowPinJson((v) => !v)}
                            className={`ops-btn ops-btn--xs ${showPinJson ? 'ops-btn--sky-soft' : ''}`}
                            title="Xem nhanh JSON dynamic_pinning_config"
                        >
                            <Braces size={11} /> JSON Pin
                        </button>
                    )}
                    {!isAdaptive && canControl && hasAnySpotlight && onClearSpotlights && (
                        <button
                            type="button"
                            disabled={isSyncing}
                            onClick={onClearSpotlights}
                            className="ops-btn ops-btn--xs ops-btn--red-soft"
                            title="Gỡ toàn bộ vị trí đang ghim & Spotlight"
                        >
                            <RotateCcw size={11} /> Bỏ Pin
                        </button>
                    )}
                </div>
            </div>

            {isAdaptive && (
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

            {showPinJson && !isAdaptive && (
                <pre style={styles.jsonPreview} className="ops-mono">
                    {JSON.stringify(
                        hasPins ? buildDynamicPinningPayload(pinnedSlotMap) : { pinning_config: '' },
                        null,
                        2
                    )}
                </pre>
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

            {dragNotice && (
                <div
                    role="status"
                    style={{
                        ...styles.noticeBanner,
                        backgroundColor:
                            dragNotice.tone === 'info' ? 'var(--badge-sky-bg)' : 'var(--badge-red-bg)',
                        borderColor:
                            dragNotice.tone === 'info'
                                ? 'var(--badge-sky-border)'
                                : 'var(--badge-red-border)',
                        color:
                            dragNotice.tone === 'info'
                                ? 'var(--badge-sky-text)'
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
                </div>
            )}
        </div>
    );
};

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
        borderRadius: 8,
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
    },
    noticeBanner: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '6px 10px',
        borderRadius: 7,
        border: '1px solid transparent',
        fontSize: 11.5,
        lineHeight: 1.4,
    },
    noticeCloseBtn: {
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        opacity: 0.78,
        padding: 2,
        borderRadius: 4,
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
        borderRadius: 7,
        backgroundColor: 'var(--badge-orange-bg)',
        border: '1px solid var(--badge-orange-border)',
        color: 'var(--badge-orange-text)',
        fontSize: 11.5,
    },
    jsonPreview: {
        margin: 0,
        padding: '8px 10px',
        borderRadius: 7,
        backgroundColor: 'var(--surface-code)',
        border: '1px solid var(--border-subtle)',
        color: 'var(--text-accent-strong)',
        fontSize: 11,
        overflowX: 'auto',
        maxHeight: 180,
    },
};
