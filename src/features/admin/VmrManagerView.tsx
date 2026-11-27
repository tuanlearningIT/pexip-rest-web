import { useCallback, useEffect, useState, type CSSProperties, type FC } from 'react';
import { Edit3, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type { PexipIvrTheme, VmrConfigItem } from '@contracts/cluster';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';

const HOST_VIEW_OPTIONS = [
    ['one_main_seven_pips', '1:7 (1 chính + 7 nhỏ)'],
    ['two_mains_twentyone_pips', '2:21 (2 chính + 21 nhỏ)'],
    ['one_main_twentyone_pips', '1:21 (1 chính + 21 nhỏ)'],
    ['one_main_thirtythree_pips', '1:33 (1 chính + 33 nhỏ)'],
    ['one_main_zero_pips', '1:0 (Toàn màn hình)'],
    ['four_mains_zero_pips', '2x2 (4 ô bằng nhau)'],
    ['nine_mains_zero_pips', '3x3 (9 ô bằng nhau)'],
    ['sixteen_mains_zero_pips', '4x4 (16 ô bằng nhau)'],
    ['ac', 'Adaptive Composition (ac)'],
] as const;

const HOST_VIEW_LABEL_MAP = new Map<string, string>(HOST_VIEW_OPTIONS);

export const VmrManagerView: FC = () => {
    const { branding } = useOpsAuth();
    const defaultIvrThemeUri = branding.defaultIvrThemeId
        ? `/api/admin/configuration/v1/ivr_theme/${branding.defaultIvrThemeId}/`
        : '';

    const [vmrs, setVmrs] = useState<VmrConfigItem[]>([]);
    const [themes, setThemes] = useState<PexipIvrTheme[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<number | null>(null);

    const [name, setName] = useState('');
    const [aliasesText, setAliasesText] = useState('');
    const [description, setDescription] = useState('');
    const [pin, setPin] = useState('');
    const [guestPin, setGuestPin] = useState('');
    const [allowGuests, setAllowGuests] = useState(true);
    const [hostView, setHostView] = useState('one_main_seven_pips');
    const [ivrTheme, setIvrTheme] = useState(defaultIvrThemeUri);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [vList, tList] = await Promise.all([
                opsApi.listVmrs(),
                opsApi.listIvrThemes().catch(() => []),
            ]);
            setVmrs(vList);
            setThemes(tList);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        void Promise.all([opsApi.listVmrs(), opsApi.listIvrThemes().catch(() => [])])
            .then(([vList, tList]) => {
                if (!cancelled) {
                    setVmrs(vList);
                    setThemes(tList);
                    setError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const resetForm = () => {
        setEditingId(null);
        setName('');
        setAliasesText('');
        setDescription('');
        setPin('');
        setGuestPin('');
        setAllowGuests(true);
        setHostView('one_main_seven_pips');
        setIvrTheme(defaultIvrThemeUri);
    };

    const startEdit = (v: VmrConfigItem) => {
        setEditingId(v.id);
        setName(v.name);
        setAliasesText(v.aliases.join(', '));
        setDescription(v.description);
        setPin(v.pin);
        setGuestPin(v.guest_pin);
        setAllowGuests(v.allow_guests);
        setHostView(v.host_view || 'one_main_seven_pips');
        setIvrTheme(v.ivr_theme || '');
    };

    const handleSave = async () => {
        if (!name.trim()) {
            setError('Nhập tên phòng họp VMR.');
            return;
        }
        const aliases = aliasesText
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean);
        const payload = {
            name: name.trim(),
            description: description.trim(),
            aliases: aliases.length ? aliases : [name.trim()],
            pin: pin.trim(),
            guest_pin: guestPin.trim(),
            allow_guests: allowGuests,
            host_view: hostView,
            guest_view: hostView,
            ivr_theme: ivrTheme || null,
        };
        setSaving(true);
        setError(null);
        try {
            if (editingId !== null) await opsApi.updateVmr(editingId, payload);
            else await opsApi.createVmr(payload);
            resetForm();
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (v: VmrConfigItem) => {
        if (!window.confirm(`Xóa phòng họp VMR "${v.name}" trên Pexip Management Node?`)) return;
        setError(null);
        try {
            await opsApi.deleteVmr(v.id);
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                        {editingId !== null ? `Đang sửa VMR #${editingId}` : 'Tạo phòng họp VMR mới trên Pexip'}
                    </strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                        {editingId !== null && (
                            <button type="button" onClick={resetForm} className="ops-btn ops-btn--xs">
                                <X size={11} /> Hủy sửa
                            </button>
                        )}
                        <button type="button" onClick={() => void load()} className="ops-btn ops-btn--xs">
                            <RefreshCw size={11} /> Làm mới
                        </button>
                    </div>
                </div>
                <div style={styles.formGrid}>
                    <input className="ops-input ops-input--sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên VMR (VD: VMR_PhongHop1)" />
                    <input className="ops-input ops-input--sm" value={aliasesText} onChange={(e) => setAliasesText(e.target.value)} placeholder="Aliases (phân tách dấu phẩy, VD: 20500200)" />
                    <input className="ops-input ops-input--sm" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Host PIN" />
                    <input className="ops-input ops-input--sm" value={guestPin} onChange={(e) => setGuestPin(e.target.value)} placeholder="Guest PIN (tùy chọn)" />
                    <select className="ops-select ops-select--sm" value={hostView} onChange={(e) => setHostView(e.target.value)}>
                        {HOST_VIEW_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                        ))}
                    </select>
                    <select className="ops-select ops-select--sm" value={ivrTheme} onChange={(e) => setIvrTheme(e.target.value)}>
                        <option value="">Theme mặc định của Pexip</option>
                        {themes.map((t) => (
                            <option key={t.id} value={`/api/admin/configuration/v1/ivr_theme/${t.id}/`}>
                                Theme: {t.name}
                            </option>
                        ))}
                    </select>
                    <input className="ops-input ops-input--sm" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả phòng họp..." />
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <input type="checkbox" checked={allowGuests} onChange={(e) => setAllowGuests(e.target.checked)} />
                        Cho phép Guest
                    </label>
                </div>
                <div>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        {editingId !== null ? <Save size={12} /> : <Plus size={12} />}
                        {saving ? 'Đang lưu...' : editingId !== null ? 'Cập nhật VMR' : 'Tạo VMR'}
                    </button>
                </div>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Tên VMR</th>
                            <th style={styles.th}>Aliases</th>
                            <th style={styles.th}>Host PIN</th>
                            <th style={styles.th}>Guest</th>
                            <th style={styles.th}>Layout mặc định</th>
                            <th style={styles.th}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {vmrs.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)' }}>
                                    {loading ? 'Đang đọc danh sách VMR...' : 'Chưa có phòng họp VMR nào.'}
                                </td>
                            </tr>
                        ) : (
                            vmrs.map((v) => (
                                <tr key={v.id}>
                                    <td style={styles.td}>
                                        <strong>{v.name}</strong>
                                        {v.description && (
                                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.description}</div>
                                        )}
                                    </td>
                                    <td style={styles.td} className="ops-mono">{v.aliases.join(', ') || '—'}</td>
                                    <td style={styles.td} className="ops-mono">{v.pin ? '••••' : 'Không'}</td>
                                    <td style={styles.td}>
                                        {v.allow_guests ? (
                                            <span className="ops-badge ops-badge--emerald">Cho phép</span>
                                        ) : (
                                            <span className="ops-badge">Chỉ Host</span>
                                        )}
                                    </td>
                                    <td style={styles.td}>{HOST_VIEW_LABEL_MAP.get(v.host_view) ?? v.host_view}</td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', gap: 5 }}>
                                            <button type="button" onClick={() => startEdit(v)} className="ops-btn ops-btn--xs">
                                                <Edit3 size={11} /> Sửa
                                            </button>
                                            <button type="button" onClick={() => void handleDelete(v)} className="ops-btn ops-btn--xs ops-btn--red-soft">
                                                <Trash2 size={11} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    formGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: 8,
        alignItems: 'center',
    },
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', maxHeight: 380, overflowY: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
    table: { width: '100%', borderCollapse: 'collapse', fontSize: 12 },
    th: {
        textAlign: 'left',
        padding: '8px 10px',
        backgroundColor: 'var(--surface-sub)',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border-subtle)',
        position: 'sticky',
        top: 0,
    },
    td: { padding: '8px 10px', borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-primary)' },
};
