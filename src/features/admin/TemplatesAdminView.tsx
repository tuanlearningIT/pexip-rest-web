import { useState, type CSSProperties, type FC } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { useOpsBackend } from '../../context/OpsBackendContext';
import { opsApi } from '../../services';
import { getErrorMessage } from '../../utils/formatters';

export const TemplatesAdminView: FC = () => {
    const { templates, addressEntries } = useOpsBackend();
    const [name, setName] = useState('');
    const [vmrAlias, setVmrAlias] = useState('');
    const [layout, setLayout] = useState('1:7');
    const [bannerText, setBannerText] = useState('');
    const [record, setRecord] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const toggleId = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleSave = async () => {
        if (!name.trim() || !vmrAlias.trim()) {
            setError('Nhập tên mẫu và alias phòng họp VMR.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await opsApi.saveTemplate({
                name: name.trim(),
                vmrAlias: vmrAlias.trim(),
                layout,
                bannerText: bannerText.trim(),
                participantIds: Array.from(selectedIds),
                record,
            });
            setName('');
            setVmrAlias('');
            setBannerText('');
            setSelectedIds(new Set());
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleStart = async (id: string) => {
        setBusy(true);
        setError(null);
        try {
            await opsApi.startTemplate(id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleDelete = async (id: string) => {
        if (!window.confirm('Xóa mẫu cuộc họp này?')) return;
        setError(null);
        try {
            await opsApi.deleteTemplate(id);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
                <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>Tạo Mẫu cuộc họp dùng chung (Server)</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input className="ops-input ops-input--sm" style={{ flex: '1 1 180px' }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên mẫu (VD: Họp Ban Giám đốc)" />
                    <input className="ops-input ops-input--sm" style={{ width: 150 }} value={vmrAlias} onChange={(e) => setVmrAlias(e.target.value)} placeholder="VMR Alias" />
                    <select className="ops-select ops-select--sm" value={layout} onChange={(e) => setLayout(e.target.value)}>
                        {['1:7', '2:21', '1:21', '1:33', '2x2', '3x3', '1:0', 'ac'].map((l) => (
                            <option key={l} value={l}>Layout {l}</option>
                        ))}
                    </select>
                    <input className="ops-input ops-input--sm" style={{ flex: '1 1 180px' }} value={bannerText} onChange={(e) => setBannerText(e.target.value)} placeholder="Banner mặc định (tùy chọn)" />
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} />
                        Tự ghi hình REC
                    </label>
                </div>

                {addressEntries.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 100, overflowY: 'auto' }}>
                        {addressEntries.map((e) => {
                            const picked = selectedIds.has(e.id);
                            return (
                                <button
                                    key={e.id}
                                    type="button"
                                    onClick={() => toggleId(e.id)}
                                    className={`ops-btn ops-btn--xs ${picked ? 'ops-btn--sky-soft' : ''}`}
                                >
                                    {picked ? '✓ ' : ''}{e.name}
                                </button>
                            );
                        })}
                    </div>
                )}

                <div>
                    <button type="button" disabled={busy} onClick={() => void handleSave()} className="ops-btn ops-btn--sm ops-btn--success">
                        <Plus size={12} /> Lưu mẫu cuộc họp
                    </button>
                </div>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {templates.length === 0 ? (
                    <div style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                        Chưa có mẫu cuộc họp dùng chung nào.
                    </div>
                ) : (
                    templates.map((t) => (
                        <div key={t.id} className="ops-subpanel" style={styles.row}>
                            <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>{t.name}</strong>
                                    <span className="ops-badge ops-badge--sky">{t.vmrAlias}</span>
                                    <span className="ops-badge">{t.layout}</span>
                                    {t.record && <span className="ops-badge ops-badge--red">Tự ghi REC</span>}
                                </div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                                    {t.participantIds.length} điểm cầu mời tự động
                                    {t.bannerText ? ` · Banner: "${t.bannerText}"` : ''}
                                </div>
                            </div>
                            <div style={{ display: 'flex', gap: 6 }}>
                                <button type="button" disabled={busy} onClick={() => void handleStart(t.id)} className="ops-btn ops-btn--sm ops-btn--primary">
                                    <Play size={12} /> Chạy mẫu
                                </button>
                                <button type="button" onClick={() => void handleDelete(t.id)} className="ops-btn ops-btn--sm ops-btn--red-soft">
                                    <Trash2 size={12} />
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
};

const styles: Record<string, CSSProperties> = {
    row: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', flexWrap: 'wrap' },
    errorBox: {
        padding: '8px 10px',
        borderRadius: 8,
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
};
