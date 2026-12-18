import { useMemo, useRef, useState, type FC } from 'react';
import { Copy, FolderInput, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { GUEST_GROUP_ID, PEXIP_DEVICES_GROUP_ID } from '@contracts/constants';
import type { AddressEntry, AddressGroup, Protocol, Role } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { AddressGroupModal } from '@/components/AddressBookModals';
import {
    useDeleteAddressEntryMutation,
    useDeleteAddressGroupMutation,
    useSaveAddressEntryMutation,
    useSaveAddressGroupMutation,
} from '@/queries';
import { formatRoleLabel, getErrorMessage, safeTrim } from '@/utils/formatters';

const TH_CLASS = '';
const TD_CLASS = '';

type AdminGroupModalState =
    | { mode: 'create' }
    | { mode: 'edit'; group: AddressGroup }
    | null;

export const AddressBookAdminView: FC = () => {
    const { addressGroups, addressEntries } = useOpsDirectory();
    const [groupName, setGroupName] = useState('');
    const [groupModal, setGroupModal] = useState<AdminGroupModalState>(null);
    const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
    const [deleteEntryTarget, setDeleteEntryTarget] = useState<AddressEntry | null>(null);
    const [deleteGroupTarget, setDeleteGroupTarget] = useState<AddressGroup | null>(null);
    const nameInputRef = useRef<HTMLInputElement | null>(null);
    const {
        menu: entryMenu,
        menuDomRef: entryMenuRef,
        openMenu: openEntryMenu,
        closeMenu: closeEntryMenu,
    } = useContextMenu<
        | { kind: 'empty' }
        | { kind: 'entry'; entry: AddressEntry }
        | { kind: 'group'; group: AddressGroup }
    >();
    const [name, setName] = useState('');
    const [alias, setAlias] = useState('');
    const [groupId, setGroupId] = useState(GUEST_GROUP_ID);
    const [protocol, setProtocol] = useState<Protocol>('sip');
    const [defaultRole, setDefaultRole] = useState<Role>('guest');
    const [dtmf, setDtmf] = useState('');
    const [error, setError] = useState<string | null>(null);

    const saveGroupMutation = useSaveAddressGroupMutation();
    const deleteGroupMutation = useDeleteAddressGroupMutation();
    const saveEntryMutation = useSaveAddressEntryMutation();
    const deleteEntryMutation = useDeleteAddressEntryMutation();

    const editableGroups = useMemo(
        () => addressGroups.filter((g) => g.id !== PEXIP_DEVICES_GROUP_ID),
        [addressGroups]
    );
    const groupNameMap = useMemo(
        () => new Map(addressGroups.map((g) => [g.id, g.name])),
        [addressGroups]
    );
    const editableEntries = useMemo(
        () => addressEntries.filter((e) => e.source !== 'pexip'),
        [addressEntries]
    );
    const {
        containerRef: entryScrollRef,
        handleScroll: handleEntryScroll,
        visibleItems: visibleEntries,
        topSpacerHeight: entryTopSpacer,
        bottomSpacerHeight: entryBottomSpacer,
    } = useListVirtualizer(editableEntries, { rowHeight: 36, threshold: 20, overscan: 5 });

    const handleAddGroup = async () => {
        const cleanGroupName = safeTrim(groupName);
        if (!cleanGroupName) return;
        setError(null);
        try {
            await saveGroupMutation.mutateAsync({
                name: cleanGroupName,
            });
            setGroupName('');
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDeleteGroup = async (id: string) => {
        setError(null);
        try {
            await deleteGroupMutation.mutateAsync(id);
            if (groupId === id) setGroupId(GUEST_GROUP_ID);
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const resetEntryForm = () => {
        setEditingEntryId(null);
        setName('');
        setAlias('');
        setDtmf('');
        setProtocol('sip');
        setDefaultRole('guest');
    };

    const startEditEntry = (entry: AddressEntry) => {
        setEditingEntryId(entry.id);
        setName(entry.name);
        setAlias(entry.alias);
        setGroupId(entry.groupId ?? GUEST_GROUP_ID);
        setProtocol(entry.protocol);
        setDefaultRole(entry.defaultRole);
        setDtmf(entry.dtmf ?? '');
        setError(null);
        nameInputRef.current?.focus();
    };

    const handleAddEntry = async () => {
        const cleanName = safeTrim(name);
        const cleanAlias = safeTrim(alias);
        if (!cleanName || !cleanAlias) {
            setError('Nhập tên hiển thị và địa chỉ đầu cuối.');
            return;
        }
        setError(null);
        try {
            await saveEntryMutation.mutateAsync({
                ...(editingEntryId ? { id: editingEntryId } : {}),
                name: cleanName,
                alias: cleanAlias,
                groupId,
                protocol,
                defaultRole,
                dtmf: safeTrim(dtmf) || undefined,
                source: groupId === GUEST_GROUP_ID ? 'guest' : 'local',
            });
            resetEntryForm();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const handleDeleteEntry = async (id: string) => {
        setError(null);
        try {
            await deleteEntryMutation.mutateAsync(id);
            if (editingEntryId === id) resetEntryForm();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    };

    const entryMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!entryMenu) return [];
        if (entryMenu.target.kind === 'empty') {
            return [
                {
                    id: 'new-entry',
                    label: 'Thêm đầu cuối mới',
                    icon: <Plus size={13} />,
                    onSelect: () => {
                        resetEntryForm();
                        nameInputRef.current?.focus();
                    },
                },
                {
                    id: 'new-group',
                    label: 'Thêm Nhóm danh bạ mới',
                    icon: <Plus size={13} />,
                    onSelect: () => setGroupModal({ mode: 'create' }),
                },
            ];
        }
        if (entryMenu.target.kind === 'group') {
            const grp = entryMenu.target.group;
            const isGuest = grp.id === GUEST_GROUP_ID;
            return [
                {
                    kind: 'header',
                    id: 'hdr-grp-admin',
                    label: `Nhóm: ${grp.name}`,
                },
                {
                    id: 'rename-grp',
                    label: 'Sửa tên nhóm',
                    icon: <Pencil size={13} />,
                    disabled: isGuest,
                    tooltip: isGuest ? 'Nhóm hệ thống mặc định không thể sửa' : undefined,
                    onSelect: () => setGroupModal({ mode: 'edit', group: grp }),
                },
                {
                    id: 'del-grp',
                    label: 'Xóa nhóm danh bạ',
                    icon: <Trash2 size={13} />,
                    danger: true,
                    disabled: isGuest,
                    tooltip: isGuest ? 'Nhóm hệ thống mặc định không thể xóa' : undefined,
                    onSelect: () => setDeleteGroupTarget(grp),
                },
            ];
        }
        const entry = entryMenu.target.entry;
        const moveChildren: ContextMenuEntry[] = editableGroups
            .filter((g) => g.id !== entry.groupId)
            .map((g) => ({
                id: `mv-${g.id}`,
                label: g.name,
                onSelect: () => {
                    void saveEntryMutation
                        .mutateAsync({
                            ...entry,
                            groupId: g.id,
                            source: g.id === GUEST_GROUP_ID ? 'guest' : 'local',
                        })
                        .catch((err) => setError(getErrorMessage(err)));
                },
            }));

        return [
            { kind: 'header', id: 'hdr-ab', label: `${entry.name} (${entry.alias})` },
            {
                id: 'edit-ab',
                label: 'Chỉnh sửa',
                icon: <Pencil size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => startEditEntry(entry),
            },
            {
                id: 'copy-ab',
                label: 'Nhân bản mục',
                icon: <Copy size={13} className="text-[var(--text-accent)]" />,
                onSelect: () => {
                    void saveEntryMutation
                        .mutateAsync({
                            name: `${entry.name} (Bản sao)`,
                            alias: entry.alias,
                            groupId: entry.groupId,
                            protocol: entry.protocol,
                            defaultRole: entry.defaultRole,
                            dtmf: entry.dtmf,
                            source: entry.groupId === GUEST_GROUP_ID ? 'guest' : 'local',
                        })
                        .catch((err) => setError(getErrorMessage(err)));
                },
            },
            {
                id: 'move-ab',
                label: 'Chuyển sang nhóm',
                icon: <FolderInput size={13} className="text-[var(--badge-amber-text)]" />,
                disabled: moveChildren.length === 0,
                children: moveChildren.length > 0 ? moveChildren : undefined,
            },
            {
                id: 'copy-alias-ab',
                label: 'Sao chép địa chỉ',
                icon: <Copy size={13} className="text-[var(--text-secondary)]" />,
                onSelect: () => void navigator.clipboard?.writeText(entry.alias),
            },
            { kind: 'divider', id: 'div-ab-del' },
            {
                id: 'del-ab',
                label: 'Xóa mục danh bạ',
                icon: <Trash2 size={13} />,
                danger: true,
                onSelect: () => setDeleteEntryTarget(entry),
            },
        ];
    }, [editableGroups, entryMenu, saveEntryMutation]);

    return (
        <div className="flex flex-col gap-3 flex-1 min-h-0">
            <div className="ops-subpanel p-3 flex flex-col gap-2 shrink-0">
                <strong className="text-[12.5px] text-[var(--text-primary)]">
                    Nhóm Danh bạ dùng chung
                </strong>
                <div className="flex gap-2 flex-wrap items-center">
                    <input
                        className="ops-input ops-input--sm w-[220px]"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleAddGroup();
                        }}
                        placeholder="Tên nhóm mới (VD: Chi nhánh Miền Nam)"
                    />
                    <button
                        type="button"
                        onClick={() => void handleAddGroup()}
                        className="ops-btn ops-btn--sm ops-btn--primary"
                    >
                        <Plus size={12} /> Thêm nhóm
                    </button>
                </div>
                <div className="flex gap-1.5 flex-wrap">
                    {editableGroups.map((g) => (
                        <span
                            key={g.id}
                            className="ops-badge inline-flex items-center gap-[5px]"
                            title={g.name}
                            onContextMenu={(ev) => openEntryMenu(ev, { kind: 'group', group: g })}
                        >
                            <span>{g.name}</span>
                            {g.id !== GUEST_GROUP_ID && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => setGroupModal({ mode: 'edit', group: g })}
                                        title="Sửa tên nhóm"
                                        className="bg-transparent border-0 text-[var(--text-secondary)] cursor-pointer p-0 inline-flex"
                                    >
                                        <Pencil size={10} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setDeleteGroupTarget(g)}
                                        title="Xóa nhóm"
                                        className="bg-transparent border-0 text-[var(--badge-red-text)] cursor-pointer p-0"
                                    >
                                        ×
                                    </button>
                                </>
                            )}
                        </span>
                    ))}
                </div>
            </div>

            <div className="ops-subpanel p-3 flex flex-col gap-2 shrink-0">
                <div className="flex items-center justify-between">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">
                        {editingEntryId
                            ? 'Chỉnh sửa Đầu cuối trong Danh bạ'
                            : 'Thêm Đầu cuối vào Danh bạ'}
                    </strong>
                    {editingEntryId && (
                        <button type="button" onClick={resetEntryForm} className="ops-btn ops-btn--xs">
                            <X size={11} /> Hủy sửa
                        </button>
                    )}
                </div>
                <div className="flex gap-2 flex-wrap">
                    <input
                        ref={nameInputRef}
                        className="ops-input ops-input--sm w-[165px]"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Tên đầu cuối"
                    />
                    <input
                        className="ops-input ops-input--sm flex-[1_1_180px]"
                        value={alias}
                        onChange={(e) => setAlias(e.target.value)}
                        placeholder="Alias / IP (VD: 192.168.1.50)"
                    />
                    <select
                        className="ops-select ops-select--sm"
                        value={groupId}
                        onChange={(e) => setGroupId(e.target.value)}
                    >
                        {editableGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                                {g.name}
                            </option>
                        ))}
                    </select>
                    <select
                        className="ops-select ops-select--sm"
                        value={protocol}
                        onChange={(e) => setProtocol(e.target.value as Protocol)}
                    >
                        <option value="sip">SIP</option>
                        <option value="h323">H.323</option>
                        <option value="webrtc">WebRTC</option>
                        <option value="rtmp">RTMP</option>
                        <option value="mssip">MSSIP</option>
                        <option value="auto">Tự động</option>
                    </select>
                    <select
                        className="ops-select ops-select--sm"
                        value={defaultRole}
                        onChange={(e) => setDefaultRole(e.target.value as Role)}
                    >
                        <option value="guest">Khách</option>
                        <option value="chair">Chủ tọa</option>
                    </select>
                    <input
                        className="ops-input ops-input--sm w-[78px]"
                        value={dtmf}
                        onChange={(e) => setDtmf(e.target.value)}
                        placeholder="DTMF"
                    />
                    <button
                        type="button"
                        onClick={() => void handleAddEntry()}
                        className="ops-btn ops-btn--sm ops-btn--success"
                    >
                        {editingEntryId ? <Save size={12} /> : <Plus size={12} />}
                        {editingEntryId ? 'Cập nhật' : 'Lưu'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="px-2.5 py-2 bg-[var(--badge-red-bg)] border border-[var(--badge-red-border)] text-[var(--badge-red-text)] text-[12px]">
                    {error}
                </div>
            )}

            <div
                ref={entryScrollRef}
                onScroll={handleEntryScroll}
                className="rmx-table-wrap flex-1 min-h-[240px]"
                onContextMenu={(e) => openEntryMenu(e, { kind: 'empty' })}
            >
                <table className="rmx-table">
                    <thead>
                        <tr>
                            <th className={TH_CLASS}>Tên đầu cuối</th>
                            <th className={TH_CLASS}>Địa chỉ</th>
                            <th className={TH_CLASS}>Nhóm</th>
                            <th className={TH_CLASS}>Giao thức</th>
                            <th className={TH_CLASS}>Vai trò</th>
                            <th className={TH_CLASS}>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {editableEntries.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={6}
                                    className={`${TD_CLASS} text-center text-[var(--text-muted)]`}
                                >
                                    Chưa có mục danh bạ cục bộ nào (nhóm Thiết bị Pexip được đồng bộ
                                    tự động từ máy chủ quản trị).
                                </td>
                            </tr>
                        ) : (
                            <>
                            <VirtualSpacerRow colSpan={6} height={entryTopSpacer} rowHeight={34} />
                            {visibleEntries.map((e) => (
                                <tr
                                    key={e.id}
                                    className={
                                        editingEntryId === e.id ? 'rmx-row--selected' : undefined
                                    }
                                    onContextMenu={(ev) =>
                                        openEntryMenu(ev, { kind: 'entry', entry: e })
                                    }
                                >
                                    <td className={TD_CLASS}>
                                        <strong>{e.name}</strong>
                                    </td>
                                    <td className={`${TD_CLASS} ops-mono`}>{e.alias}</td>
                                    <td className={TD_CLASS}>
                                        {groupNameMap.get(e.groupId ?? GUEST_GROUP_ID) ??
                                            'Khách mời'}
                                    </td>
                                    <td className={TD_CLASS}>{e.protocol.toUpperCase()}</td>
                                    <td className={TD_CLASS}>{formatRoleLabel(e.defaultRole)}</td>
                                    <td className={TD_CLASS}>
                                        <div className="flex gap-1">
                                            <button
                                                type="button"
                                                onClick={() => startEditEntry(e)}
                                                className="ops-btn ops-btn--xs"
                                                title="Sửa đầu cuối"
                                            >
                                                <Pencil size={11} className="text-[var(--text-accent)]" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDeleteEntryTarget(e)}
                                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                title="Xóa đầu cuối"
                                            >
                                                <Trash2 size={11} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            <VirtualSpacerRow colSpan={6} height={entryBottomSpacer} rowHeight={34} />
                            </>
                        )}
                    </tbody>
                </table>
            </div>
            {entryMenu && (
                <ContextMenu
                    x={entryMenu.x}
                    y={entryMenu.y}
                    items={entryMenuItems}
                    menuRef={entryMenuRef}
                    onClose={closeEntryMenu}
                    ariaLabel="Menu ngữ cảnh danh bạ quản trị"
                />
            )}
            {groupModal && (
                <AddressGroupModal
                    mode={groupModal.mode}
                    initialGroup={groupModal.mode === 'edit' ? groupModal.group : null}
                    onClose={() => setGroupModal(null)}
                />
            )}
            {deleteEntryTarget && (
                <ConfirmDialog
                    title="Xóa mục Danh bạ"
                    message={`Xác nhận xóa đầu cuối "${deleteEntryTarget.name}" (${deleteEntryTarget.alias}) khỏi danh bạ dùng chung?`}
                    confirmLabel="Xóa"
                    danger
                    onCancel={() => setDeleteEntryTarget(null)}
                    onConfirm={() => {
                        const id = deleteEntryTarget.id;
                        setDeleteEntryTarget(null);
                        void handleDeleteEntry(id);
                    }}
                />
            )}
            {deleteGroupTarget && (
                <ConfirmDialog
                    title="Xóa nhóm Danh bạ"
                    message={`Xác nhận xóa nhóm "${deleteGroupTarget.name}"? Các đầu cuối trong nhóm sẽ chuyển về nhóm Khách mời.`}
                    confirmLabel="Xóa nhóm"
                    danger
                    onCancel={() => setDeleteGroupTarget(null)}
                    onConfirm={() => {
                        const id = deleteGroupTarget.id;
                        setDeleteGroupTarget(null);
                        void handleDeleteGroup(id);
                    }}
                />
            )}
        </div>
    );
};
