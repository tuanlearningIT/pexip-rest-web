import { useCallback, useEffect, useState, type CSSProperties, type FC } from 'react';
import { CalendarClock, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import type { DialTarget, ScheduledMeeting } from '../../../shared/cluster';
import { useOpsBackend } from '../../context/OpsBackendContext';
import { opsApi } from '../../services';
import { getErrorMessage } from '../../utils/formatters';

function toLocalDateTimeInput(epochMs: number): string {
    const d = new Date(epochMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SchedulerView: FC = () => {
    const { addressEntries } = useOpsBackend();
    const [items, setItems] = useState<ScheduledMeeting[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [title, setTitle] = useState('');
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

    const handleCreate = async () => {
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
                title: title.trim(),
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
            setTitle('');
            setBannerText('');
            setSelectedEntryIds(new Set());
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
            await load();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ops-subpanel" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <CalendarClock size={14} color="var(--text-accent)" /> Đăng ký Lịch họp Tự động (Server Cron 15s)
                    </strong>
                    <button type="button" onClick={() => void load()} className="ops-btn ops-btn--xs">
                        <RefreshCw size={11} /> Làm mới
                    </button>
                </div>

                <div style={styles.formGrid}>
                    <input className="ops-input ops-input--sm" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tên cuộc họp (VD: Giao ban đầu tuần)" />
                    <input className="ops-input ops-input--sm" value={vmrAlias} onChange={(e) => setVmrAlias(e.target.value)} placeholder="Alias VMR (VD: 20500200)" />
                    <input className="ops-input ops-input--sm" type="datetime-local" value={startVal} onChange={(e) => setStartVal(e.target.value)} title="Giờ tự động mở phòng" />
                    <input className="ops-input ops-input--sm" type="datetime-local" value={endVal} onChange={(e) => setEndVal(e.target.value)} title="Giờ kết thúc" />
                    <select className="ops-select ops-select--sm" value={layout} onChange={(e) => setLayout(e.target.value)}>
                        {['1:7', '2:21', '1:21', '1:33', '2x2', '3x3', '1:0', 'ac'].map((l) => (
                            <option key={l} value={l}>Layout: {l}</option>
                        ))}
                    </select>
                    <input className="ops-input ops-input--sm" value={bannerText} onChange={(e) => setBannerText(e.target.value)} placeholder="Banner tự hiển thị (tùy chọn)" />
                    <input className="ops-input ops-input--sm" value={hostPin} onChange={(e) => setHostPin(e.target.value)} placeholder="Host PIN (nếu tạo VMR mới)" />
                </div>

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
                        onClick={() => void handleCreate()}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        <Plus size={12} /> {saving ? 'Đang lưu...' : 'Tạo lịch họp tự động'}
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
                                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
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
                                            {s.status}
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
                                                onClick={() => void handleDelete(s)}
                                                className="ops-btn ops-btn--xs ops-btn--red-soft"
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
        borderRadius: 8,
        backgroundColor: 'var(--badge-red-bg)',
        border: '1px solid var(--badge-red-border)',
        color: 'var(--badge-red-text)',
        fontSize: 12,
    },
    tableWrap: { overflowX: 'auto', maxHeight: 340, overflowY: 'auto', borderRadius: 9, border: '1px solid var(--border-subtle)' },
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
