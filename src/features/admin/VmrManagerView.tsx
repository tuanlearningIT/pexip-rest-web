import { useCallback, useMemo, useRef, useState, type FC } from 'react';
import { Copy, Edit3, Play, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import type { PexipIvrTheme, VmrConfigItem } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useOpsAuth } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import {
    useCreateVmrMutation,
    useDeleteVmrMutation,
    useIvrThemesQuery,
    useUpdateVmrMutation,
    useVmrsQuery,
} from '@/queries';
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

const TH_CLASS = '';
const TD_CLASS = '';

const HOST_VIEW_LABEL_MAP = new Map<string, string>(HOST_VIEW_OPTIONS);
const EMPTY_VMRS: VmrConfigItem[] = [];
const EMPTY_THEMES: PexipIvrTheme[] = [];

interface VmrManagerViewProps {
    onStartRoom?: (alias: string) => void;
}

export const VmrManagerView: FC<VmrManagerViewProps> = ({ onStartRoom }) => {
    const { branding } = useOpsAuth();
    const nameInputRef = useRef<HTMLInputElement | null>(null);
    const {
        menu: vmrMenu,
        menuDomRef: vmrMenuRef,
        openMenu: openVmrMenu,
        closeMenu: closeVmrMenu,
    } = useContextMenu<VmrConfigItem | null>();
    const defaultIvrThemeUri = branding.defaultIvrThemeId
        ? `/api/admin/configuration/v1/ivr_theme/${branding.defaultIvrThemeId}/`
        : '';

    const vmrsQuery = useVmrsQuery();
    const themesQuery = useIvrThemesQuery();
    const createVmrMutation = useCreateVmrMutation();
    const updateVmrMutation = useUpdateVmrMutation();
    const deleteVmrMutation = useDeleteVmrMutation();

    const vmrs = vmrsQuery.data ?? EMPTY_VMRS;
    const {
        containerRef: vmrScrollRef,
        handleScroll: handleVmrScroll,
        visibleItems: visibleVmrs,
        topSpacerHeight: vmrTopSpacer,
        bottomSpacerHeight: vmrBottomSpacer,
    } = useListVirtualizer(vmrs, { rowHeight: 42, threshold: 20, overscan: 5 });
    const themes = themesQuery.data ?? EMPTY_THEMES;
    const loading = vmrsQuery.isLoading || vmrsQuery.isFetching;
    const [actionError, setActionError] = useState<string | null>(null);
    const error = actionError ?? (vmrsQuery.error ? getErrorMessage(vmrsQuery.error) : null);
    const [editingId, setEditingId] = useState<number | null>(null);

    const [name, setName] = useState('');
    const [aliasesText, setAliasesText] = useState('');
    const [description, setDescription] = useState('');
    const [pin, setPin] = useState('');
    const [guestPin, setGuestPin] = useState('');
    const [allowGuests, setAllowGuests] = useState(true);
    const [hostView, setHostView] = useState('one_main_seven_pips');
    const [ivrTheme, setIvrTheme] = useState(defaultIvrThemeUri);
    const saving = createVmrMutation.isPending || updateVmrMutation.isPending;

    const load = useCallback(async () => {
        setActionError(null);
        await Promise.all([vmrsQuery.refetch(), themesQuery.refetch()]);
    }, [themesQuery, vmrsQuery]);

    const resetForm = useCallback(() => {
        setEditingId(null);
        setName('');
        setAliasesText('');
        setDescription('');
        setPin('');
        setGuestPin('');
        setAllowGuests(true);
        setHostView('one_main_seven_pips');
        setIvrTheme(defaultIvrThemeUri);
    }, [defaultIvrThemeUri]);

    const startEdit = useCallback((v: VmrConfigItem) => {
        setEditingId(v.id);
        setName(v.name);
        setAliasesText(v.aliases.join(', '));
        setDescription(v.description);
        setPin(v.pin);
        setGuestPin(v.guest_pin);
        setAllowGuests(v.allow_guests);
        setHostView(v.host_view || 'one_main_seven_pips');
        setIvrTheme(v.ivr_theme || '');
    }, []);

    const handleSave = async () => {
        if (!name.trim()) {
            setActionError('Nhập tên phòng họp VMR.');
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
        setActionError(null);
        try {
            if (editingId !== null) await updateVmrMutation.mutateAsync({ id: editingId, payload });
            else await createVmrMutation.mutateAsync(payload);
            resetForm();
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const [deleteTarget, setDeleteTarget] = useState<VmrConfigItem | null>(null);

    const executeDelete = async (v: VmrConfigItem) => {
        setActionError(null);
        try {
            await deleteVmrMutation.mutateAsync(v.id);
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const handleDelete = useCallback((v: VmrConfigItem) => {
        setDeleteTarget(v);
    }, []);

    const vmrMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!vmrMenu) return [];
        const v = vmrMenu.target;
        if (!v) {
            return [
                {
                    id: 'new-vmr',
                    label: 'Tạo phòng họp cố định mới',
                    icon: <Plus size={13} />,
                    onSelect: () => {
                        resetForm();
                        nameInputRef.current?.focus();
                    },
                },
            ];
        }
        const primaryAlias = v.aliases[0] || v.name;
        return [
            { kind: 'header', id: 'hdr-vmr', label: `${v.name} (${primaryAlias})` },
            {
                id: 'start-vmr',
                label: 'Khởi động phòng họp',
                icon: <Play size={13} className="text-[var(--badge-emerald-text)]" />,
                disabled: !onStartRoom,
                onSelect: () => onStartRoom?.(primaryAlias),
            },
            {
                id: 'new-vmr-row',
                label: 'Tạo phòng họp mới',
                icon: <Plus size={13} className="text-[var(--badge-emerald-text)]" />,
                onSelect: () => {
                    resetForm();
                    nameInputRef.current?.focus();
                },
            },
            {
                id: 'copy-vmr-alias',
                label: 'Sao chép số phòng VMR',
                icon: <Copy size={13} className="text-[var(--text-secondary)]" />,
                hint: primaryAlias,
                onSelect: () => void navigator.clipboard?.writeText(primaryAlias),
            },
            {
                id: 'vmr-props',
                label: 'Cấu hình phòng họp',
                icon: <Edit3 size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => {
                    startEdit(v);
                    nameInputRef.current?.focus();
                },
            },
            { kind: 'divider', id: 'div-vmr-del' },
            {
                id: 'delete-vmr',
                label: 'Xóa phòng họp',
                icon: <Trash2 size={13} />,
                danger: true,
                onSelect: () => handleDelete(v),
            },
        ];
    }, [handleDelete, onStartRoom, resetForm, startEdit, vmrMenu]);

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="ops-subpanel p-3 flex flex-col gap-[9px] shrink-0">
                <div className="flex justify-between items-center">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">
                        {editingId !== null ? `Đang sửa VMR #${editingId}` : 'Tạo phòng họp VMR mới trên Pexip'}
                    </strong>
                    <div className="flex gap-1.5">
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
                <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-2 items-center">
                    <input ref={nameInputRef} className="ops-input ops-input--sm" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tên VMR (VD: VMR_PhongHop1)" />
                    <input className="ops-input ops-input--sm" value={aliasesText} onChange={(e) => setAliasesText(e.target.value)} placeholder="Số phòng (phân tách dấu phẩy, VD: 10001000)" />
                    <input className="ops-input ops-input--sm" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Mã PIN Chủ tọa" />
                    <input className="ops-input ops-input--sm" value={guestPin} onChange={(e) => setGuestPin(e.target.value)} placeholder="Mã PIN Khách (tùy chọn)" />
                    <select className="ops-select ops-select--sm" value={hostView} onChange={(e) => setHostView(e.target.value)}>
                        {HOST_VIEW_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                        ))}
                    </select>
                    <select className="ops-select ops-select--sm" value={ivrTheme} onChange={(e) => setIvrTheme(e.target.value)}>
                        <option value="">Giao diện mặc định của Pexip</option>
                        {themes.map((t) => (
                            <option key={t.id} value={`/api/admin/configuration/v1/ivr_theme/${t.id}/`}>
                                Giao diện: {t.name}
                            </option>
                        ))}
                    </select>
                    <input className="ops-input ops-input--sm" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Mô tả phòng họp..." />
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                        <input type="checkbox" checked={allowGuests} onChange={(e) => setAllowGuests(e.target.checked)} />
                        Cho phép Khách tham gia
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

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div
                ref={vmrScrollRef}
                onScroll={handleVmrScroll}
                className="rmx-table-wrap flex-1 min-h-[240px]"
                onContextMenu={(e) => openVmrMenu(e, null)}
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tên VMR</th>
                            <th className={TH_CLASS}>Số phòng</th>
                            <th className={TH_CLASS}>Mã PIN Chủ tọa</th>
                            <th className={TH_CLASS}>Quyền Khách</th>
                            <th className={TH_CLASS}>Bố cục mặc định</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={6} rowHeight={42} count={6} />
                        ) : vmrs.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    Chưa có phòng họp VMR nào.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={vmrTopSpacer} rowHeight={42} />
                            {visibleVmrs.map((v) => (
                                <tr
                                    key={v.id}
                                    className={editingId === v.id ? 'rmx-row--selected' : undefined}
                                    onContextMenu={(e) => openVmrMenu(e, v)}
                                >
                                    <td className={TD_CLASS}>
                                        <strong>{v.name}</strong>
                                        {v.description && (
                                            <div className="text-[11px] text-[var(--text-muted)]">{v.description}</div>
                                        )}
                                    </td>
                                    <td className={`${TD_CLASS} ops-mono`}>{v.aliases.join(', ') || '—'}</td>
                                    <td className={`${TD_CLASS} ops-mono`}>{v.pin ? '••••' : 'Không'}</td>
                                    <td className={TD_CLASS}>
                                        {v.allow_guests ? (
                                            <span className="ops-badge ops-badge--emerald">Cho phép</span>
                                        ) : (
                                            <span className="ops-badge">Chỉ Chủ tọa</span>
                                        )}
                                    </td>
                                    <td className={TD_CLASS}>{HOST_VIEW_LABEL_MAP.get(v.host_view) ?? v.host_view}</td>
                                    <td className={TD_CLASS}>
                                        <div className="flex gap-[5px]">
                                            {onStartRoom && (
                                                <button
                                                    type="button"
                                                    onClick={() => onStartRoom(v.aliases[0] || v.name)}
                                                    className="ops-btn ops-btn--xs ops-btn--primary"
                                                    title="Mở phòng họp VMR này trên bàn điều hành"
                                                >
                                                    <Play size={11} /> Mở
                                                </button>
                                            )}
                                            <button type="button" onClick={() => startEdit(v)} className="ops-btn ops-btn--xs">
                                                <Edit3 size={11} className="text-[var(--text-accent)]" /> Sửa
                                            </button>
                                            <button type="button" onClick={() => void handleDelete(v)} className="ops-btn ops-btn--xs ops-btn--red-soft">
                                                <Trash2 size={11} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            <VirtualSpacerRow colSpan={6} height={vmrBottomSpacer} rowHeight={42} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>
            {vmrMenu && (
                <ContextMenu
                    x={vmrMenu.x}
                    y={vmrMenu.y}
                    items={vmrMenuItems}
                    menuRef={vmrMenuRef}
                    onClose={closeVmrMenu}
                    ariaLabel="Menu ngữ cảnh phòng họp cố định"
                />
            )}
            {deleteTarget && (
                <ConfirmDialog
                    title="Xóa phòng họp VMR"
                    message={`Xóa phòng họp VMR "${deleteTarget.name}" trên Pexip Management Node?`}
                    confirmLabel="Xóa VMR"
                    danger
                    onCancel={() => setDeleteTarget(null)}
                    onConfirm={() => {
                        const target = deleteTarget;
                        setDeleteTarget(null);
                        void executeDelete(target);
                    }}
                />
            )}
        </div>
    );
};
