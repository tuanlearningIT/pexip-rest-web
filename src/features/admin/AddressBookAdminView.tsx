import { useEffect, useMemo, useState, useSyncExternalStore, type FC } from 'react';
import { Edit3, FileText, Play, Plus, Save, Trash2, X } from 'lucide-react';
import type { ConferenceTemplate } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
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

export const AddressBookAdminView: FC = () => {
    const { templates, addressEntries } = useOpsDirectory();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [vmrAlias, setVmrAlias] = useState('');
    const [layout, setLayout] = useState('1:7');
    const [bannerText, setBannerText] = useState('');
    const [record, setRecord] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const validAddressIds = useMemo(
        () => new Set(addressEntries.map((e) => e.id)),
        [addressEntries]
    );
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

    const toggleId = (id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const resetForm = () => {
        setEditingId(null);
        setName('');
        setVmrAlias('');
        setLayout('1:7');
        setBannerText('');
        setRecord(false);
        setSelectedIds(new Set());
    };

    const startEdit = (t: ConferenceTemplate) => {
        setEditingId(t.id);
        setName(t.name);
        setVmrAlias(t.vmrAlias);
        setLayout(t.layout || '1:7');
        setBannerText(t.bannerText ?? '');
        setRecord(Boolean(t.record));
        setSelectedIds(
            new Set(
                addressEntries.length > 0
                    ? t.participantIds.filter((id) => validAddressIds.has(id))
                    : t.participantIds
            )
        );
        setError(null);
    };

    const handleSave = async () => {
        if (!name.trim() || !vmrAlias.trim()) {
            setError('Nhập tên mẫu và alias phòng họp VMR.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const existingTpl = editingId ? templates.find((t) => t.id === editingId) : undefined;
            const participantIds =
                addressEntries.length > 0
                    ? Array.from(selectedIds).filter((id) => validAddressIds.has(id))
                    : Array.from(selectedIds);
            await opsApi.saveTemplate({
                ...(editingId ? { id: editingId } : {}),
                name: name.trim(),
                vmrAlias: vmrAlias.trim(),
                layout,
                bannerText: bannerText.trim(),
                participantIds,
                record,
                ...(existingTpl?.pinnedSlotMap ? { pinnedSlotMap: existingTpl.pinnedSlotMap } : {}),
                ...(existingTpl?.clockPayload !== undefined ? { clockPayload: existingTpl.clockPayload } : {}),
            });
            resetForm();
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

    const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

    const executeDelete = async (id: string) => {
        setBusy(true);
        setError(null);
        try {
            await opsApi.deleteTemplate(id);
            if (editingId === id) resetForm();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    const handleDelete = (id: string) => {
        setDeleteTargetId(id);
    };

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="ops-subpanel p-3 flex flex-col gap-[9px] shrink-0">
                <div className="flex justify-between items-center">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">
                        {editingId ? 'Đang chỉnh sửa Mẫu cuộc họp' : 'Tạo Mẫu cuộc họp dùng chung (Server)'}
                    </strong>
                    {editingId && (
                        <button type="button" onClick={resetForm} className="ops-btn ops-btn--xs">
                            <X size={11} /> Hủy sửa
                        </button>
                    )}
                </div>
                <div className="flex gap-2 flex-wrap">
                    <input className="ops-input ops-input--sm flex-[1_1_180px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên mẫu (VD: Họp Ban Giám đốc)" />
                    <input className="ops-input ops-input--sm w-[150px]" value={vmrAlias} onChange={(e) => setVmrAlias(e.target.value)} placeholder="VMR Alias" />
                    <SmartLayoutPicker
                        busy={busy}
                        currentLayout={layout}
                        quickLayouts={layoutOptions}
                        onSelectLayout={setLayout}
                        align="left"
                    />
                    <input className="ops-input ops-input--sm flex-[1_1_180px]" value={bannerText} onChange={(e) => setBannerText(e.target.value)} placeholder="Banner mặc định (tùy chọn)" />
                    <label className="inline-flex items-center gap-[5px] text-[12px] text-[var(--text-secondary)]">
                        <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} />
                        Tự ghi hình REC
                    </label>
                </div>

                {addressEntries.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-h-[100px] overflow-y-auto">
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
                        {editingId ? <Save size={12} /> : <Plus size={12} />}
                        {editingId ? 'Cập nhật mẫu' : 'Lưu mẫu cuộc họp'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div className="flex flex-col flex-1 min-h-[240px] bg-[var(--table-body-bg)] overflow-hidden">
                <div className="rmx-pane-header">
                    <div className="flex items-center gap-1.5">
                        <FileText size={11} />
                        <span>Danh sách Mẫu cuộc họp ({templates.length})</span>
                    </div>
                </div>

                {templates.length === 0 ? (
                    <div className="p-[18px] text-center text-[12px] text-[var(--text-muted)]">
                        Chưa có mẫu cuộc họp dùng chung nào.
                    </div>
                ) : (
                    <div className="rmx-table-wrap flex-1 min-h-0 border-0">
                        <table className="rmx-table">
                            <thead>
                                <tr>
                                    <th>Tên mẫu</th>
                                    <th className="w-[130px]">VMR Alias</th>
                                    <th className="w-[90px]">Layout</th>
                                    <th className="w-24">Ghi hình</th>
                                    <th className="w-[90px]">Điểm cầu</th>
                                    <th>Banner mặc định</th>
                                    <th className="w-[165px] text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                {templates.map((t) => (
                                    <tr
                                        key={t.id}
                                        className={editingId === t.id ? 'rmx-row--selected' : undefined}
                                    >
                                        <td>
                                            <strong className="text-[var(--text-primary)]">{t.name}</strong>
                                        </td>
                                        <td>
                                            <span className="ops-badge ops-badge--sky ops-mono">{t.vmrAlias}</span>
                                        </td>
                                        <td>
                                            <span className="ops-badge">{t.layout}</span>
                                        </td>
                                        <td>
                                            {t.record ? (
                                                <span className="ops-badge ops-badge--red">Tự ghi REC</span>
                                            ) : (
                                                <span className="text-[var(--text-dim)] text-[11px]">Thủ công</span>
                                            )}
                                        </td>
                                        <td className="ops-tabular">
                                            {addressEntries.length > 0
                                                ? t.participantIds.filter((id) => validAddressIds.has(id)).length
                                                : t.participantIds.length}{' '}
                                            điểm
                                        </td>
                                        <td className="text-[var(--text-muted)] max-w-[220px] truncate">
                                            {t.bannerText || '—'}
                                        </td>
                                        <td>
                                            <div className="flex justify-end gap-1">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => void handleStart(t.id)}
                                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                                >
                                                    <Play size={11} /> Chạy mẫu
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => startEdit(t)}
                                                    className="ops-btn ops-btn--xs"
                                                    title="Sửa mẫu cuộc họp"
                                                >
                                                    <Edit3 size={11} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => void handleDelete(t.id)}
                                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                    title="Xóa mẫu cuộc họp"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {deleteTargetId && (
                <ConfirmDialog
                    title="Xóa mẫu cuộc họp"
                    message="Xóa vĩnh viễn mẫu cuộc họp này khỏi máy chủ?"
                    confirmLabel="Xóa mẫu"
                    danger
                    onCancel={() => setDeleteTargetId(null)}
                    onConfirm={() => {
                        const target = deleteTargetId;
                        setDeleteTargetId(null);
                        void executeDelete(target);
                    }}
                />
            )}
        </div>
    );
};
