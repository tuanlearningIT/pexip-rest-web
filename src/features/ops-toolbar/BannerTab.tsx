import { memo, type CSSProperties, type FC } from 'react';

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
        <div className="ops-subpanel" style={styles.sectionBox}>
            <div style={styles.inlineRow}>
                <textarea
                    rows={2}
                    style={styles.textarea}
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
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {BANNER_QUICK_TEMPLATES.map((tpl, i) => (
                    <button
                        key={i}
                        type="button"
                        onClick={() => onBannerTextChange(tpl)}
                        className="ops-btn ops-btn--xs"
                        style={{ fontWeight: 500, color: 'var(--text-muted)' }}
                    >
                        + {tpl}
                    </button>
                ))}
            </div>
        </div>
    )
);

const styles: Record<string, CSSProperties> = {
    sectionBox: { padding: 12 },
    inlineRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    textarea: {
        flex: '1 1 320px',
        padding: '7px 10px',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--border-default)',
        backgroundColor: 'var(--surface-input)',
        color: 'var(--text-primary)',
        fontSize: 12.5,
        resize: 'vertical',
        outline: 'none',
    },
};
