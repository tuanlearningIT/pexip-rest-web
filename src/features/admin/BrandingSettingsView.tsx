import { useEffect, useState, type ChangeEvent, type CSSProperties, type FC } from 'react';
import { Palette, Save, Upload } from 'lucide-react';
import type { PexipIvrTheme } from '@contracts/cluster';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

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
                if (!cancelled) setThemes(list);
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 11 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Palette size={15} color="var(--text-accent)" />
                    <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                        Nhận diện Thương hiệu Khách hàng (Console, Login &amp; Portal)
                    </strong>
                </div>

                <div style={styles.grid}>
                    <div style={styles.field}>
                        <label style={styles.label}>Tên phần mềm / Hệ thống</label>
                        <input className="ops-input ops-input--sm" value={appName} onChange={(e) => setAppName(e.target.value)} />
                    </div>
                    <div style={styles.field}>
                        <label style={styles.label}>Tên Đơn vị / Khách hàng</label>
                        <input className="ops-input ops-input--sm" value={orgName} onChange={(e) => setOrgName(e.target.value)} />
                    </div>
                    <div style={styles.field}>
                        <label style={styles.label}>Dòng mô tả phụ</label>
                        <input className="ops-input ops-input--sm" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
                    </div>
                    <div style={styles.field}>
                        <label style={styles.label}>Màu nhấn chủ đạo (Accent Color)</label>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} style={{ width: 38, height: 30, border: 'none', background: 'none' }} />
                            <input className="ops-input ops-input--sm ops-mono" style={{ width: 110 }} value={accentColor} onChange={(e) => setAccentColor(e.target.value)} />
                        </div>
                    </div>
                    <div style={styles.field}>
                        <label style={styles.label}>Pexip IVR Theme mặc định</label>
                        <select className="ops-select ops-select--sm" value={defaultIvrThemeId} onChange={(e) => setDefaultIvrThemeId(e.target.value)}>
                            <option value="">Mặc định của Pexip</option>
                            {themes.map((t) => (
                                <option key={t.id} value={String(t.id)}>{t.name}</option>
                            ))}
                        </select>
                    </div>
                    <div style={styles.field}>
                        <label style={styles.label}>Logo đơn vị (PNG / SVG / WEBP ≤ 512KB)</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            {previewUrl && <img src={previewUrl} alt="Logo" style={styles.previewImg} />}
                            <label className="ops-btn ops-btn--sm" style={{ cursor: 'pointer' }}>
                                <Upload size={12} /> Chọn file Logo
                                <input type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" onChange={handleFile} style={{ display: 'none' }} />
                            </label>
                        </div>
                    </div>
                </div>

                {notice && (
                    <div
                        style={{
                            padding: '8px 10px',
                            borderRadius: 'var(--radius-md)',
                            fontSize: 12,
                            backgroundColor: notice.tone === 'error' ? 'var(--badge-red-bg)' : 'var(--badge-emerald-bg)',
                            border: `1px solid ${notice.tone === 'error' ? 'var(--badge-red-border)' : 'var(--badge-emerald-border)'}`,
                            color: notice.tone === 'error' ? 'var(--badge-red-text)' : 'var(--badge-emerald-text)',
                        }}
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

const styles: Record<string, CSSProperties> = {
    grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 },
    field: { display: 'flex', flexDirection: 'column', gap: 5 },
    label: { fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' },
    previewImg: { width: 40, height: 40, borderRadius: 'var(--radius-md)', objectFit: 'contain', border: '1px solid var(--border-subtle)', padding: 3 },
};
