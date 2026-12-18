import { memo, type FC } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { safeTrim } from '@/utils/formatters';
import {
    TICKER_SPEED_CONFIG,
    type BannerDisplayMode,
    type BannerTickerSpeed,
} from './useBannerTicker';

const BANNER_QUICK_TEMPLATES = [
    'Cuộc họp sắp bắt đầu, vui lòng tắt micro khi chưa phát biểu.',
    'Cuộc họp đang được ghi hình và lưu trữ.',
    'Vui lòng bấm biểu tượng Giơ tay nếu có yêu cầu phát biểu.',
];

interface BannerTabProps {
    busy: boolean;
    bannerText: string;
    mode: BannerDisplayMode;
    speed: BannerTickerSpeed;
    tickerActive: boolean;
    tickerPreview: string;
    onBannerTextChange: (value: string) => void;
    onModeChange: (mode: BannerDisplayMode) => void;
    onSpeedChange: (speed: BannerTickerSpeed) => void;
    onPublishBanner: (text: string) => void;
    onStopTicker: () => void;
    onClearBanner: () => void;
}

export const BannerTab: FC<BannerTabProps> = memo(
    ({
        busy,
        bannerText,
        mode,
        speed,
        tickerActive,
        tickerPreview,
        onBannerTextChange,
        onModeChange,
        onSpeedChange,
        onPublishBanner,
        onStopTicker,
        onClearBanner,
    }) => (
        <div className="ops-subpanel p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">
                        Chế độ hiển thị trên Layout:
                    </span>
                    <div className="ops-segmented">
                        <button
                            type="button"
                            onClick={() => onModeChange('ticker')}
                            className={`ops-segmented__btn${mode === 'ticker' ? ' ops-segmented__btn--active' : ''}`}
                            title="Trượt dòng chữ liên tục trên layout cho toàn bộ cuộc họp"
                        >
                            Dòng chữ chạy (Ticker)
                        </button>
                        <button
                            type="button"
                            onClick={() => onModeChange('paginate')}
                            className={`ops-segmented__btn${mode === 'paginate' ? ' ops-segmented__btn--active' : ''}`}
                            title="Tự ngắt tin dài thành nhiều dòng để Pexip tự lật mỗi 5 giây"
                        >
                            Tự lật dòng (5s)
                        </button>
                        <button
                            type="button"
                            onClick={() => onModeChange('static')}
                            className={`ops-segmented__btn${mode === 'static' ? ' ops-segmented__btn--active' : ''}`}
                        >
                            Banner tĩnh
                        </button>
                    </div>
                </div>

                {mode === 'ticker' && (
                    <div className="inline-flex items-center gap-1.5">
                        <span className="text-[11px] text-[var(--text-muted)]">Tốc độ chạy:</span>
                        <select
                            className="ops-select ops-select--sm"
                            value={speed}
                            onChange={(e) => onSpeedChange(e.target.value as BannerTickerSpeed)}
                            aria-label="Tốc độ dòng chữ chạy"
                        >
                            {(Object.keys(TICKER_SPEED_CONFIG) as BannerTickerSpeed[]).map((k) => (
                                <option key={k} value={k}>
                                    {TICKER_SPEED_CONFIG[k].label}
                                </option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
                <textarea
                    rows={2}
                    className="flex-[1_1_320px] px-2.5 py-[7px] border border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-primary)] text-[12.5px] resize-y outline-none"
                    value={bannerText}
                    onChange={(e) => onBannerTextChange(e.target.value)}
                    placeholder={
                        mode === 'ticker'
                            ? 'Nhập nội dung dòng chữ chạy hiển thị trên layout cho toàn bộ cuộc họp...'
                            : 'Nhập nội dung tin hiển thị trên Layout cuộc họp (hỗ trợ nhiều dòng bằng Enter)...'
                    }
                />
                <button
                    type="button"
                    disabled={busy || !safeTrim(bannerText)}
                    onClick={() => onPublishBanner(bannerText)}
                    className="ops-btn ops-btn--sm ops-btn--success"
                >
                    <Play size={12} />
                    {mode === 'ticker' ? (tickerActive ? 'Cập nhật chữ chạy' : 'Phát chữ chạy') : 'Hiển thị Banner'}
                </button>
                {tickerActive && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={onStopTicker}
                        className="ops-btn ops-btn--sm ops-btn--amber"
                        title="Tạm dừng trượt chữ (giữ khung chữ hiện tại trên màn hình)"
                    >
                        <Pause size={12} /> Dừng trượt
                    </button>
                )}
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                        onBannerTextChange('');
                        onClearBanner();
                    }}
                    className="ops-btn ops-btn--sm ops-btn--danger"
                >
                    <Trash2 size={12} /> Xóa Banner
                </button>
            </div>

            {tickerActive && tickerPreview && (
                <div className="px-2.5 py-1.5 bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center gap-2 text-xs">
                    <span className="ops-badge ops-badge--emerald shrink-0">ĐANG CHẠY CHỮ</span>
                    <span className="ops-mono text-[var(--text-primary)] truncate">{tickerPreview}</span>
                </div>
            )}

            <div className="flex gap-1.5 flex-wrap">
                {BANNER_QUICK_TEMPLATES.map((tpl, i) => (
                    <button
                        key={i}
                        type="button"
                        onClick={() => onBannerTextChange(tpl)}
                        className="ops-btn ops-btn--xs font-medium text-[var(--text-muted)]"
                    >
                        + {tpl}
                    </button>
                ))}
            </div>
        </div>
    )
);
