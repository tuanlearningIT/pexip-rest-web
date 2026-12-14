import { useEffect, useState, type ChangeEvent, type FC } from 'react';
import { CloudUpload, ImagePlus, Palette, Save, Trash2, Upload } from 'lucide-react';
import type { PexipIvrTheme } from '@contracts/cluster';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';
import { renderPexipThemeBackgroundJpeg } from './pexipThemeCanvas';

const FIELD_CLASS = 'flex flex-col gap-[5px]';
const LABEL_CLASS = 'text-[11.5px] font-semibold text-[var(--text-secondary)]';
const MAX_LOGO_SIZE = 512 * 1024;
const MAX_BG_SIZE = 2 * 1024 * 1024;

export const BrandingSettingsView: FC = () => {
    const { branding, setBrandingLocal } = useOpsAuth();
    const [appName, setAppName] = useState(branding.appName);
    const [orgName, setOrgName] = useState(branding.orgName);
    const [subtitle, setSubtitle] = useState(branding.subtitle);
    const [accentColor, setAccentColor] = useState(branding.accentColor || '#38BDF8');
    const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
    const [previewUrl, setPreviewUrl] = useState(branding.logoUrl);
    const [clearLogoRequested, setClearLogoRequested] = useState(false);
    const [backgroundDataUrl, setBackgroundDataUrl] = useState<string | undefined>(undefined);
    const [bgPreviewUrl, setBgPreviewUrl] = useState(branding.backgroundUrl ?? '');
    const [clearBgRequested, setClearBgRequested] = useState(false);
    const [themes, setThemes] = useState<PexipIvrTheme[]>([]);
    const [defaultIvrThemeId, setDefaultIvrThemeId] = useState<string>(
        branding.defaultIvrThemeId ? String(branding.defaultIvrThemeId) : ''
    );
    const [saving, setSaving] = useState(false);
    const [publishingTheme, setPublishingTheme] = useState(false);
    const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .listIvrThemes()
            .then((list) => {
                if (!cancelled) setThemes(Array.isArray(list) ? list : []);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);

    const handleLogoFile = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > MAX_LOGO_SIZE) {
            setNotice({ tone: 'error', text: 'File logo phải nhỏ hơn 512 KB.' });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            setLogoDataUrl(dataUrl);
            setPreviewUrl(dataUrl);
            setClearLogoRequested(false);
        };
        reader.readAsDataURL(file);
    };

    const handleBgFile = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > MAX_BG_SIZE) {
            setNotice({ tone: 'error', text: 'Ảnh hình nền phải nhỏ hơn hoặc bằng 2 MB.' });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            setBackgroundDataUrl(dataUrl);
            setBgPreviewUrl(dataUrl);
            setClearBgRequested(false);
        };
        reader.readAsDataURL(file);
    };

    const persistBranding = async (overrideThemeId?: number | null) => {
        const resolvedThemeId =
            overrideThemeId !== undefined
                ? overrideThemeId
                : defaultIvrThemeId
                  ? Number(defaultIvrThemeId)
                  : null;
        const saved = await opsApi.updateBranding({
            appName: appName.trim(),
            orgName: orgName.trim(),
            subtitle: subtitle.trim(),
            accentColor,
            defaultIvrThemeId: resolvedThemeId,
            ...(logoDataUrl
                ? { logoDataUrl }
                : clearLogoRequested
                  ? { logoUrl: '' }
                  : {}),
            ...(backgroundDataUrl
                ? { backgroundDataUrl }
                : clearBgRequested
                  ? { backgroundUrl: '' }
                  : {}),
        });
        setBrandingLocal(saved);
        setLogoDataUrl(undefined);
        setBackgroundDataUrl(undefined);
        setClearLogoRequested(false);
        setClearBgRequested(false);
        setPreviewUrl(saved.logoUrl);
        setBgPreviewUrl(saved.backgroundUrl ?? '');
        return saved;
    };

    const handleSave = async () => {
        setSaving(true);
        setNotice(null);
        try {
            await persistBranding();
            setNotice({ tone: 'info', text: 'Đã lưu nhận diện khách hàng (Logo, Màu sắc, Hình nền) thành công.' });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setSaving(false);
        }
    };

    const handlePublishPexipTheme = async () => {
        setPublishingTheme(true);
        setNotice(null);
        try {
            const jpegDataUrl = await renderPexipThemeBackgroundJpeg({
                orgName: orgName.trim(),
                appName: appName.trim(),
                subtitle: subtitle.trim(),
                accentColor,
                logoSrc: previewUrl,
                backgroundSrc: bgPreviewUrl,
            });
            const themeName = `${(orgName.trim() || appName.trim() || 'Customer').slice(0, 60)} Branding`;
            const published = await opsApi.publishBrandingIvrTheme({
                name: themeName,
                themeId: defaultIvrThemeId ? Number(defaultIvrThemeId) : null,
                backgroundJpegBase64: jpegDataUrl,
            });
            setDefaultIvrThemeId(String(published.id));
            setThemes((prev) =>
                prev.some((t) => t.id === published.id) ? prev : [...prev, published]
            );
            await persistBranding(published.id);
            setNotice({
                tone: 'info',
                text: `Đã đóng gói & đồng bộ Theme "${published.name}" (#${published.id}) lên giao diện cuộc họp Pexip MCU.`,
            });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setPublishingTheme(false);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="ops-subpanel p-3.5 flex flex-col gap-[11px]">
                <div className="flex items-center gap-2">
                    <Palette size={15} className="text-[var(--text-accent)]" />
                    <strong className="text-[13px] text-[var(--text-primary)]">
                        Nhận diện Thương hiệu Khách hàng (Giao diện Cuộc họp, Console &amp; Login)
                    </strong>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Tên phần mềm / Hệ thống</label>
                        <input className="ops-input ops-input--sm" value={appName} onChange={(e) => setAppName(e.target.value)} />
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Tên Đơn vị / Khách hàng</label>
                        <input className="ops-input ops-input--sm" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Dòng mô tả phụ</label>
                        <input className="ops-input ops-input--sm" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Màu nhấn chủ đạo (Accent Color)</label>
                        <div className="flex gap-2 items-center">
                            <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-[38px] h-[30px] border-0 bg-transparent" />
                            <input className="ops-input ops-input--sm ops-mono w-[110px]" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
                        </div>
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Pexip IVR Theme mặc định trên phòng họp</label>
                        <select className="ops-select ops-select--sm" value={defaultIvrThemeId} onChange={(e) => setDefaultIvrThemeId(e.target.value)}>
                            <option value="">Mặc định của Pexip</option>
                            {themes.map((t) => (
                                <option key={t.id} value={String(t.id)}>{t.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Logo đơn vị (PNG / SVG / WEBP ≤ 512KB)</label>
                        <div className="flex items-center gap-2 flex-wrap">
                            {previewUrl && (
                                <img src={previewUrl} alt="Logo" className="w-10 h-10 object-contain border border-[var(--border-subtle)] p-[3px]" />
                            )}
                            <label className="ops-btn ops-btn--sm cursor-pointer">
                                <Upload size={12} /> Chọn Logo
                                <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" onChange={handleLogoFile} className="hidden" />
                            </label>
                            {previewUrl && (
                                <button
                                    type="button"
                                    onClick={() => { setLogoDataUrl(undefined); setPreviewUrl(''); setClearLogoRequested(true); }}
                                    className="ops-btn ops-btn--xs ops-btn--danger"
                                    title="Xóa logo tùy chỉnh"
                                >
                                    <Trash2 size={11} /> Xóa logo
                                </button>
                            )}
                        </div>
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Hình nền cuộc họp &amp; đăng nhập (JPG / PNG / WEBP ≤ 2MB)</label>
                        <div className="flex items-center gap-2 flex-wrap">
                            {bgPreviewUrl && (
                                <img src={bgPreviewUrl} alt="Hình nền" className="w-16 h-10 object-cover border border-[var(--border-subtle)]" />
                            )}
                            <label className="ops-btn ops-btn--sm cursor-pointer">
                                <ImagePlus size={12} /> Chọn Hình nền
                                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleBgFile} className="hidden" />
                            </label>
                            {bgPreviewUrl && (
                                <button
                                    type="button"
                                    onClick={() => { setBackgroundDataUrl(undefined); setBgPreviewUrl(''); setClearBgRequested(true); }}
                                    className="ops-btn ops-btn--xs ops-btn--danger"
                                    title="Xóa hình nền tùy chỉnh"
                                >
                                    <Trash2 size={11} /> Xóa nền
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {notice && (
                    <div
                        className={`px-2.5 py-2 text-[12px] border ${
                            notice.tone === 'error'
                                ? 'bg-[var(--badge-red-bg)] border-[var(--badge-red-border)] text-[var(--badge-red-text)]'
                                : 'bg-[var(--badge-emerald-bg)] border-[var(--badge-emerald-border)] text-[var(--badge-emerald-text)]'
                        }`}
                    >
                        {notice.text}
                    </div>
                )}

                <div className="flex justify-end gap-2 flex-wrap">
                    <button
                        type="button"
                        disabled={saving || publishingTheme}
                        onClick={() => void handlePublishPexipTheme()}
                        className="ops-btn ops-btn--sm"
                        title="Kết xuất ảnh nền 1920x1080 kèm Logo/Màu sắc thành gói ZIP theme_version 2 và tải lên Pexip MCU"
                    >
                        <CloudUpload size={13} />
                        {publishingTheme ? 'Đang đẩy lên Pexip MCU...' : 'Đồng bộ lên Giao diện Cuộc họp Pexip'}
                    </button>
                    <button
                        type="button"
                        disabled={saving || publishingTheme}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        <Save size={13} /> {saving ? 'Đang lưu...' : 'Lưu nhận diện'}
                    </button>
                </div>
            </div>
        </div>
    );
};
