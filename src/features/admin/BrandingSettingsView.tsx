import { useEffect, useState, type ChangeEvent, type FC } from 'react';
import { Palette, Save, Upload } from 'lucide-react';
import type { PexipIvrTheme } from '@contracts/cluster';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

const FIELD_CLASS = 'flex flex-col gap-[5px]';
const LABEL_CLASS = 'text-[11.5px] font-semibold text-[var(--text-secondary)]';

export const BrandingSettingsView: FC = () => {
    const { branding, setBrandingLocal } = useOpsAuth();
    const [appName, setAppName] = useState(branding.appName);
    const [orgName, setOrgName] = useState(branding.orgName);
    const [subtitle, setSubtitle] = useState(branding.subtitle);
    const [accentColor, setAccentColor] = useState(branding.accentColor || '#38BDF8');
    const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
    const [previewUrl, setPreviewUrl] = useState(branding.logoUrl);
    const [themes, setThemes] = useState<PexipIvrTheme[]>([]);
    const [defaultIvrThemeId, setDefaultIvrThemeId] = useState<string>(
        branding.defaultIvrThemeId ? String(branding.defaultIvrThemeId) : ''
    );
    const [saving, setSaving] = useState(false);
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

    const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 512 * 1024) {
            setNotice({ tone: 'error', text: 'File logo phải nhỏ hơn 512 KB.' });
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            setLogoDataUrl(dataUrl);
            setPreviewUrl(dataUrl);
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleSave = async () => {
        setSaving(true);
        setNotice(null);
        try {
            const saved = await opsApi.updateBranding({
                appName: appName.trim(),
                orgName: orgName.trim(),
                subtitle: subtitle.trim(),
                accentColor,
                defaultIvrThemeId: defaultIvrThemeId ? Number(defaultIvrThemeId) : null,
                ...(logoDataUrl ? { logoDataUrl } : {}),
            });
            setBrandingLocal(saved);
            setLogoDataUrl(undefined);
            setPreviewUrl(saved.logoUrl);
            setNotice({ tone: 'info', text: 'Đã lưu nhận diện khách hàng thành công.' });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-col gap-3">
            <div className="ops-subpanel p-3.5 flex flex-col gap-[11px]">
                <div className="flex items-center gap-2">
                    <Palette size={15} className="text-[var(--text-accent)]" />
                    <strong className="text-[13px] text-[var(--text-primary)]">
                        Nhận diện Thương hiệu Khách hàng (Console, Login &amp; Portal)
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
                        <label className={LABEL_CLASS}>Pexip IVR Theme mặc định</label>
                        <select className="ops-select ops-select--sm" value={defaultIvrThemeId} onChange={(e) => setDefaultIvrThemeId(e.target.value)}>
                            <option value="">Mặc định của Pexip</option>
                            {themes.map((t) => (
                                <option key={t.id} value={String(t.id)}>{t.name}</option>
                            ))}
                        </select>
                    </div>
                    <div className={FIELD_CLASS}>
                        <label className={LABEL_CLASS}>Logo đơn vị (PNG / SVG / WEBP ≤ 512KB)</label>
                        <div className="flex items-center gap-2.5">
                            {previewUrl && (
                                <img
                                    src={previewUrl}
                                    alt="Logo"
                                    className="w-10 h-10 object-contain border border-[var(--border-subtle)] p-[3px]"
                                />
                            )}
                            <label className="ops-btn ops-btn--sm cursor-pointer">
                                <Upload size={12} /> Chọn file Logo
                                <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" onChange={handleFile} className="hidden" />
                            </label>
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

                <div>
                    <button type="button" disabled={saving} onClick={() => void handleSave()} className="ops-btn ops-btn--sm ops-btn--primary">
                        <Save size={12} /> {saving ? 'Đang lưu...' : 'Lưu nhận diện thương hiệu'}
                    </button>
                </div>
            </div>
        </div>
    );
};
