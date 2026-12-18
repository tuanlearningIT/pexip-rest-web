import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ChangeEvent,
    type FC,
} from 'react';
import { CalendarPlus, Download, Edit3, FileText, Play, Plus, Save, Trash2, Upload, X } from 'lucide-react';
import type { ConferenceTemplate } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { SmartLayoutPicker } from '@/components/SmartLayoutPicker';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { VirtualizedEndpointPicker } from '@/components/VirtualizedEndpointPicker';
import { useOpsAuth, useOpsDirectory } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    useDeleteTemplateMutation,
    useSaveTemplateMutation,
    useStartTemplateMutation,
} from '@/queries';
import { getErrorMessage, safeTrim } from '@/utils/formatters';
import {
    getCustomLayoutsVersion,
    getSelectableLayoutOptions,
    subscribeCustomLayouts,
    syncCustomLayoutsFromBackend,
} from '@/utils/layout';

interface TemplatesAdminViewProps {
    onOpenCalendar?: () => void;
}

export const TemplatesAdminView: FC<TemplatesAdminViewProps> = ({ onOpenCalendar }) => {
    const { recorderEnabled } = useOpsAuth();
    const { templates, addressEntries } = useOpsDirectory();
    const {
        containerRef: tplScrollRef,
        handleScroll: handleTplScroll,
        visibleItems: visibleTemplates,
        topSpacerHeight: tplTopSpacer,
        bottomSpacerHeight: tplBottomSpacer,
    } = useListVirtualizer(templates, { rowHeight: 36, threshold: 20, overscan: 5 });
    const nameInputRef = useRef<HTMLInputElement | null>(null);
    const importInputRef = useRef<HTMLInputElement | null>(null);
    const {
        menu: tplMenu,
        menuDomRef: tplMenuRef,
        openMenu: openTplMenu,
        closeMenu: closeTplMenu,
    } = useContextMenu<ConferenceTemplate | null>();
    const [editingId, setEditingId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [vmrAlias, setVmrAlias] = useState('');
    const [layout, setLayout] = useState('1:7');
    const [bannerText, setBannerText] = useState('');
    const [record, setRecord] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
    const saveTemplateMutation = useSaveTemplateMutation();
    const deleteTemplateMutation = useDeleteTemplateMutation();
    const startTemplateMutation = useStartTemplateMutation();
    const [error, setError] = useState<string | null>(null);
    const [importing, setImporting] = useState(false);
    const busy =
        importing ||
        saveTemplateMutation.isPending ||
        deleteTemplateMutation.isPending ||
        startTemplateMutation.isPending;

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

    const toggleId = useCallback((id: string) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }, []);

    const selectManyIds = useCallback((ids: string[]) => {
        setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of ids) next.add(id);
            return next;
        });
    }, []);

    const clearSelectedIds = useCallback(() => {
        setSelectedIds(new Set());
    }, []);

    const resetForm = useCallback(() => {
        setEditingId(null);
        setName('');
        setVmrAlias('');
        setLayout('1:7');
        setBannerText('');
        setRecord(false);
        setSelectedIds(new Set());
    }, []);

    const startEdit = useCallback(
        (t: ConferenceTemplate) => {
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
        },
        [addressEntries.length, validAddressIds]
    );

    const handleSave = async () => {
        const cleanName = safeTrim(name);
        const cleanVmrAlias = safeTrim(vmrAlias);
        if (!cleanName || !cleanVmrAlias) {
            setError('Nhập tên mẫu và alias phòng họp VMR.');
            return;
        }
        setError(null);
        try {
            const existingTpl = editingId ? templates.find((t) => t.id === editingId) : undefined;
            const participantIds =
                addressEntries.length > 0
                    ? Array.from(selectedIds).filter((id) => validAddressIds.has(id))
                    : Array.from(selectedIds);
            await saveTemplateMutation.mutateAsync({
                ...(editingId ? { id: editingId } : {}),
                name: cleanName,
                vmrAlias: cleanVmrAlias,
                layout,
                bannerText: safeTrim(bannerText),
                participantIds,
                record: recorderEnabled ? record : false,
                ...(existingTpl?.pinnedSlotMap ? { pinnedSlotMap: existingTpl.pinnedSlotMap } : {}),
                ...(existingTpl?.clockPayload !== undefined ? { clockPayload: existingTpl.clockPayload } : {}),
            });
            resetForm();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleStart = useCallback(
        async (id: string) => {
            setError(null);
            try {
                await startTemplateMutation.mutateAsync(id);
            } catch (err) {
                setError(getErrorMessage(err));
            }
        },
        [startTemplateMutation]
    );

    const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

    const executeDelete = async (id: string) => {
        setError(null);
        try {
            await deleteTemplateMutation.mutateAsync(id);
            if (editingId === id) resetForm();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDelete = useCallback((id: string) => {
        setDeleteTargetId(id);
    }, []);

    const exportTemplatesJson = useCallback((items: ConferenceTemplate[], fileName: string) => {
        const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
    }, []);

    const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setImporting(true);
        setError(null);
        try {
            const raw = JSON.parse(await file.text()) as unknown;
            const arr = Array.isArray(raw) ? raw : [raw];
            let imported = 0;
            for (const item of arr) {
                if (!item || typeof item !== 'object') continue;
                const rec = item as Partial<ConferenceTemplate>;
                const cleanRecName = safeTrim(rec.name);
                const cleanRecVmrAlias = safeTrim(rec.vmrAlias);
                if (!cleanRecName || !cleanRecVmrAlias) continue;
                await saveTemplateMutation.mutateAsync({
                    name: cleanRecName,
                    vmrAlias: cleanRecVmrAlias,
                    layout: typeof rec.layout === 'string' && rec.layout ? rec.layout : '1:7',
                    bannerText: typeof rec.bannerText === 'string' ? rec.bannerText : '',
                    participantIds: Array.isArray(rec.participantIds)
                        ? rec.participantIds.filter((x): x is string => typeof x === 'string')
                        : [],
                    record: Boolean(rec.record),
                    ...(rec.pinnedSlotMap ? { pinnedSlotMap: rec.pinnedSlotMap } : {}),
                    ...(rec.clockPayload !== undefined ? { clockPayload: rec.clockPayload } : {}),
                });
                imported += 1;
            }
            if (imported === 0) setError('Tệp JSON không chứa mẫu cuộc họp hợp lệ.');
        } catch (err) {
            setError(`Lỗi nhập tệp JSON: ${getErrorMessage(err)}`);
        } finally {
            setImporting(false);
        }
    };

    const tplMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!tplMenu) return [];
        const t = tplMenu.target;
        if (!t) {
            return [
                {
                    id: 'new-tpl',
                    label: 'Tạo bản mẫu mới',
                    icon: <Plus size={13} />,
                    onSelect: () => {
                        resetForm();
                        nameInputRef.current?.focus();
                    },
                },
                {
                    id: 'import-tpls',
                    label: 'Nhập bản mẫu từ tệp JSON...',
                    icon: <Upload size={13} />,
                    disabled: busy,
                    onSelect: () => importInputRef.current?.click(),
                },
                {
                    id: 'export-all-tpls',
                    label: 'Xuất tất cả bản mẫu...',
                    icon: <Download size={13} />,
                    disabled: templates.length === 0,
                    onSelect: () => exportTemplatesJson(templates, 'conference-templates.json'),
                },
            ];
        }
        return [
            { kind: 'header', id: 'hdr-tpl', label: `${t.name} (${t.vmrAlias})` },
            {
                id: 'start-tpl',
                label: 'Khởi chạy cuộc họp ngay',
                icon: <Play size={13} className="text-[var(--badge-emerald-text)]" />,
                disabled: busy,
                onSelect: () => void handleStart(t.id),
            },
            {
                id: 'schedule-tpl',
                label: 'Đặt lịch họp theo mẫu',
                icon: <CalendarPlus size={13} className="text-[var(--text-accent)]" />,
                disabled: !onOpenCalendar,
                onSelect: () => onOpenCalendar?.(),
            },
            {
                id: 'new-tpl-row',
                label: 'Tạo bản mẫu mới',
                icon: <Plus size={13} className="text-[var(--badge-emerald-text)]" />,
                onSelect: () => {
                    resetForm();
                    nameInputRef.current?.focus();
                },
            },
            {
                id: 'edit-tpl',
                label: 'Chỉnh sửa bản mẫu',
                icon: <Edit3 size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => {
                    startEdit(t);
                    nameInputRef.current?.focus();
                },
            },
            { kind: 'divider', id: 'div-io' },
            {
                id: 'export-one-tpl',
                label: 'Xuất bản mẫu này ra tệp JSON',
                icon: <Download size={13} className="text-[var(--text-secondary)]" />,
                onSelect: () => exportTemplatesJson([t], `template-${t.vmrAlias}.json`),
            },
            {
                id: 'export-all-tpl',
                label: 'Xuất tất cả bản mẫu',
                icon: <Download size={13} className="text-[var(--text-secondary)]" />,
                onSelect: () => exportTemplatesJson(templates, 'conference-templates.json'),
            },
            {
                id: 'import-tpl',
                label: 'Nhập bản mẫu từ tệp JSON...',
                icon: <Upload size={13} className="text-[var(--text-accent)]" />,
                disabled: busy,
                onSelect: () => importInputRef.current?.click(),
            },
            { kind: 'divider', id: 'div-del-tpl' },
            {
                id: 'delete-tpl',
                label: 'Xóa bản mẫu',
                icon: <Trash2 size={13} />,
                danger: true,
                disabled: busy,
                onSelect: () => handleDelete(t.id),
            },
        ];
    }, [
        busy,
        exportTemplatesJson,
        handleDelete,
        handleStart,
        onOpenCalendar,
        resetForm,
        startEdit,
        templates,
        tplMenu,
    ]);

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="ops-subpanel p-3 flex flex-col gap-[9px] shrink-0">
                <div className="flex justify-between items-center">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">
                        {editingId ? 'Đang chỉnh sửa Mẫu cuộc họp' : 'Tạo Mẫu cuộc họp dùng chung'}
                    </strong>
                    {editingId && (
                        <button type="button" onClick={resetForm} className="ops-btn ops-btn--xs">
                            <X size={11} /> Hủy sửa
                        </button>
                    )}
                </div>
                <div className="flex gap-2 flex-wrap">
                    <input ref={nameInputRef} className="ops-input ops-input--sm flex-[1_1_180px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên mẫu (VD: Họp Ban Giám đốc)" />
                    <input className="ops-input ops-input--sm w-[150px]" value={vmrAlias} onChange={(e) => setVmrAlias(e.target.value)} placeholder="Số phòng VMR" />
                    <SmartLayoutPicker
                        busy={busy}
                        currentLayout={layout}
                        quickLayouts={layoutOptions}
                        onSelectLayout={setLayout}
                        align="left"
                    />
                    <input className="ops-input ops-input--sm flex-[1_1_180px]" value={bannerText} onChange={(e) => setBannerText(e.target.value)} placeholder="Biểu ngữ mặc định (tùy chọn)" />
                    {recorderEnabled && (
                        <label className="inline-flex items-center gap-[5px] text-[12px] text-[var(--text-secondary)]">
                            <input type="checkbox" checked={record} onChange={(e) => setRecord(e.target.checked)} />
                            Tự ghi hình REC
                        </label>
                    )}
                </div>

                {addressEntries.length > 0 && (
                    <VirtualizedEndpointPicker
                        items={addressEntries}
                        selectedIds={selectedIds}
                        onToggle={toggleId}
                        onSelectMany={selectManyIds}
                        onClearAll={clearSelectedIds}
                        label="Điểm cầu mời tự động khi khởi chạy mẫu"
                        columns={3}
                        maxHeight={176}
                    />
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

            <div
                className="flex flex-col flex-1 min-h-[240px] bg-[var(--table-body-bg)] overflow-hidden"
                onContextMenu={(e) => openTplMenu(e, null)}
            >
                <div className="rmx-pane-header">
                    <div className="flex items-center gap-1.5">
                        <FileText size={11} />
                        <span>Danh sách Mẫu cuộc họp ({templates.length})</span>
                    </div>
                    <div className="flex items-center gap-1">
                        <input
                            ref={importInputRef}
                            type="file"
                            accept="application/json,.json"
                            onChange={(e) => void handleImportFile(e)}
                            className="hidden"
                        />
                        <button
                            type="button"
                            disabled={busy}
                            onClick={() => importInputRef.current?.click()}
                            className="h-[18px] px-1.5 border border-transparent bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--surface-panel)] hover:text-[var(--text-primary)] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            title="Nhập danh sách Mẫu từ tệp JSON"
                        >
                            <Upload size={10} /> Nhập JSON
                        </button>
                        <button
                            type="button"
                            disabled={templates.length === 0}
                            onClick={() => exportTemplatesJson(templates, 'conference-templates.json')}
                            className="h-[18px] px-1.5 border border-transparent bg-transparent text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--surface-panel)] hover:text-[var(--text-primary)] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                            title="Xuất toàn bộ Mẫu ra tệp JSON"
                        >
                            <Download size={10} /> Xuất JSON
                        </button>
                    </div>
                </div>

                {templates.length === 0 ? (
                    <div className="p-[18px] text-center text-[12px] text-[var(--text-muted)]">
                        Chưa có mẫu cuộc họp dùng chung nào.
                    </div>
                ) : (
                    <div
                        ref={tplScrollRef}
                        onScroll={handleTplScroll}
                        className="rmx-table-wrap flex-1 min-h-0 border-0"
                    >
                        <table className="rmx-table">
                            <thead>
                                <tr>
                                    <th>Tên mẫu</th>
                                    <th className="w-[130px]">Số phòng VMR</th>
                                    <th className="w-[90px]">Bố cục</th>
                                    {recorderEnabled && <th className="w-24">Ghi hình</th>}
                                    <th className="w-[90px]">Điểm cầu</th>
                                    <th>Biểu ngữ mặc định</th>
                                    <th className="w-[165px] text-right">Thao tác</th>
                                </tr>
                            </thead>
                            <tbody>
                                <VirtualSpacerRow colSpan={recorderEnabled ? 7 : 6} height={tplTopSpacer} rowHeight={44} />
                                {visibleTemplates.map((t) => (
                                    <tr
                                        key={t.id}
                                        className={editingId === t.id ? 'rmx-row--selected' : undefined}
                                        onContextMenu={(e) => openTplMenu(e, t)}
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
                                        {recorderEnabled && (
                                            <td>
                                                {t.record ? (
                                                    <span className="ops-badge ops-badge--red">Tự ghi REC</span>
                                                ) : (
                                                    <span className="text-[var(--text-dim)] text-[11px]">Thủ công</span>
                                                )}
                                            </td>
                                        )}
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
                                                    <Edit3 size={11} className="text-[var(--text-accent)]" />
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
                                <VirtualSpacerRow colSpan={recorderEnabled ? 7 : 6} height={tplBottomSpacer} rowHeight={44} />
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {tplMenu && (
                <ContextMenu
                    x={tplMenu.x}
                    y={tplMenu.y}
                    items={tplMenuItems}
                    menuRef={tplMenuRef}
                    onClose={closeTplMenu}
                    ariaLabel="Menu ngữ cảnh bản mẫu cuộc họp"
                />
            )}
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
