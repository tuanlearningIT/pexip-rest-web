import {
    memo,
    useCallback,
    useMemo,
    useState,
    type DragEvent,
    type FC,
} from 'react';
import {
    Check,
    ChevronsLeft,
    ChevronsRight,
    Copy,
    FileText,
    Folder,
    FolderInput,
    FolderOpen,
    Loader2,
    Monitor,
    Pencil,
    PhoneOutgoing,
    Play,
    RotateCw,
    Trash2,
    X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { isReadOnlyAddressEntry } from '@/components/context-menu/contextMenuActions';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { PaneSearchInput } from '@/components/PaneSearchInput';
import { useResizablePaneWidth } from '@/hooks/useResizablePaneWidth';
import { opsApi } from '@/services';
import { setActiveDialDrag } from '@/constants/dnd';
import {
    buildAliasIndex,
    DIAL_DRAG_MIME,
    GUEST_GROUP_ID,
    matchesAliasIndex,
    PEXIP_DEVICES_GROUP_ID,
} from '@contracts/constants';
import type {
    AddressEntry,
    AddressGroup,
    ConferenceTemplate,
    DialTarget,
    Registration,
} from '@contracts/cluster';

interface AddressBookDrawerProps {
    embedded?: boolean;
    canControl?: boolean;
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
    activeConferenceAlias: string;
    connectedAliases?: readonly string[];
    dialingAliases?: readonly string[];
    disconnectedAliases?: readonly string[];
    busy: boolean;
    onClose: () => void;
    onDialTarget: (target: DialTarget) => void;
    onCancelDialing?: (alias: string) => void;
    onStartTemplate: (templateId: string) => void;
}

type EntryRoomStatus = 'connected' | 'dialing' | 'dropped' | 'idle';

const EMPTY_ALIASES: readonly string[] = [];
const ALL_GROUPS_ID = '__all__';
const HIERARCHY_WIDTH_KEY = 'pexip_ops_addressbook_hierarchy_w_v1';
const ROW_ACTION_BASE_CLASS =
    'inline-flex items-center gap-0.5 h-[18px] px-1 text-[10.5px] font-semibold border-0 bg-transparent cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';
const IN_ROOM_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-emerald-text)] disabled:opacity-100 disabled:cursor-default`;
const DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--text-accent)] hover:bg-[var(--badge-sky-bg)]`;
const REDIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-amber-text)] hover:bg-[var(--badge-amber-bg)]`;
const DIALING_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-sky-text)] disabled:opacity-100 disabled:cursor-wait`;
const CANCEL_DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-red-text)] hover:bg-[var(--badge-red-bg)]`;

function toDialTarget(entry: AddressEntry): DialTarget {
    return {
        alias: entry.alias,
        protocol: entry.protocol,
        displayName: entry.name,
        role: entry.defaultRole,
        dtmf: entry.dtmf,
        source: 'addressbook',
    };
}

type AddressDrawerMenuTarget =
    | { kind: 'root' }
    | { kind: 'group'; group: AddressGroup; dialableTargets: DialTarget[]; totalCount: number }
    | { kind: 'entry'; entry: AddressEntry; status: EntryRoomStatus }
    | { kind: 'template'; template: ConferenceTemplate; allJoined: boolean };

const AddressBookDrawerComponent: FC<AddressBookDrawerProps> = ({
    embedded = false,
    canControl = true,
    addressGroups,
    addressEntries,
    templates,
    registrations,
    activeConferenceAlias,
    connectedAliases = EMPTY_ALIASES,
    dialingAliases = EMPTY_ALIASES,
    disconnectedAliases = EMPTY_ALIASES,
    busy,
    onClose,
    onDialTarget,
    onCancelDialing,
    onStartTemplate,
}) => {
    const [tab, setTab] = useState<'contacts' | 'templates'>('contacts');
    const [contactSearch, setContactSearch] = useState('');
    const [templateSearch, setTemplateSearch] = useState('');
    const [selectedGroupId, setSelectedGroupId] = useState<string>(ALL_GROUPS_ID);
    const [showHierarchy, setShowHierarchy] = useState(true);
    const [editingEntry, setEditingEntry] = useState<AddressEntry | null>(null);
    const [editName, setEditName] = useState('');
    const [editAlias, setEditAlias] = useState('');
    const [editProtocol, setEditProtocol] = useState<AddressEntry['protocol']>('sip');
    const [editBusy, setEditBusy] = useState(false);
    const [entryActionError, setEntryActionError] = useState<string | null>(null);
    const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<AddressEntry | null>(null);
    const {
        menu: abMenu,
        menuDomRef: abMenuRef,
        openMenu: openAbMenu,
        closeMenu: closeAbMenu,
    } = useContextMenu<AddressDrawerMenuTarget>();
    const {
        paneRef: hierarchyRef,
        width: hierarchyWidth,
        startResize: startResizeHierarchy,
        resetWidth: resetHierarchyWidth,
    } = useResizablePaneWidth<HTMLElement>({ storageKey: HIERARCHY_WIDTH_KEY });

    const activeSearch = tab === 'contacts' ? contactSearch : templateSearch;
    const setActiveSearch = tab === 'contacts' ? setContactSearch : setTemplateSearch;

    const handleStartEdit = useCallback((entry: AddressEntry) => {
        setEntryActionError(null);
        setEditingEntry(entry);
        setEditName(entry.name);
        setEditAlias(entry.alias);
        setEditProtocol(entry.protocol);
    }, []);

    const handleSaveEdit = useCallback(async () => {
        if (!editingEntry) return;
        const name = editName.trim();
        const alias = editAlias.trim();
        if (!name || !alias) {
            setEntryActionError('Tên và Alias/IP không được để trống.');
            return;
        }
        setEditBusy(true);
        setEntryActionError(null);
        try {
            await opsApi.saveAddressEntry({
                id: editingEntry.id,
                groupId: editingEntry.groupId,
                name,
                alias,
                protocol: editProtocol,
                defaultRole: editingEntry.defaultRole,
            });
            setEditingEntry(null);
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi lưu danh bạ');
        } finally {
            setEditBusy(false);
        }
    }, [editAlias, editName, editProtocol, editingEntry]);

    const handleDeleteEntry = useCallback(
        async (entry: AddressEntry) => {
            setEditBusy(true);
            setEntryActionError(null);
            try {
                await opsApi.deleteAddressEntry(entry.id);
                if (editingEntry?.id === entry.id) setEditingEntry(null);
            } catch (err) {
                setEntryActionError(err instanceof Error ? err.message : 'Lỗi xóa danh bạ');
            } finally {
                setEditBusy(false);
            }
        },
        [editingEntry]
    );

    const handleMoveEntryGroup = useCallback(async (entry: AddressEntry, nextGroupId: string) => {
        setEditBusy(true);
        setEntryActionError(null);
        try {
            await opsApi.saveAddressEntry({
                id: entry.id,
                groupId: nextGroupId,
                name: entry.name,
                alias: entry.alias,
                protocol: entry.protocol,
                defaultRole: entry.defaultRole,
                dtmf: entry.dtmf,
                source: nextGroupId === GUEST_GROUP_ID ? 'guest' : 'local',
            });
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi chuyển nhóm danh bạ');
        } finally {
            setEditBusy(false);
        }
    }, []);

    const handleCopyEntryToGroup = useCallback(async (entry: AddressEntry, targetGroupId: string) => {
        setEditBusy(true);
        setEntryActionError(null);
        try {
            await opsApi.saveAddressEntry({
                groupId: targetGroupId,
                name: `${entry.name} (Bản sao)`,
                alias: entry.alias,
                protocol: entry.protocol,
                defaultRole: entry.defaultRole,
                dtmf: entry.dtmf,
                source: targetGroupId === GUEST_GROUP_ID ? 'guest' : 'local',
            });
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi sao chép danh bạ');
        } finally {
            setEditBusy(false);
        }
    }, []);

    const editableGroups = useMemo(
        () => addressGroups.filter((g) => g.id !== PEXIP_DEVICES_GROUP_ID),
        [addressGroups]
    );

    const abMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!abMenu) return [];
        const canDialInRoom = canControl && Boolean(activeConferenceAlias);

        if (abMenu.target.kind === 'root') {
            return [
                { kind: 'header', id: 'hdr-root', label: `Tất cả Danh bạ (${addressEntries.length})` },
                {
                    id: 'root-show-all',
                    label: 'Xem tất cả điểm cầu (Main)',
                    icon: <FolderOpen size={13} />,
                    onSelect: () => setSelectedGroupId(ALL_GROUPS_ID),
                },
                {
                    id: 'root-hide-tree',
                    label: 'Ẩn cây thư mục Hierarchy',
                    icon: <ChevronsLeft size={13} />,
                    onSelect: () => setShowHierarchy(false),
                },
            ];
        }

        if (abMenu.target.kind === 'group') {
            const { group, dialableTargets, totalCount } = abMenu.target;
            return [
                { kind: 'header', id: 'hdr-grp', label: `${group.name} (${totalCount})` },
                {
                    id: 'dial-group',
                    label: `Mời cả Nhóm vào phòng (${dialableTargets.length})`,
                    icon: <PhoneOutgoing size={13} />,
                    disabled: busy || !canDialInRoom || dialableTargets.length === 0,
                    tooltip: !activeConferenceAlias
                        ? 'Chọn và kết nối 1 cuộc họp đang chạy trước'
                        : dialableTargets.length === 0
                          ? 'Không có điểm cầu nào cần gọi thêm trong nhóm này'
                          : undefined,
                    onSelect: () => {
                        for (const target of dialableTargets) onDialTarget(target);
                    },
                },
                {
                    id: 'open-group',
                    label: 'Xem danh sách trong Nhóm',
                    icon: <FolderOpen size={13} />,
                    onSelect: () => setSelectedGroupId(group.id),
                },
            ];
        }

        if (abMenu.target.kind === 'template') {
            const { template, allJoined } = abMenu.target;
            return [
                { kind: 'header', id: 'hdr-tpl', label: `${template.name} (${template.vmrAlias})` },
                {
                    id: 'run-tpl',
                    label: 'Khởi chạy Cuộc họp từ Mẫu (Start Ongoing)',
                    icon: <Play size={13} />,
                    disabled: busy || allJoined,
                    onSelect: () => onStartTemplate(template.id),
                },
                {
                    id: 'copy-tpl-alias',
                    label: 'Sao chép VMR Alias',
                    icon: <Copy size={13} />,
                    hint: template.vmrAlias,
                    onSelect: () => void navigator.clipboard?.writeText(template.vmrAlias),
                },
            ];
        }

        const { entry, status } = abMenu.target;
        const isReadOnlyPexip = isReadOnlyAddressEntry(entry);
        const isConnected = status === 'connected';
        const isDialing = status === 'dialing';
        const moveGroupChildren: ContextMenuEntry[] = editableGroups
            .filter((g) => g.id !== entry.groupId)
            .map((g) => ({
                id: `mv-${g.id}`,
                label: g.name,
                onSelect: () => void handleMoveEntryGroup(entry, g.id),
            }));

        return [
            { kind: 'header', id: 'hdr-ent', label: `${entry.name} (${entry.alias})` },
            {
                id: 'dial-entry',
                label:
                    status === 'dropped'
                        ? `Gọi lại vào phòng ${activeConferenceAlias}`
                        : 'Mời vào Cuộc họp hiện tại (Add to Conference)',
                icon: <PhoneOutgoing size={13} />,
                disabled: busy || !canDialInRoom || isConnected || isDialing,
                tooltip: !activeConferenceAlias
                    ? 'Chỉ sáng khi đang chọn & kết nối 1 cuộc họp đang chạy'
                    : isConnected
                      ? 'Điểm cầu đã có mặt trong phòng'
                      : undefined,
                onSelect: () => onDialTarget(toDialTarget(entry)),
            },
            ...(isDialing && onCancelDialing
                ? [
                      {
                          id: 'cancel-dial-entry',
                          label: 'Hủy cuộc gọi đang quay số',
                          icon: <X size={13} />,
                          danger: true,
                          onSelect: () => onCancelDialing(entry.alias),
                      } satisfies ContextMenuEntry,
                  ]
                : []),
            {
                id: 'copy-entry-alias',
                label: 'Sao chép Alias / IP',
                icon: <Copy size={13} />,
                onSelect: () => void navigator.clipboard?.writeText(entry.alias),
            },
            { kind: 'divider', id: 'div-ab-edit' },
            {
                id: 'dup-entry',
                label: 'Sao chép sang Danh bạ nội bộ (Copy)',
                icon: <Copy size={13} />,
                disabled: editBusy,
                onSelect: () =>
                    void handleCopyEntryToGroup(
                        entry,
                        isReadOnlyPexip
                            ? editableGroups[0]?.id ?? GUEST_GROUP_ID
                            : entry.groupId ?? GUEST_GROUP_ID
                    ),
            },
            {
                id: 'move-entry',
                label: 'Chuyển sang Nhóm khác (Move)',
                icon: <FolderInput size={13} />,
                disabled: isReadOnlyPexip || editBusy || moveGroupChildren.length === 0,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                children: moveGroupChildren.length > 0 ? moveGroupChildren : undefined,
            },
            {
                id: 'modify-entry',
                label: 'Chỉnh sửa (Modify)',
                icon: <Pencil size={13} />,
                disabled: isReadOnlyPexip || editBusy,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                onSelect: () => handleStartEdit(entry),
            },
            {
                id: 'delete-entry',
                label: 'Xóa mục Danh bạ (Delete)',
                icon: <Trash2 size={13} />,
                danger: true,
                disabled: isReadOnlyPexip || editBusy,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                onSelect: () => setConfirmDeleteEntry(entry),
            },
        ];
    }, [
        abMenu,
        activeConferenceAlias,
        addressEntries.length,
        busy,
        canControl,
        editBusy,
        editableGroups,
        handleCopyEntryToGroup,
        handleMoveEntryGroup,
        handleStartEdit,
        onCancelDialing,
        onDialTarget,
        onStartTemplate,
    ]);

    const registeredSet = useMemo(
        () => new Set(registrations.map((r) => r.alias.toLowerCase())),
        [registrations]
    );

    const entryMap = useMemo(
        () => new Map(addressEntries.map((e) => [e.id, e])),
        [addressEntries]
    );

    const groupNameMap = useMemo(
        () => new Map(addressGroups.map((g) => [g.id, g.name])),
        [addressGroups]
    );

    const entryStatusById = useMemo(() => {
        const connectedIdx = buildAliasIndex(connectedAliases);
        const dialingIdx = buildAliasIndex(dialingAliases);
        const droppedIdx = buildAliasIndex(disconnectedAliases);
        const statusMap = new Map<string, EntryRoomStatus>();
        for (const entry of addressEntries) {
            if (matchesAliasIndex(entry.alias, connectedIdx)) {
                statusMap.set(entry.id, 'connected');
            } else if (matchesAliasIndex(entry.alias, dialingIdx)) {
                statusMap.set(entry.id, 'dialing');
            } else if (matchesAliasIndex(entry.alias, droppedIdx)) {
                statusMap.set(entry.id, 'dropped');
            } else {
                statusMap.set(entry.id, 'idle');
            }
        }
        return statusMap;
    }, [addressEntries, connectedAliases, dialingAliases, disconnectedAliases]);

    const groupedEntries = useMemo(() => {
        const q = contactSearch.trim().toLowerCase();
        const byGroup = new Map<string, AddressEntry[]>();
        for (const e of addressEntries) {
            if (q && !e.name.toLowerCase().includes(q) && !e.alias.toLowerCase().includes(q)) {
                continue;
            }
            const gid = e.groupId ?? GUEST_GROUP_ID;
            const list = byGroup.get(gid);
            if (list) list.push(e);
            else byGroup.set(gid, [e]);
        }
        return addressGroups.map((g) => ({
            group: g,
            entries: byGroup.get(g.id) ?? [],
        }));
    }, [addressEntries, addressGroups, contactSearch]);

    const visibleEntries = useMemo(() => {
        if (selectedGroupId === ALL_GROUPS_ID) {
            return groupedEntries.flatMap((g) => g.entries);
        }
        return groupedEntries.find((g) => g.group.id === selectedGroupId)?.entries ?? [];
    }, [groupedEntries, selectedGroupId]);

    const visibleTemplates = useMemo(() => {
        const q = templateSearch.trim().toLowerCase();
        if (!q) return templates;
        return templates.filter(
            (t) =>
                t.name.toLowerCase().includes(q) ||
                t.vmrAlias.toLowerCase().includes(q) ||
                t.layout.toLowerCase().includes(q)
        );
    }, [templateSearch, templates]);

    const handleDragStart = useCallback(
        (e: DragEvent<HTMLElement>, payload: DialTarget) => {
            setActiveDialDrag(payload);
            e.dataTransfer.setData(DIAL_DRAG_MIME, JSON.stringify(payload));
            e.dataTransfer.setData('text/plain', payload.displayName || payload.alias);
            e.dataTransfer.effectAllowed = 'copy';
        },
        []
    );

    const handleGroupDragStart = useCallback(
        (e: DragEvent<HTMLElement>, groupName: string, targets: DialTarget[]) => {
            const groupPayload = { kind: 'group' as const, name: groupName, targets };
            setActiveDialDrag(groupPayload);
            e.dataTransfer.setData(DIAL_DRAG_MIME, JSON.stringify(groupPayload));
            e.dataTransfer.setData('text/plain', groupName);
            e.dataTransfer.effectAllowed = 'copy';
        },
        []
    );

    const topControls = (
        <div className="shrink-0 flex flex-col">
            <div className="rmx-pane-header rmx-pane-header--wrap">
                <span className="whitespace-nowrap">Danh bạ &amp; Mẫu họp</span>
                <PaneSearchInput
                    value={activeSearch}
                    onChange={setActiveSearch}
                    placeholder={tab === 'contacts' ? 'Tìm danh bạ...' : 'Tìm mẫu họp...'}
                    clearLabel="Xóa từ khóa tìm kiếm"
                />
                <div className="inline-flex items-center gap-0.5 ml-auto">
                    {tab === 'contacts' && (
                        <button
                            type="button"
                            onClick={() => setShowHierarchy((v) => !v)}
                            className={`ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0 ${
                                showHierarchy ? 'ops-icon-btn--active' : ''
                            }`}
                            title={showHierarchy ? 'Ẩn cây thư mục Hierarchy' : 'Hiện cây thư mục Hierarchy'}
                            aria-label={showHierarchy ? 'Ẩn cây thư mục Hierarchy' : 'Hiện cây thư mục Hierarchy'}
                            aria-expanded={showHierarchy}
                        >
                            {showHierarchy ? <ChevronsLeft size={12} /> : <ChevronsRight size={12} />}
                        </button>
                    )}
                    {!embedded && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                            title="Đóng"
                            aria-label="Đóng"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
            </div>

            <div className="p-0.5 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)]">
                <div className="ops-segmented w-full">
                    <button
                        type="button"
                        onClick={() => setTab('contacts')}
                        className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1.5 py-[2px] truncate${
                            tab === 'contacts' ? ' ops-segmented__btn--active' : ''
                        }`}
                    >
                        Danh bạ ({addressEntries.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab('templates')}
                        className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1.5 py-[2px] truncate${
                            tab === 'templates' ? ' ops-segmented__btn--active' : ''
                        }`}
                    >
                        Mẫu họp ({templates.length})
                    </button>
                </div>
            </div>

            {tab === 'contacts' && entryActionError && (
                <div className="px-1.5 py-1 text-[11px] text-[var(--status-danger)] bg-[var(--surface-panel)] border-b border-[var(--border-subtle)]">
                    {entryActionError}
                </div>
            )}

            {tab === 'contacts' && editingEntry && (
                <div className="p-1.5 border border-[var(--border-subtle)] bg-[var(--surface-panel)] flex flex-col gap-1 min-w-0">
                    <div className="flex justify-between items-center text-[11px] font-semibold">
                        <span>Sửa danh bạ</span>
                        <button
                            type="button"
                            className="ops-icon-btn w-[18px] h-[18px] border-0"
                            onClick={() => setEditingEntry(null)}
                            title="Đóng"
                        >
                            <X size={11} />
                        </button>
                    </div>
                    <input
                        className="ops-input w-full min-w-0 h-6 text-[11px] px-1.5"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Tên hiển thị"
                        disabled={editBusy}
                    />
                    <div className="flex gap-1 min-w-0">
                        <input
                            className="ops-input ops-mono flex-1 w-0 min-w-0 h-6 text-[11px] px-1.5"
                            value={editAlias}
                            onChange={(e) => setEditAlias(e.target.value)}
                            placeholder="Alias / IP"
                            disabled={editBusy}
                        />
                        <select
                            className="ops-input w-[68px] shrink-0 h-6 text-[11px] px-1"
                            value={editProtocol}
                            onChange={(e) => setEditProtocol(e.target.value as AddressEntry['protocol'])}
                            disabled={editBusy}
                        >
                            <option value="sip">SIP</option>
                            <option value="h323">H323</option>
                            <option value="webrtc">WEBRTC</option>
                            <option value="rtmp">RTMP</option>
                            <option value="mssip">MSSIP</option>
                            <option value="auto">AUTO</option>
                        </select>
                    </div>
                    <div className="flex justify-end gap-1">
                        <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--ghost"
                            onClick={() => setEditingEntry(null)}
                            disabled={editBusy}
                        >
                            Hủy
                        </button>
                        <button
                            type="button"
                            className="ops-btn ops-btn--xs ops-btn--primary"
                            onClick={() => void handleSaveEdit()}
                            disabled={editBusy}
                        >
                            {editBusy ? 'Đang lưu...' : 'Lưu'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );

    const contactsView = (
        <div className="flex flex-1 min-h-0 overflow-hidden bg-[var(--table-body-bg)]">
            {showHierarchy && (
                <>
                    <aside
                        ref={hierarchyRef}
                        style={{ width: hierarchyWidth }}
                        className="shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-panel)] flex flex-col overflow-hidden"
                        aria-label="Cây thư mục danh bạ"
                    >
                    <div className="h-[20px] px-1.5 flex items-center justify-between border-b border-[var(--table-head-border)] bg-[var(--surface-sub)] text-[10.5px] font-bold text-[var(--text-primary)] shrink-0">
                        <span className="truncate">Hierarchy</span>
                    </div>
                    <div className="flex-1 min-h-0 overflow-y-auto py-0.5 text-[11px]">
                        <button
                            type="button"
                            onClick={() => setSelectedGroupId(ALL_GROUPS_ID)}
                            onContextMenu={(e) => openAbMenu(e, { kind: 'root' })}
                            className={`w-full flex items-center gap-1 px-1.5 py-[3px] border-0 text-left cursor-pointer ${
                                selectedGroupId === ALL_GROUPS_ID
                                    ? 'bg-[var(--table-row-selected)] text-[var(--table-body-fg)] font-semibold'
                                    : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
                            }`}
                        >
                            {selectedGroupId === ALL_GROUPS_ID ? (
                                <FolderOpen size={11} className="shrink-0 text-[var(--text-accent)]" />
                            ) : (
                                <Folder size={11} className="shrink-0 text-[var(--text-muted)]" />
                            )}
                            <span className="truncate flex-1">Main</span>
                            <span className="ops-tabular text-[10px] text-[var(--text-muted)]">
                                {addressEntries.length}
                            </span>
                        </button>

                        {groupedEntries.map(({ group, entries }) => {
                            const isSelected = selectedGroupId === group.id;
                            const dialableTargets: DialTarget[] = entries
                                .filter((entry) => {
                                    const st = entryStatusById.get(entry.id) ?? 'idle';
                                    return st !== 'connected' && st !== 'dialing';
                                })
                                .map(toDialTarget);
                            const canDragGroup =
                                !busy &&
                                canControl &&
                                Boolean(activeConferenceAlias) &&
                                dialableTargets.length > 0;
                            return (
                                <button
                                    key={group.id}
                                    type="button"
                                    draggable={canDragGroup}
                                    onDragStart={
                                        canDragGroup
                                            ? (e) => handleGroupDragStart(e, group.name, dialableTargets)
                                            : undefined
                                    }
                                    onDragEnd={() => setActiveDialDrag(null)}
                                    onClick={() => setSelectedGroupId(group.id)}
                                    onContextMenu={(e) =>
                                        openAbMenu(e, {
                                            kind: 'group',
                                            group,
                                            dialableTargets,
                                            totalCount: entries.length,
                                        })
                                    }
                                    className={`w-full flex items-center gap-1 pl-3 pr-1.5 py-[3px] border-0 text-left ${
                                        canDragGroup ? 'cursor-grab' : 'cursor-pointer'
                                    } ${
                                        isSelected
                                            ? 'bg-[var(--table-row-selected)] text-[var(--table-body-fg)] font-semibold'
                                            : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
                                    }`}
                                    title={
                                        canDragGroup
                                            ? `${group.name} (${entries.length}) · Kéo thả vào phòng để mời ${dialableTargets.length} điểm cầu`
                                            : `${group.name} (${entries.length})`
                                    }
                                >
                                    {isSelected ? (
                                        <FolderOpen size={11} className="shrink-0 text-[var(--text-accent)]" />
                                    ) : (
                                        <Folder size={11} className="shrink-0 text-[var(--text-muted)]" />
                                    )}
                                    <span className="truncate flex-1">{group.name}</span>
                                    <span className="ops-tabular text-[10px] text-[var(--text-muted)]">
                                        {entries.length}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </aside>
                <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Kéo để thay đổi độ rộng cây thư mục Hierarchy"
                    title="Kéo để đổi độ rộng Hierarchy (Nhấp đúp để đặt lại)"
                    className="cockpit-resizer bg-[var(--surface-sub)] border-r border-[var(--border-subtle)]"
                    onPointerDown={startResizeHierarchy}
                    onDoubleClick={resetHierarchyWidth}
                />
                </>
            )}

            <div className="rmx-grid-wrap flex-1 min-w-0 min-h-0">
                {visibleEntries.length === 0 ? (
                    <div className="p-3 text-center text-[11px] text-[var(--text-muted)]">
                        Không có mục nào.
                    </div>
                ) : (
                    <table className="rmx-grid" aria-label="Bảng danh bạ Pexip">
                        <thead>
                            <tr>
                                <th>Type</th>
                                <th>Name</th>
                                <th>Alias / IP</th>
                                <th>Network</th>
                                <th>Group</th>
                                <th>Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleEntries.map((entry) => {
                                const isDeviceGroup = entry.groupId === PEXIP_DEVICES_GROUP_ID;
                                const isOnline =
                                    isDeviceGroup && registeredSet.has(entry.alias.toLowerCase());
                                const entryStatus = entryStatusById.get(entry.id) ?? 'idle';
                                const isConnectedInRoom = entryStatus === 'connected';
                                const isDialingInRoom = entryStatus === 'dialing';
                                const isDroppedInRoom = entryStatus === 'dropped';
                                const dialPayload = toDialTarget(entry);
                                const canDialInRoom = canControl && Boolean(activeConferenceAlias);
                                const canDrag =
                                    !busy &&
                                    canDialInRoom &&
                                    !isConnectedInRoom &&
                                    !isDialingInRoom;
                                const groupLabel =
                                    groupNameMap.get(entry.groupId ?? GUEST_GROUP_ID) ?? '—';

                                return (
                                    <tr
                                        key={entry.id}
                                        draggable={canDrag}
                                        onDragStart={
                                            canDrag ? (e) => handleDragStart(e, dialPayload) : undefined
                                        }
                                        onDragEnd={() => setActiveDialDrag(null)}
                                        onContextMenu={(e) =>
                                            openAbMenu(e, {
                                                kind: 'entry',
                                                entry,
                                                status: entryStatus,
                                            })
                                        }
                                        title={
                                            canDrag
                                                ? `Kéo thả "${entry.name}" vào phòng họp hoặc bấm Gọi`
                                                : entry.name
                                        }
                                    >
                                        <td>
                                            <div className="rmx-cell-inner">
                                                <Monitor
                                                    size={11}
                                                    className="shrink-0 text-[var(--text-muted)]"
                                                    aria-hidden="true"
                                                />
                                                {isDeviceGroup && (
                                                    <span
                                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                            isOnline
                                                                ? 'bg-[var(--status-success)]'
                                                                : 'bg-[var(--text-dim)]'
                                                        }`}
                                                        title={
                                                            isOnline ? 'Đang đăng ký với Pexip' : 'Chưa đăng ký'
                                                        }
                                                    />
                                                )}
                                            </div>
                                        </td>
                                        <td>{entry.name}</td>
                                        <td className="ops-mono">{entry.alias}</td>
                                        <td>{entry.protocol.toUpperCase()}</td>
                                        <td>{groupLabel}</td>
                                        <td>
                                            <div className="rmx-cell-inner">
                                                {isConnectedInRoom ? (
                                                    <button
                                                        type="button"
                                                        disabled
                                                        className={IN_ROOM_BTN_CLASS}
                                                        title="Điểm cầu đã có mặt trong phòng"
                                                    >
                                                        <Check size={10} /> Đã vào
                                                    </button>
                                                ) : isDialingInRoom ? (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled
                                                            className={DIALING_BTN_CLASS}
                                                            title="Đang gửi lệnh gọi..."
                                                        >
                                                            <Loader2 size={10} className="ops-spin" /> Đang gọi
                                                        </button>
                                                        {onCancelDialing && (
                                                            <button
                                                                type="button"
                                                                className={CANCEL_DIAL_BTN_CLASS}
                                                                title="Hủy cuộc gọi đang thực hiện"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onCancelDialing(entry.alias);
                                                                }}
                                                            >
                                                                <X size={10} /> Hủy
                                                            </button>
                                                        )}
                                                    </>
                                                ) : isDroppedInRoom ? (
                                                    <button
                                                        type="button"
                                                        disabled={busy || !canDialInRoom}
                                                        onClick={() => onDialTarget(dialPayload)}
                                                        className={REDIAL_BTN_CLASS}
                                                        title={
                                                            canDialInRoom
                                                                ? `Gọi lại vào phòng ${activeConferenceAlias}`
                                                                : 'Cần kết nối phòng với quyền Host để gọi mời'
                                                        }
                                                    >
                                                        <RotateCw size={10} /> Gọi lại
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled={busy || !canDialInRoom}
                                                        onClick={() => onDialTarget(dialPayload)}
                                                        className={DIAL_BTN_CLASS}
                                                        title={
                                                            canDialInRoom
                                                                ? `Gọi mời vào phòng ${activeConferenceAlias}`
                                                                : 'Chọn và kết nối phòng họp với quyền Host trước'
                                                        }
                                                    >
                                                        <PhoneOutgoing size={10} /> Gọi
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    disabled={editBusy || isReadOnlyAddressEntry(entry)}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleStartEdit(entry);
                                                    }}
                                                    className="ops-icon-btn w-[18px] h-[18px] border-0 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                                                    title={
                                                        isReadOnlyAddressEntry(entry)
                                                            ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)'
                                                            : `Sửa "${entry.name}"`
                                                    }
                                                    aria-label={`Sửa ${entry.name}`}
                                                >
                                                    <Pencil size={10} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={editBusy || isReadOnlyAddressEntry(entry)}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setConfirmDeleteEntry(entry);
                                                    }}
                                                    className="ops-icon-btn w-[18px] h-[18px] border-0 text-[var(--status-danger)] shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                                                    title={
                                                        isReadOnlyAddressEntry(entry)
                                                            ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)'
                                                            : `Xóa "${entry.name}"`
                                                    }
                                                    aria-label={`Xóa ${entry.name}`}
                                                >
                                                    <Trash2 size={10} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );

    const templatesView = (
        <div className="rmx-grid-wrap flex-1 min-h-0">
            {visibleTemplates.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-[var(--text-muted)]">
                    {templates.length === 0
                        ? 'Chưa có mẫu cuộc họp dùng chung nào. Mở Quản trị → Mẫu cuộc họp để tạo mới.'
                        : 'Không tìm thấy mẫu họp khớp.'}
                </div>
            ) : (
                <table className="rmx-grid" aria-label="Bảng mẫu cuộc họp">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>VMR Alias</th>
                            <th>Layout</th>
                            <th>Record</th>
                            <th>Participants</th>
                            <th>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {visibleTemplates.map((tpl) => {
                            const isSameRoom =
                                Boolean(activeConferenceAlias) &&
                                tpl.vmrAlias.trim().toLowerCase() ===
                                    activeConferenceAlias.trim().toLowerCase();
                            const tplEntries = tpl.participantIds
                                .map((id) => entryMap.get(id))
                                .filter((e): e is AddressEntry => Boolean(e));
                            const activeInTpl = isSameRoom
                                ? tplEntries.filter((e) => {
                                      const st = entryStatusById.get(e.id);
                                      return st === 'connected' || st === 'dialing';
                                  }).length
                                : 0;
                            const allJoined =
                                isSameRoom &&
                                tplEntries.length > 0 &&
                                activeInTpl >= tplEntries.length;

                            return (
                                <tr
                                    key={tpl.id}
                                    onContextMenu={(e) =>
                                        openAbMenu(e, {
                                            kind: 'template',
                                            template: tpl,
                                            allJoined,
                                        })
                                    }
                                >
                                    <td>
                                        <div className="rmx-cell-inner">
                                            <FileText
                                                size={11}
                                                className="shrink-0 text-[var(--text-accent)]"
                                                aria-hidden="true"
                                            />
                                            <span>{tpl.name}</span>
                                        </div>
                                    </td>
                                    <td className="ops-mono">{tpl.vmrAlias}</td>
                                    <td>{tpl.layout}</td>
                                    <td>{tpl.record ? 'Tự ghi REC' : '—'}</td>
                                    <td className="rmx-cell--num">
                                        {isSameRoom && tplEntries.length > 0
                                            ? `${activeInTpl}/${tplEntries.length}`
                                            : tplEntries.length}
                                    </td>
                                    <td>
                                        {allJoined ? (
                                            <button
                                                type="button"
                                                disabled
                                                className={IN_ROOM_BTN_CLASS}
                                                title="Tất cả điểm cầu trong mẫu đã có mặt trong phòng"
                                            >
                                                <Check size={10} /> Đã đủ
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => onStartTemplate(tpl.id)}
                                                className={DIAL_BTN_CLASS}
                                                title={`Chạy mẫu "${tpl.name}"`}
                                            >
                                                <Play size={10} /> Chạy mẫu
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            )}
        </div>
    );

    const menuOverlays = (
        <>
            {abMenu && (
                <ContextMenu
                    x={abMenu.x}
                    y={abMenu.y}
                    items={abMenuItems}
                    menuRef={abMenuRef}
                    onClose={closeAbMenu}
                    ariaLabel="Menu ngữ cảnh danh bạ"
                />
            )}
            {confirmDeleteEntry && (
                <ConfirmDialog
                    title="Xóa mục Danh bạ"
                    message={`Xác nhận xóa điểm cầu "${confirmDeleteEntry.name}" (${confirmDeleteEntry.alias}) khỏi danh bạ?`}
                    confirmLabel="Xóa"
                    danger
                    onCancel={() => setConfirmDeleteEntry(null)}
                    onConfirm={() => {
                        const target = confirmDeleteEntry;
                        setConfirmDeleteEntry(null);
                        void handleDeleteEntry(target);
                    }}
                />
            )}
        </>
    );

    if (embedded) {
        return (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {topControls}
                {tab === 'contacts' ? contactsView : templatesView}
                {menuOverlays}
            </div>
        );
    }

    return (
        <section className="ops-panel px-3.5 py-2.5 mb-3 flex flex-col max-h-[520px]">
            {topControls}
            {tab === 'contacts' ? contactsView : templatesView}
            {menuOverlays}
        </section>
    );
};

export const AddressBookDrawer = memo(AddressBookDrawerComponent);
