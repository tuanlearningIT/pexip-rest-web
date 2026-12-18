import { useCallback, useMemo, useRef, useState, type FC, type KeyboardEvent } from 'react';
import { Copy, Edit3, Palette, Play, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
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
import { coerceAliasList, getErrorMessage, safeTrim } from '@/utils/formatters';

const HOST_VIEW_OPTIONS = [
    ['one_main_seven_pips', '1:7 (1 chính + 7 nhỏ)'],
    ['two_mains_twentyone_pips', '2:21 (2 chính + 21 nhỏ)'],
    ['one_main_twentyone_pips', '1:21 (1 chính + 21 nhỏ)'],
    ['one_main_thirtythree_pips', '1:33 (1 chính + 33 nhỏ)'],
    ['one_main_zero_pips', '1:0 (Toàn màn hình)'],
    ['one_main_one_pip', '1:1 (1 chính + 1 nhỏ)'],
    ['four_mains_zero_pips', '2x2 (4 ô bằng nhau)'],
    ['nine_mains_zero_pips', '3x3 (9 ô bằng nhau)'],
    ['sixteen_mains_zero_pips', '4x4 (16 ô bằng nhau)'],
    ['twentyfive_mains_zero_pips', '5x5 (25 ô bằng nhau)'],
    ['executive_surround', 'Executive Surround'],
    ['one_main_nine_around', '1 chính + 9 xung quanh'],
    ['one_main_twelve_around', '1 chính + 12 xung quanh'],
    ['two_mains_eight_around', '2 chính + 8 xung quanh'],
    ['five_mains_seven_pips', 'Adaptive Composition (5:7)'],
    ['ac', 'Adaptive Composition (ac)'],
] as const;

const TH_CLASS = '';
const TD_CLASS = '';

const HOST_VIEW_LABEL_MAP = new Map<string, string>(HOST_VIEW_OPTIONS);
const EMPTY_VMRS: VmrConfigItem[] = [];
const EMPTY_THEMES: PexipIvrTheme[] = [];

function normalizeIvrThemeUriClient(raw: unknown): string {
    const trimmed = safeTrim(raw);
    if (!trimmed) return '';
    if (/^\d+$/.test(trimmed)) return `/api/admin/configuration/v1/ivr_theme/${trimmed}/`;
    const m = trimmed.match(/\/api\/admin\/configuration\/v1\/ivr_theme\/(\d+)\/?$/i);
    if (m) return `/api/admin/configuration/v1/ivr_theme/${m[1]}/`;
    return trimmed;
}

function extractIvrThemeId(uri: string): number | null {
    const m = uri.match(/\/ivr_theme\/(\d+)\/?$/i);
    return m ? Number(m[1]) : null;
}

function splitAliasTokens(raw: unknown): string[] {
    return safeTrim(raw)
        .split(/[\r\n,;]+/)
        .map((part) => safeTrim(part))
        .filter(Boolean);
}

function mergeUniqueAliases(existing: readonly string[], incoming: readonly string[]): string[] {
    const seen = new Set(existing.map((a) => safeTrim(a).toLowerCase()).filter(Boolean));
    const next = [...existing];
    for (const token of incoming) {
        const clean = safeTrim(token);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        next.push(clean);
    }
    return next;
}

function aliasesEqual(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    return a.every((val, idx) => val === b[idx]);
}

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
    } = useListVirtualizer(vmrs, { rowHeight: 46, threshold: 20, overscan: 5 });
    const themes = themesQuery.data ?? EMPTY_THEMES;
    const themeNameByUri = useMemo(() => {
        const map = new Map<string, string>();
        for (const t of themes) {
            map.set(`/api/admin/configuration/v1/ivr_theme/${t.id}/`, t.name);
        }
        return map;
    }, [themes]);

    const loading = vmrsQuery.isLoading || vmrsQuery.isFetching;
    const [actionError, setActionError] = useState<string | null>(null);
    const error = actionError ?? (vmrsQuery.error ? getErrorMessage(vmrsQuery.error) : null);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [initialAliases, setInitialAliases] = useState<string[]>([]);
    const [initialHostView, setInitialHostView] = useState<string>('one_main_seven_pips');
    const [initialGuestView, setInitialGuestView] = useState<string>('one_main_seven_pips');

    const [name, setName] = useState('');
    const [aliasesList, setAliasesList] = useState<string[]>([]);
    const [aliasDraft, setAliasDraft] = useState('');
    const [editingAliasIdx, setEditingAliasIdx] = useState<number | null>(null);
    const [editingAliasValue, setEditingAliasValue] = useState('');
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
        setInitialAliases([]);
        setInitialHostView('one_main_seven_pips');
        setInitialGuestView('one_main_seven_pips');
        setName('');
        setAliasesList([]);
        setAliasDraft('');
        setEditingAliasIdx(null);
        setEditingAliasValue('');
        setDescription('');
        setPin('');
        setGuestPin('');
        setAllowGuests(true);
        setHostView('one_main_seven_pips');
        setIvrTheme(defaultIvrThemeUri);
    }, [defaultIvrThemeUri]);

    const startEdit = useCallback((v: VmrConfigItem) => {
        const cleanAliases = coerceAliasList(v.aliases);
        const hv = safeTrim(v.host_view, 'one_main_seven_pips') || 'one_main_seven_pips';
        const gv = safeTrim(v.guest_view, hv) || hv;
        setActionError(null);
        setEditingId(v.id);
        setInitialAliases(cleanAliases);
        setInitialHostView(hv);
        setInitialGuestView(gv);
        setName(safeTrim(v.name));
        setAliasesList(cleanAliases);
        setAliasDraft('');
        setEditingAliasIdx(null);
        setEditingAliasValue('');
        setDescription(safeTrim(v.description));
        setPin(safeTrim(v.pin));
        setGuestPin(safeTrim(v.guest_pin));
        setAllowGuests(Boolean(v.allow_guests));
        setHostView(hv);
        setIvrTheme(normalizeIvrThemeUriClient(v.ivr_theme));
    }, []);

    const commitAliasDraft = useCallback(
        (rawInput?: string): string[] => {
            const tokens = splitAliasTokens(rawInput ?? aliasDraft);
            if (tokens.length === 0) return aliasesList;
            const next = mergeUniqueAliases(aliasesList, tokens);
            setAliasesList(next);
            setAliasDraft('');
            return next;
        },
        [aliasDraft, aliasesList]
    );

    const handleAliasDraftKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
            e.preventDefault();
            commitAliasDraft();
        } else if (e.key === 'Backspace' && !aliasDraft && aliasesList.length > 0) {
            setAliasesList((prev) => prev.slice(0, -1));
        }
    };

    const commitAliasInlineEdit = (idx: number) => {
        const cleaned = safeTrim(editingAliasValue);
        if (!cleaned) {
            setAliasesList((prev) => prev.filter((_, i) => i !== idx));
        } else {
            setAliasesList((prev) => {
                const withoutTarget = prev.filter((_, i) => i !== idx);
                const existsDup = withoutTarget.some((a) => a.toLowerCase() === cleaned.toLowerCase());
                if (existsDup) return withoutTarget;
                const copy = [...prev];
                copy[idx] = cleaned;
                return copy;
            });
        }
        setEditingAliasIdx(null);
        setEditingAliasValue('');
    };

    const handleSave = async () => {
        const cleanName = safeTrim(name);
        if (!cleanName) {
            setActionError('Nhập tên phòng họp VMR.');
            return;
        }
        const mergedAliases = commitAliasDraft();
        const resolvedAliases = mergedAliases.length > 0 ? mergedAliases : [cleanName];
        const resolvedGuestView =
            editingId !== null && initialGuestView !== initialHostView && hostView === initialHostView
                ? initialGuestView
                : hostView;

        setActionError(null);
        try {
            if (editingId !== null) {
                const patchPayload: Record<string, unknown> = {
                    name: cleanName,
                    description: safeTrim(description),
                    pin: safeTrim(pin),
                    guest_pin: safeTrim(guestPin),
                    allow_guests: allowGuests,
                    host_view: hostView,
                    guest_view: resolvedGuestView,
                    ivr_theme: ivrTheme || null,
                };
                if (!aliasesEqual(resolvedAliases, initialAliases)) {
                    patchPayload.aliases = resolvedAliases;
                }
                await updateVmrMutation.mutateAsync({ id: editingId, payload: patchPayload });
            } else {
                await createVmrMutation.mutateAsync({
                    name: cleanName,
                    description: safeTrim(description),
                    aliases: resolvedAliases,
                    pin: safeTrim(pin),
                    guest_pin: safeTrim(guestPin),
                    allow_guests: allowGuests,
                    host_view: hostView,
                    guest_view: hostView,
                    ivr_theme: ivrTheme || null,
                });
            }
            resetForm();
        } catch (err) {
            setActionError(getErrorMessage(err));
        }
    };

    const [deleteTarget, setDeleteTarget] = useState<VmrConfigItem | null>(null);
    const deleting = deleteVmrMutation.isPending;

    const executeDelete = async (v: VmrConfigItem) => {
        setActionError(null);
        try {
            await deleteVmrMutation.mutateAsync(v.id);
            if (editingId === v.id) resetForm();
            setDeleteTarget(null);
        } catch (err) {
            setDeleteTarget(null);
            setActionError(getErrorMessage(err));
        }
    };

    const handleDelete = useCallback((v: VmrConfigItem) => {
        setDeleteTarget(v);
    }, []);

    const hasHostViewOption = HOST_VIEW_LABEL_MAP.has(hostView);
    const hasIvrThemeOption = !ivrTheme || themes.some((t) => `/api/admin/configuration/v1/ivr_theme/${t.id}/` === ivrTheme);
    const unlistedThemeId = ivrTheme ? extractIvrThemeId(ivrTheme) : null;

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
        const safeAliases = coerceAliasList(v.aliases);
        const safeName = safeTrim(v.name);
        const primaryAlias = safeAliases[0] || safeName;
        return [
            { kind: 'header', id: 'hdr-vmr', label: `${safeName} (${primaryAlias})` },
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
                disabled: deleting,
                onSelect: () => handleDelete(v),
            },
        ];
    }, [deleting, handleDelete, onStartRoom, resetForm, startEdit, vmrMenu]);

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
                    <input
                        ref={nameInputRef}
                        className="ops-input ops-input--sm"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Tên VMR (VD: VMR_PhongHop1)"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder="Mã PIN Chủ tọa"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        value={guestPin}
                        onChange={(e) => setGuestPin(e.target.value)}
                        placeholder="Mã PIN Khách (tùy chọn)"
                    />
                    <select
                        className="ops-select ops-select--sm"
                        value={hostView}
                        onChange={(e) => setHostView(e.target.value)}
                        aria-label="Bố cục mặc định"
                    >
                        {!hasHostViewOption && (
                            <option value={hostView}>{hostView}</option>
                        )}
                        {HOST_VIEW_OPTIONS.map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                        ))}
                    </select>
                    <select
                        className="ops-select ops-select--sm"
                        value={ivrTheme}
                        onChange={(e) => setIvrTheme(e.target.value)}
                        aria-label="Giao diện IVR Theme"
                    >
                        <option value="">Giao diện mặc định của Pexip</option>
                        {!hasIvrThemeOption && (
                            <option value={ivrTheme}>
                                {unlistedThemeId ? `Giao diện #${unlistedThemeId} (đang dùng)` : ivrTheme}
                            </option>
                        )}
                        {themes.map((t) => (
                            <option key={t.id} value={`/api/admin/configuration/v1/ivr_theme/${t.id}/`}>
                                Giao diện: {t.name}
                            </option>
                        ))}
                    </select>
                    <input
                        className="ops-input ops-input--sm"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Mô tả phòng họp..."
                    />
                    <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
                        <input
                            type="checkbox"
                            checked={allowGuests}
                            onChange={(e) => setAllowGuests(e.target.checked)}
                        />
                        Cho phép Khách tham gia
                    </label>
                </div>

                {/* Bộ quản lý danh sách số phòng / alias tách thẻ rõ ràng, tránh chèn nhầm ký tự */}
                <div className="flex flex-col gap-1.5 border border-[var(--border-subtle)] bg-[var(--surface-sub)] p-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                            Số phòng / Alias ({aliasesList.length})
                        </span>
                        <span className="text-[10.5px] text-[var(--text-muted)]">
                            Bấm vào thẻ để sửa từng số phòng, nhấn Enter hoặc dấu phẩy để thêm mới
                        </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 items-center">
                        {aliasesList.map((alias, idx) =>
                            editingAliasIdx === idx ? (
                                <input
                                    key={`${idx}-${alias}`}
                                    autoFocus
                                    className="ops-input ops-input--sm ops-mono w-[220px] !h-[24px] text-[11px]"
                                    value={editingAliasValue}
                                    onChange={(e) => setEditingAliasValue(e.target.value)}
                                    onBlur={() => commitAliasInlineEdit(idx)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            commitAliasInlineEdit(idx);
                                        } else if (e.key === 'Escape') {
                                            setEditingAliasIdx(null);
                                            setEditingAliasValue('');
                                        }
                                    }}
                                />
                            ) : (
                                <span
                                    key={alias}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[var(--border-default)] bg-[var(--surface-panel)] text-[11px] ops-mono text-[var(--text-primary)]"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditingAliasIdx(idx);
                                            setEditingAliasValue(alias);
                                        }}
                                        className="bg-transparent border-0 p-0 text-inherit cursor-pointer hover:text-[var(--text-accent)]"
                                        title="Bấm để sửa số phòng này"
                                    >
                                        {alias}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setAliasesList((prev) => prev.filter((_, i) => i !== idx))}
                                        className="bg-transparent border-0 p-0 text-[var(--text-muted)] hover:text-[var(--badge-red-text)] cursor-pointer leading-none"
                                        title="Xóa số phòng này"
                                        aria-label={`Xóa alias ${alias}`}
                                    >
                                        <X size={11} />
                                    </button>
                                </span>
                            )
                        )}
                        <div className="inline-flex items-center gap-1 flex-1 min-w-[200px]">
                            <input
                                className="ops-input ops-input--sm ops-mono flex-1 !h-[26px]"
                                value={aliasDraft}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    if (/[\r\n,;]/.test(val)) {
                                        commitAliasDraft(val);
                                    } else {
                                        setAliasDraft(val);
                                    }
                                }}
                                onKeyDown={handleAliasDraftKeyDown}
                                placeholder="Thêm số phòng / alias (VD: 20500200 hoặc 20500200@domain)..."
                            />
                            <button
                                type="button"
                                onClick={() => commitAliasDraft()}
                                disabled={!safeTrim(aliasDraft)}
                                className="ops-btn ops-btn--xs"
                            >
                                <Plus size={11} /> Thêm
                            </button>
                        </div>
                    </div>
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
                            <th className={TH_CLASS}>Bố cục &amp; Theme</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <TableSkeletonRows columns={6} rowHeight={46} count={6} />
                        ) : vmrs.length === 0 ? (
                            <tr>
                                <td colSpan={6} className={`${TD_CLASS} text-center text-[var(--text-muted)]`}>
                                    Chưa có phòng họp VMR nào.
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={vmrTopSpacer} rowHeight={46} />
                            {visibleVmrs.map((v) => {
                                const safeAliases = coerceAliasList(v.aliases);
                                const safeName = safeTrim(v.name);
                                const safeHostView = safeTrim(v.host_view, 'one_main_seven_pips') || 'one_main_seven_pips';
                                const normalizedThemeUri = normalizeIvrThemeUriClient(v.ivr_theme);
                                const themeLabel = normalizedThemeUri
                                    ? themeNameByUri.get(normalizedThemeUri) ??
                                      (extractIvrThemeId(normalizedThemeUri)
                                          ? `Theme #${extractIvrThemeId(normalizedThemeUri)}`
                                          : normalizedThemeUri)
                                    : null;
                                return (
                                    <tr
                                        key={v.id}
                                        className={editingId === v.id ? 'rmx-row--selected' : undefined}
                                        onContextMenu={(e) => openVmrMenu(e, v)}
                                    >
                                        <td className={TD_CLASS}>
                                            <strong>{safeName}</strong>
                                            {safeTrim(v.description) && (
                                                <div className="text-[11px] text-[var(--text-muted)]">{safeTrim(v.description)}</div>
                                            )}
                                        </td>
                                        <td className={`${TD_CLASS} ops-mono`}>{safeAliases.join(', ') || '—'}</td>
                                        <td className={`${TD_CLASS} ops-mono`}>{safeTrim(v.pin) ? '••••' : 'Không'}</td>
                                        <td className={TD_CLASS}>
                                            {v.allow_guests ? (
                                                <span className="ops-badge ops-badge--emerald">Cho phép</span>
                                            ) : (
                                                <span className="ops-badge">Chỉ Chủ tọa</span>
                                            )}
                                        </td>
                                        <td className={TD_CLASS}>
                                            <div>{HOST_VIEW_LABEL_MAP.get(safeHostView) ?? safeHostView}</div>
                                            {themeLabel && (
                                                <div className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-accent)] mt-0.5">
                                                    <Palette size={10} aria-hidden="true" />
                                                    <span>{themeLabel}</span>
                                                </div>
                                            )}
                                        </td>
                                        <td className={TD_CLASS}>
                                            <div className="flex gap-[5px]">
                                                {onStartRoom && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onStartRoom(safeAliases[0] || safeName)}
                                                        className="ops-btn ops-btn--xs ops-btn--primary"
                                                        title="Mở phòng họp VMR này trên bàn điều hành"
                                                    >
                                                        <Play size={11} /> Mở
                                                    </button>
                                                )}
                                                <button type="button" onClick={() => startEdit(v)} className="ops-btn ops-btn--xs">
                                                    <Edit3 size={11} className="text-[var(--text-accent)]" /> Sửa
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={deleting}
                                                    onClick={() => handleDelete(v)}
                                                    className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                    title="Xóa phòng họp VMR"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            <VirtualSpacerRow colSpan={6} height={vmrBottomSpacer} rowHeight={46} />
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
                    message={`Xác nhận xóa phòng họp VMR "${safeTrim(deleteTarget.name)}" (Số phòng: ${coerceAliasList(deleteTarget.aliases).join(', ') || '—'}) trên Pexip Management Node? Thao tác này không thể hoàn tác.`}
                    confirmLabel={deleting ? 'Đang xóa...' : 'Xóa VMR'}
                    danger
                    busy={deleting}
                    onCancel={() => setDeleteTarget(null)}
                    onConfirm={() => void executeDelete(deleteTarget)}
                />
            )}
        </div>
    );
};
