import { memo, type FC } from 'react';

const BANNER_QUICK_TEMPLATES = [
    'Cuộc họp sắp bắt đầu, vui lòng tắt micro khi chưa phát biểu.',
    'Cuộc họp đang được ghi hình và lưu trữ.',
    'Vui lòng bấm biểu tượng Giơ tay nếu có yêu cầu phát biểu.',
];

interface BannerTabProps {
    busy: boolean;
    bannerText: string;
    onBannerTextChange: (value: string) => void;
    onSetBanner: (text: string) => void;
}

export const BannerTab: FC<BannerTabProps> = memo(
    ({ busy, bannerText, onBannerTextChange, onSetBanner }) => (
        <div className="ops-subpanel p-3">
            <div className="flex items-center gap-2 flex-wrap">
                <textarea
                    rows={2}
                    className="flex-[1_1_320px] px-2.5 py-[7px] border border-[var(--border-default)] bg-[var(--surface-input)] text-[var(--text-primary)] text-[12.5px] resize-y outline-none"
                    value={bannerText}
                    onChange={(e) => onBannerTextChange(e.target.value)}
                    placeholder="Nhập nội dung tin hiển thị trên Layout cuộc họp (hỗ trợ nhiều dòng bằng Enter)..."
                />
                <button
                    type="button"
                    disabled={busy || !bannerText.trim()}
                    onClick={() => onSetBanner(bannerText)}
                    className="ops-btn ops-btn--sm ops-btn--success"
                >
                    Hiển thị Banner
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                        onBannerTextChange('');
                        onSetBanner('');
                    }}
                    className="ops-btn ops-btn--sm ops-btn--danger"
                >
                    Xóa Banner
                </button>
            </div>
            <div className="flex gap-1.5 flex-wrap mt-2">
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
