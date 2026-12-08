import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type FC } from 'react';
import { CalendarClock, Edit3, Play, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type { DialTarget, ScheduledMeeting } from '@contracts/cluster';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { opsApi } from '@/services';
import { getErrorMessage } from '@/utils/formatters';
import {
    getCustomLayoutsVersion,
    getSelectableLayoutOptions,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';

const SCHEDULE_STATUS_LABELS: Record<ScheduledMeeting['status'], string> = {
    scheduled: 'Đã lên lịch',
    active: 'Đang diễn ra',
    completed: 'Hoàn tất',
    cancelled: 'Đã hủy',
    error: 'Lỗi',
};

function toLocalDateTimeInput(epochMs: number): string {
    const d = new Date(epochMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SchedulerView: FC = () => {
    const { addressEntries, templates } = useOpsDirectory();
    const [items, setItems] = useState<ScheduledMeeting[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);

    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [templateId, setTemplateId] = useState('');
    const [vmrAlias, setVmrAlias] = useState('');
    const [startVal, setStartVal] = useState(() => toLocalDateTimeInput(Date.now() + 5 * 60_000));
    const [endVal, setEndVal] = useState(() => toLocalDateTimeInput(Date.now() + 65 * 60_000));
    const [layout, setLayout] = useState('1:7');
    const [bannerText, setBannerText] = useState('');
    const [autoCreateVmr, setAutoCreateVmr] = useState(false);
    const [hostPin, setHostPin] = useState('');
    const [autoRecord, setAutoRecord] = useState(true);
    const [autoEnd, setAutoEnd] = useState(false);
    const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(() => new Set());
    const [saving, setSaving] = useState(false);

    const customLayoutsVersion = useSyncExternalStore(
        subscribeCustomLayouts,
        getCustomLayoutsVersion,
        getCustomLayoutsVersion
    );

    useEffect(() => {
        void syncCustomLayoutsFromBackend();
    }, []);

    const layoutOptions = useMemo(() => {
        void customLayoutsVersion;
        return getSelectableLayoutOptions(layout);
    }, [customLayoutsVersion, layout]);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setItems(await opsApi.listSchedules());
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let cancelled = false;
        void opsApi
            .listSchedules()
            .then((list) => {
                if (!cancelled) {
                    setItems(list);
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

    const toggleEntry = (id: string) => {
        setSelectedEntryIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const resetForm = () => {
        setEditingId(null);
        setTitle('');
        setDescription('');
        setTemplateId('');
        setVmrAlias('');
        setStartVal(toLocalDateTimeInput(Date.now() + 5 * 60_000));
        setEndVal(toLocalDateTimeInput(Date.now() + 65 * 60_000));
        setLayout('1:7');
        setBannerText('');
        setAutoCreateVmr(false);
        setHostPin('');
        setAutoRecord(true);
        setAutoEnd(false);
        setSelectedEntryIds(new Set());
    };

    const handleSelectTemplate = (id: string) => {
        setTemplateId(id);
        const tpl = templates.find((t) => t.id === id);
        if (!tpl) return;
        if (!title.trim()) setTitle(tpl.name);
        setVmrAlias(tpl.vmrAlias);
        setLayout(tpl.layout || '1:7');
        setBannerText(tpl.bannerText ?? '');
        setAutoRecord(Boolean(tpl.record));
        setSelectedEntryIds(new Set(tpl.participantIds));
    };

    const startEdit = (s: ScheduledMeeting) => {
        setEditingId(s.id);
        setTitle(s.title);
        setDescription(s.description ?? '');
        setTemplateId(s.templateId ?? '');
        setVmrAlias(s.vmrAlias);
        setStartVal(toLocalDateTimeInput(s.startAt));
        setEndVal(toLocalDateTimeInput(s.endAt));
        setLayout(s.layout || '1:7');
        setBannerText(s.bannerText ?? '');
        setAutoCreateVmr(Boolean(s.autoCreateVmr));
        setHostPin(s.hostPin ?? '');
        setAutoRecord(Boolean(s.autoRecord));
        setAutoEnd(Boolean(s.autoEnd));
        const targetAliases = new Set(s.inviteTargets.map((t) => t.alias.toLowerCase()));
        const matchedIds = addressEntries
            .filter((e) => targetAliases.has(e.alias.toLowerCase()))
            .map((e) => e.id);
        setSelectedEntryIds(new Set(matchedIds));
        setError(null);
    };

    const handleSave = async () => {
        if (!title.trim() || !vmrAlias.trim()) {
            setError('Nhập tiêu đề cuộc họp và Alias VMR.');
            return;
        }
        const startAt = new Date(startVal).getTime();
        const endAt = new Date(endVal).getTime();
        if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
            setError('Giờ kết thúc phải lớn hơn giờ bắt đầu.');
            return;
        }
        const inviteTargets: DialTarget[] = addressEntries
            .filter((e) => selectedEntryIds.has(e.id))
            .map((e) => ({
                alias: e.alias,
                protocol: e.protocol,
                displayName: e.name,
                role: e.defaultRole,
                dtmf: e.dtmf,
                source: 'addressbook',
            }));

        setSaving(true);
        setError(null);
        try {
            await opsApi.saveSchedule({
                ...(editingId ? { id: editingId } : {}),
                title: title.trim(),
                description: description.trim(),
                templateId: templateId || undefined,
                vmrAlias: vmrAlias.trim(),
                startAt,
                endAt,
                layout,
                bannerText: bannerText.trim(),
                autoCreateVmr,
                hostPin: hostPin.trim(),
                autoRecord,
                autoEnd,
                inviteTargets,
            });
            resetForm();
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSaving(false);
        }
    };

    const handleRunNow = async (s: ScheduledMeeting) => {
        setError(null);
        try {
            await opsApi.runScheduleNow(s.id);
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDelete = async (s: ScheduledMeeting) => {
        if (!window.confirm(`Xóa lịch họp "${s.title}"?`)) return;
        setError(null);
        try {
            await opsApi.deleteSchedule(s.id);
            if (editingId === s.id) resetForm();
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <CalendarClock size={14} color="var(--text-accent)" />
                        {editingId ? 'Đang chỉnh sửa Lịch họp Tự động' : 'Đăng ký Lịch họp Tự động (Server Cron 15s)'}
                    </strong>
                    <div style={{ display: 'flex', gap: 6 }}>
                        {editingId && (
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
                    <input className="ops-input ops-input--sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên cuộc họp (VD: Giao ban đầu tuần)" />
                    <input className="ops-input ops-input--sm" value={vmrAlias} onChange={(e) => setVmrAlias(e.target.value)} placeholder="Alias VMR (VD: 20500200)" />
                    <input className="ops-input ops-input--sm" type="datetime-local" value={startVal} onChange={(e) => setStartVal(e.target.value)} title="Giờ tự động mở phòng" />
                    <input className="ops-input ops-input--sm" type="datetime-local" value={endVal} onChange={(e) => setEndVal(e.target.value)} title="Giờ kết thúc" />
                    <SmartLayoutPicker
                        busy={saving}
                        currentLayout={layout}
                        quickLayouts={layoutOptions}
                        onSelectLayout={setLayout}
                        align="right"
                        fullWidth
                    />
                    <input className="ops-input ops-input--sm" value={bannerText} onChange={(e) => setBannerText(e.target.value)} placeholder="Banner tự hiển thị (tùy chọn)" />
                    <input className="ops-input ops-input--sm" value={hostPin} onChange={(e) => setHostPin(e.target.value)} placeholder="Host PIN (nếu tạo VMR mới)" />
                    {templates.length > 0 && (
                        <select
                            className="ops-select ops-select--sm"
                            value={templateId}
                            onChange={(e) => handleSelectTemplate(e.target.value)}
                            title="Điền nhanh cấu hình từ Mẫu cuộc họp"
                        >
                            <option value="">Chọn nhanh từ Mẫu cuộc họp...</option>
                            {templates.map((tpl) => (
                                <option key={tpl.id} value={tpl.id}>
                                    Mẫu: {tpl.name} ({tpl.vmrAlias})
                                </option>
                            ))}
                        </select>
                    )}
                </div>

                <textarea
                    className="ops-input ops-input--sm"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Nội dung họp / chương trình nghị sự (tùy chọn)..."
                    style={{ resize: 'vertical', minHeight: 46, fontFamily: 'inherit' }}
                />

                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--text-secondary)' }}>
                    <label style={styles.checkLabel}>
                        <input type="checkbox" checked={autoCreateVmr} onChange={(e) => setAutoCreateVmr(e.target.checked)} />
                        Tự tạo VMR nếu chưa tồn tại
                    </label>
                    <label style={styles.checkLabel}>
                        <input type="checkbox" checked={autoRecord} onChange={(e) => setAutoRecord(e.target.checked)} />
                        Tự động bật Ghi hình Dual-Stream
                    </label>
                    <label style={styles.checkLabel}>
                        <input type="checkbox" checked={autoEnd} onChange={(e) => setAutoEnd(e.target.checked)} />
                        Tự động kết thúc phòng khi hết giờ
                    </label>
                </div>

                {addressEntries.length > 0 && (
                    <div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 5 }}>
                            Chọn điểm cầu tự động gọi ra khi đến giờ ({selectedEntryIds.size} đã chọn):
                        </div>
                        <div style={styles.chipsWrap}>
                            {addressEntries.map((e) => {
                                const picked = selectedEntryIds.has(e.id);
                                return (
                                    <button
                                        key={e.id}
                                        type="button"
                                        onClick={() => toggleEntry(e.id)}
                                        className={`ops-btn ops-btn--xs ${picked ? 'ops-btn--sky-soft' : ''}`}
                                    >
                                        {picked ? '✓ ' : ''}{e.name}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSave()}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        {editingId ? <Save size={12} /> : <Plus size={12} />}
                        {saving ? 'Đang lưu...' : editingId ? 'Cập nhật lịch họp' : 'Tạo lịch họp tự động'}
                    </button>
                </div>
            </div>

            {error && <div style={styles.errorBox}>{error}</div>}

            <div style={styles.tableWrap}>
                <table style={styles.table}>
                    <thead>
                        <tr>
                            <th style={styles.th}>Cuộc họp</th>
                            <th style={styles.th}>VMR</th>
                            <th style={styles.th}>Bắt đầu → Kết thúc</th>
                            <th style={styles.th}>Tự động</th>
                            <th style={styles.th}>Trạng thái</th>
                            <th style={styles.th}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {items.length === 0 ? (
                            <tr>
                                <td colSpan={6} style={{ ...styles.td, textAlign: 'center', color: 'var(--text-muted)' }}>
                                    {loading ? 'Đang tải lịch họp...' : 'Chưa có lịch họp nào được đăng ký.'}
                                </td>
                            </tr>
                        ) : (
                            items.map((s) => (
                                <tr key={s.id}>
                                    <td style={styles.td}>
                                        <strong>{s.title}</strong>
                                        {s.description && (
                                            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                                                {s.description}
                                            </div>
                                        )}
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                                            Layout {s.layout} · {s.inviteTargets.length} đầu cuối mời
                                        </div>
                                    </td>
                                    <td style={styles.td} className="ops-mono">{s.vmrAlias}</td>
                                    <td style={styles.td} className="ops-tabular">
                                        {new Date(s.startAt).toLocaleString('vi-VN', { hour12: false })}
                                        <br />
                                        → {new Date(s.endAt).toLocaleString('vi-VN', { hour12: false })}
                                    </td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                                            {s.autoRecord && <span className="ops-badge ops-badge--red">REC</span>}
                                            {s.autoEnd && <span className="ops-badge ops-badge--amber">Auto-End</span>}
                                            {s.autoCreateVmr && <span className="ops-badge ops-badge--sky">Auto-VMR</span>}
                                        </div>
                                    </td>
                                    <td style={styles.td}>
                                        <span
                                            className={`ops-badge ${
                                                s.status === 'active'
                                                    ? 'ops-badge--emerald'
                                                    : s.status === 'error'
                                                        ? 'ops-badge--red'
                                                        : s.status === 'completed'
                                                            ? ''
                                                            : 'ops-badge--sky'
                                            }`}
                                            title={s.lastError}
                                        >
                                            {SCHEDULE_STATUS_LABELS[s.status] ?? s.status}
                                        </span>
                                    </td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', gap: 5 }}>
                                            {s.status !== 'active' && (
                                                <button
                                                    type="button"
                                                    onClick={() => void handleRunNow(s)}
                                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                                    title="Chạy mở phòng ngay bây giờ"
                                                >
                                                    <Play size={11} /> Chạy ngay
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => startEdit(s)}
                                                className="ops-btn ops-btn--xs"
                                                title="Chỉnh sửa lịch họp"
                                            >
                                                <Edit3 size={11} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => void handleDelete(s)}
                                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                title="Xóa lịch họp"
                                            >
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
    formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 8 },
    checkLabel: { display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' },
    chipsWrap: { display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 96, overflowY: 'auto' },
    errorBox: {
        padding: '8px 10px',
        borderRadius: 'var(--radius-md)',
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', maxHeight: 340, overflowY: 'auto', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' },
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
