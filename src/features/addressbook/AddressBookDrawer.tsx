import {
    memo,
    useCallback,
    useDeferredValue,
    useMemo,
    useState,
    type DragEvent,
    type FC,
} from 'react';
import {
    Check,
    Clock,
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
    Plus,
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
import { StatusDot } from '@/components/StatusDot';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { useResizablePaneWidth } from '@/hooks/useResizablePaneWidth';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services';
import { setActiveDialDrag } from '@/constants/dnd';
import {
    clearRecentDialHistory,
    formatRecentDialTime,
    loadRecentDialHistory,
    recordRecentDialTarget,
    removeRecentDialEntry,
    type RecentDialEntry,
} from '@/utils/recentDialHistory';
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
import { AddressEntryModal, AddressGroupModal } from '@/components/AddressBookModals';

function isReadOnlyAddressGroup(groupId: string): boolean {
    return groupId === PEXIP_DEVICES_GROUP_ID;
}

function isSystemAddressGroup(groupId: string): boolean {
    return groupId === GUEST_GROUP_ID || groupId === PEXIP_DEVICES_GROUP_ID;
}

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
    onClose?: () => void;
    onDialTarget: (target: DialTarget) => void;
    onCancelDialing?: (alias: string) => void;
    onStartTemplate: (templateId: string) => void;
}

type EntryRoomStatus = 'connected' | 'dialing' | 'dropped' | 'idle';

type EntryModalState =
    | { mode: 'create'; defaultGroupId?: string }
    | { mode: 'edit'; entry: AddressEntry }
    | null;

type GroupModalState =
    | { mode: 'create' }
    | { mode: 'edit'; group: AddressGroup }
    | null;

const EMPTY_ALIASES: readonly string[] = [];
const ALL_GROUPS_ID = '__all__';
const RECENT_GROUP_ID = '__recent__';
const CONTACTS_ROW_HEIGHT = 26;
const ROW_ACTION_BASE_CLASS =
    'inline-flex items-center gap-0.5 h-[18px] px-1 text-[10.5px] font-semibold border-0 bg-transparent cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';
const IN_ROOM_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-emerald-text)] disabled:opacity-100 disabled:cursor-default`;
const DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--text-accent)] hover:bg-[var(--badge-sky-bg)]`;
const REDIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-amber-text)] hover:bg-[var(--badge-amber-bg)]`;
const DIALING_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-sky-text)] disabled:opacity-100 disabled:cursor-wait`;
const CANCEL_DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-red-text)] hover:bg-[var(--badge-red-bg)]`;
const HIERARCHY_WIDTH_KEY = 'pexip_ops_addressbook_hierarchy_w_v1';

function setCompactDragPreview(dataTransfer: DataTransfer, title: string, subtitle?: string) {
    if (typeof document === 'undefined' || typeof dataTransfer.setDragImage !== 'function') return;
    const badge = document.createElement('div');
    badge.style.position = 'fixed';
    badge.style.top = '-9999px';
    badge.style.left = '-9999px';
    badge.style.pointerEvents = 'none';
    badge.style.display = 'inline-flex';
    badge.style.alignItems = 'center';
    badge.style.gap = '6px';
    badge.style.maxWidth = '260px';
    badge.style.padding = '4px 10px';
    badge.style.border = '1px solid var(--border-focus)';
    badge.style.background = 'var(--surface-panel)';
    badge.style.color = 'var(--text-primary)';
    badge.style.fontSize = '11px';
    badge.style.fontWeight = '600';
    badge.style.whiteSpace = 'nowrap';
    badge.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.18)';

    const titleEl = document.createElement('span');
    titleEl.textContent = title;
    titleEl.style.overflow = 'hidden';
    titleEl.style.textOverflow = 'ellipsis';
    badge.appendChild(titleEl);

    if (subtitle) {
        const subEl = document.createElement('span');
        subEl.textContent = subtitle;
        subEl.style.color = 'var(--text-muted)';
        subEl.style.fontSize = '10px';
        subEl.style.fontWeight = '500';
        subEl.style.flexShrink = '0';
        badge.appendChild(subEl);
    }

    document.body.appendChild(badge);
    dataTransfer.setDragImage(badge, 12, 12);
    requestAnimationFrame(() => {
        badge.remove();
    });
}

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

function recentToDialTarget(entry: RecentDialEntry): DialTarget {
    return {
        alias: entry.alias,
        protocol: entry.protocol,
        displayName: entry.displayName,
        role: entry.role,
        dtmf: entry.dtmf,
        source: 'alias',
    };
}

type AddressDrawerMenuTarget =
    | { kind: 'root' }
    | { kind: 'recent_folder' }
    | { kind: 'recent_entry'; entry: RecentDialEntry; status: EntryRoomStatus }
    | { kind: 'table' }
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
    const deferredContactSearch = useDeferredValue(contactSearch);
    const deferredTemplateSearch = useDeferredValue(templateSearch);
    const [selectedGroupId, setSelectedGroupId] = useState<string>(ALL_GROUPS_ID);
    const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
    const [recentHistory, setRecentHistory] = useState<RecentDialEntry[]>(() =>
        loadRecentDialHistory()
    );
    const [entryModal, setEntryModal] = useState<EntryModalState>(null);
    const [groupModal, setGroupModal] = useState<GroupModalState>(null);
    const [actionBusy, setActionBusy] = useState(false);
    const [entryActionError, setEntryActionError] = useState<string | null>(null);
    const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<AddressEntry | null>(null);
    const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<AddressGroup | null>(null);

    const dialAndRecord = useCallback(
        (target: DialTarget) => {
            setRecentHistory(recordRecentDialTarget(target));
            onDialTarget(target);
        },
        [onDialTarget]
    );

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

    const effectiveSelectedGroupId = useMemo(() => {
        if (selectedGroupId === ALL_GROUPS_ID || selectedGroupId === RECENT_GROUP_ID) {
            return selectedGroupId;
        }
        return addressGroups.some((g) => g.id === selectedGroupId)
            ? selectedGroupId
            : ALL_GROUPS_ID;
    }, [addressGroups, selectedGroupId]);

    const defaultEditableGroupId = useMemo(() => {
        if (
            effectiveSelectedGroupId !== ALL_GROUPS_ID &&
            effectiveSelectedGroupId !== RECENT_GROUP_ID &&
            !isReadOnlyAddressGroup(effectiveSelectedGroupId)
        ) {
            return effectiveSelectedGroupId;
        }
        return GUEST_GROUP_ID;
    }, [effectiveSelectedGroupId]);

    const openCreateEntryModal = useCallback(
        (groupId?: string) => {
            setEntryActionError(null);
            const targetGroupId =
                groupId && !isReadOnlyAddressGroup(groupId) ? groupId : defaultEditableGroupId;
            setEntryModal({ mode: 'create', defaultGroupId: targetGroupId });
        },
        [defaultEditableGroupId]
    );

    const openEditEntryModal = useCallback((entry: AddressEntry) => {
        setEntryActionError(null);
        setEntryModal({ mode: 'edit', entry });
    }, []);

    const openCreateGroupModal = useCallback(() => {
        setEntryActionError(null);
        setGroupModal({ mode: 'create' });
    }, []);

    const openEditGroupModal = useCallback((group: AddressGroup) => {
        setEntryActionError(null);
        setGroupModal({ mode: 'edit', group });
    }, []);

    const handleDeleteEntry = useCallback(async (entry: AddressEntry) => {
        setActionBusy(true);
        setEntryActionError(null);
        try {
            await opsApi.deleteAddressEntry(entry.id);
            void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi xóa danh bạ');
        } finally {
            setActionBusy(false);
        }
    }, []);

    const handleDeleteGroup = useCallback(
        async (group: AddressGroup) => {
            setActionBusy(true);
            setEntryActionError(null);
            try {
                await opsApi.deleteAddressGroup(group.id);
                void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
                if (effectiveSelectedGroupId === group.id) {
                    setSelectedGroupId(ALL_GROUPS_ID);
                }
            } catch (err) {
                setEntryActionError(err instanceof Error ? err.message : 'Lỗi xóa nhóm danh bạ');
            } finally {
                setActionBusy(false);
            }
        },
        [effectiveSelectedGroupId]
    );

    const handleMoveEntryGroup = useCallback(async (entry: AddressEntry, nextGroupId: string) => {
        setActionBusy(true);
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
            void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi chuyển nhóm danh bạ');
        } finally {
            setActionBusy(false);
        }
    }, []);

    const handleCopyEntryToGroup = useCallback(async (entry: AddressEntry, targetGroupId: string) => {
        setActionBusy(true);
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
            void queryClient.invalidateQueries({ queryKey: queryKeys.directory.all });
        } catch (err) {
            setEntryActionError(err instanceof Error ? err.message : 'Lỗi sao chép danh bạ');
        } finally {
            setActionBusy(false);
        }
    }, []);

    const groupNameMap = useMemo(
        () => new Map(addressGroups.map((g) => [g.id, g.name])),
        [addressGroups]
    );

    const editableGroups = useMemo(
        () => addressGroups.filter((g) => g.id !== PEXIP_DEVICES_GROUP_ID),
        [addressGroups]
    );

    const selectedGroup = useMemo(
        () =>
            effectiveSelectedGroupId === ALL_GROUPS_ID ||
            effectiveSelectedGroupId === RECENT_GROUP_ID
                ? null
                : addressGroups.find((g) => g.id === effectiveSelectedGroupId) ?? null,
        [addressGroups, effectiveSelectedGroupId]
    );

    const registeredSet = useMemo(
        () => new Set(registrations.map((r) => r.alias.toLowerCase())),
        [registrations]
    );

    const entryMap = useMemo(
        () => new Map(addressEntries.map((e) => [e.id, e])),
        [addressEntries]
    );

    const aliasStatusIndexes = useMemo(
        () => ({
            connectedIdx: buildAliasIndex(connectedAliases),
            dialingIdx: buildAliasIndex(dialingAliases),
            droppedIdx: buildAliasIndex(disconnectedAliases),
        }),
        [connectedAliases, dialingAliases, disconnectedAliases]
    );

    const resolveAliasStatus = useCallback(
        (alias: string): EntryRoomStatus => {
            if (matchesAliasIndex(alias, aliasStatusIndexes.connectedIdx)) return 'connected';
            if (matchesAliasIndex(alias, aliasStatusIndexes.dialingIdx)) return 'dialing';
            if (matchesAliasIndex(alias, aliasStatusIndexes.droppedIdx)) return 'dropped';
            return 'idle';
        },
        [aliasStatusIndexes]
    );

    const entryStatusById = useMemo(() => {
        const statusMap = new Map<string, EntryRoomStatus>();
        for (const entry of addressEntries) {
            statusMap.set(entry.id, resolveAliasStatus(entry.alias));
        }
        return statusMap;
    }, [addressEntries, resolveAliasStatus]);

    const filteredEntries = useMemo(() => {
        const q = deferredContactSearch.trim().toLowerCase();
        if (!q) return addressEntries;
        return addressEntries.filter(
            (e) => e.name.toLowerCase().includes(q) || e.alias.toLowerCase().includes(q)
        );
    }, [addressEntries, deferredContactSearch]);

    const filteredRecentEntries = useMemo(() => {
        const q = deferredContactSearch.trim().toLowerCase();
        if (!q) return recentHistory;
        return recentHistory.filter(
            (item) =>
                item.displayName.toLowerCase().includes(q) ||
                item.alias.toLowerCase().includes(q)
        );
    }, [deferredContactSearch, recentHistory]);

    const groupStats = useMemo(() => {
        const byGroup = new Map<string, AddressEntry[]>();
        for (const e of filteredEntries) {
            const gid = e.groupId ?? GUEST_GROUP_ID;
            const list = byGroup.get(gid);
            if (list) list.push(e);
            else byGroup.set(gid, [e]);
        }

        const stats = new Map<string, { entries: AddressEntry[]; dialableTargets: DialTarget[] }>();
        for (const group of addressGroups) {
            const entries = byGroup.get(group.id) ?? [];
            const dialableTargets: DialTarget[] = [];
            for (const entry of entries) {
                const st = entryStatusById.get(entry.id) ?? 'idle';
                if (st !== 'connected' && st !== 'dialing') {
                    dialableTargets.push(toDialTarget(entry));
                }
            }
            stats.set(group.id, { entries, dialableTargets });
        }
        return stats;
    }, [addressGroups, entryStatusById, filteredEntries]);

    const visibleEntries = useMemo(() => {
        if (effectiveSelectedGroupId === RECENT_GROUP_ID) {
            return [];
        }
        if (effectiveSelectedGroupId === ALL_GROUPS_ID) {
            return filteredEntries;
        }
        return filteredEntries.filter((e) => (e.groupId ?? GUEST_GROUP_ID) === effectiveSelectedGroupId);
    }, [effectiveSelectedGroupId, filteredEntries]);

    const {
        containerRef: contactsScrollRef,
        handleScroll: handleContactsScroll,
        visibleItems: renderedEntries,
        topSpacerHeight: contactsTopSpacer,
        bottomSpacerHeight: contactsBottomSpacer,
    } = useListVirtualizer(visibleEntries, {
        rowHeight: CONTACTS_ROW_HEIGHT,
        threshold: 80,
        overscan: 10,
        resetKey: `${effectiveSelectedGroupId}:${deferredContactSearch}`,
    });

    const visibleTemplates = useMemo(() => {
        const q = deferredTemplateSearch.trim().toLowerCase();
        if (!q) return templates;
        return templates.filter(
            (t) =>
                t.name.toLowerCase().includes(q) ||
                t.vmrAlias.toLowerCase().includes(q) ||
                t.layout.toLowerCase().includes(q)
        );
    }, [deferredTemplateSearch, templates]);

    const abMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!abMenu) return [];
        const canDialInRoom = canControl && Boolean(activeConferenceAlias);

        if (abMenu.target.kind === 'recent_folder') {
            return [
                {
                    kind: 'header',
                    id: 'hdr-recent',
                    label: `Cuộc gọi gần đây (${recentHistory.length})`,
                },
                {
                    id: 'recent-view',
                    label: 'Mở danh sách Cuộc gọi gần đây',
                    icon: <Clock size={13} />,
                    onSelect: () => setSelectedGroupId(RECENT_GROUP_ID),
                },
                {
                    id: 'recent-clear',
                    label: 'Xóa lịch sử cuộc gọi gần đây',
                    icon: <Trash2 size={13} />,
                    danger: true,
                    disabled: recentHistory.length === 0,
                    onSelect: () => setRecentHistory(clearRecentDialHistory()),
                },
            ];
        }

        if (abMenu.target.kind === 'recent_entry') {
            const { entry, status } = abMenu.target;
            const isConnected = status === 'connected';
            const isDialing = status === 'dialing';
            return [
                {
                    kind: 'header',
                    id: 'hdr-recent-entry',
                    label: `${entry.displayName} (${entry.alias})`,
                },
                {
                    id: 'recent-dial',
                    label:
                        status === 'dropped'
                            ? `Gọi lại vào phòng ${activeConferenceAlias}`
                            : 'Gọi mời vào Cuộc họp hiện tại',
                    icon: <PhoneOutgoing size={13} />,
                    disabled: busy || !canDialInRoom || isConnected || isDialing,
                    onSelect: () => dialAndRecord(recentToDialTarget(entry)),
                },
                ...(isDialing && onCancelDialing
                    ? [
                          {
                              id: 'recent-cancel-dial',
                              label: 'Hủy cuộc gọi đang quay số',
                              icon: <X size={13} />,
                              danger: true,
                              onSelect: () => onCancelDialing(entry.alias),
                          } satisfies ContextMenuEntry,
                      ]
                    : []),
                {
                    id: 'recent-copy',
                    label: 'Sao chép Alias / IP',
                    icon: <Copy size={13} />,
                    onSelect: () => void navigator.clipboard?.writeText(entry.alias),
                },
                { kind: 'divider', id: 'div-recent-remove' },
                {
                    id: 'recent-remove',
                    label: 'Xóa khỏi lịch sử gần đây',
                    icon: <Trash2 size={13} />,
                    danger: true,
                    onSelect: () => setRecentHistory(removeRecentDialEntry(entry.alias)),
                },
            ];
        }

        if (abMenu.target.kind === 'root') {
            return [
                { kind: 'header', id: 'hdr-root', label: `Tất cả Danh bạ (${addressEntries.length})` },
                {
                    id: 'root-show-all',
                    label: 'Xem tất cả điểm cầu (Main)',
                    icon: <FolderOpen size={13} />,
                    onSelect: () => setSelectedGroupId(ALL_GROUPS_ID),
                },
                { kind: 'divider', id: 'div-root-crud' },
                {
                    id: 'root-add-group',
                    label: 'Thêm nhóm danh bạ mới',
                    icon: <Plus size={13} />,
                    disabled: actionBusy,
                    onSelect: () => openCreateGroupModal(),
                },
                {
                    id: 'root-add-entry',
                    label: 'Thêm điểm cầu mới',
                    icon: <Plus size={13} />,
                    disabled: actionBusy,
                    onSelect: () => openCreateEntryModal(GUEST_GROUP_ID),
                },
            ];
        }

        if (abMenu.target.kind === 'table') {
            const isSelectedPexip =
                Boolean(selectedGroup) && isReadOnlyAddressGroup(selectedGroup!.id);
            if (isSelectedPexip) {
                return [
                    {
                        kind: 'header',
                        id: 'hdr-tbl-ro',
                        label: `${selectedGroup!.name} (đồng bộ từ Pexip · chỉ đọc)`,
                    },
                ];
            }
            const activeLabel = selectedGroup ? selectedGroup.name : 'Tất cả Danh bạ (Main)';
            return [
                { kind: 'header', id: 'hdr-tbl', label: activeLabel },
                {
                    id: 'tbl-add-entry',
                    label: selectedGroup
                        ? `Thêm điểm cầu vào "${selectedGroup.name}"`
                        : 'Thêm điểm cầu mới',
                    icon: <Plus size={13} />,
                    disabled: actionBusy,
                    onSelect: () => openCreateEntryModal(selectedGroup?.id),
                },
                {
                    id: 'tbl-add-group',
                    label: 'Thêm nhóm danh bạ mới',
                    icon: <Plus size={13} />,
                    disabled: actionBusy,
                    onSelect: () => openCreateGroupModal(),
                },
            ];
        }

        if (abMenu.target.kind === 'group') {
            const { group, dialableTargets, totalCount } = abMenu.target;
            const isReadOnlyGrp = isReadOnlyAddressGroup(group.id);
            const isSystemGrp = isSystemAddressGroup(group.id);
            const baseItems: ContextMenuEntry[] = [
                {
                    kind: 'header',
                    id: 'hdr-grp',
                    label: `${group.name} (${totalCount})`,
                },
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
                        for (const target of dialableTargets) dialAndRecord(target);
                    },
                },
                {
                    id: 'open-group',
                    label: 'Xem danh sách trong Nhóm',
                    icon: <FolderOpen size={13} />,
                    onSelect: () => setSelectedGroupId(group.id),
                },
            ];

            if (isReadOnlyGrp) {
                return baseItems;
            }

            return [
                ...baseItems,
                { kind: 'divider', id: 'div-grp-crud' },
                {
                    id: 'grp-add-entry',
                    label: 'Thêm điểm cầu vào nhóm này',
                    icon: <Plus size={13} />,
                    disabled: actionBusy,
                    onSelect: () => openCreateEntryModal(group.id),
                },
                {
                    id: 'grp-edit',
                    label: 'Sửa tên nhóm',
                    icon: <Pencil size={13} />,
                    disabled: actionBusy || isSystemGrp,
                    tooltip: isSystemGrp ? 'Nhóm hệ thống mặc định không thể chỉnh sửa' : undefined,
                    onSelect: () => openEditGroupModal(group),
                },
                {
                    id: 'grp-delete',
                    label: 'Xóa nhóm',
                    icon: <Trash2 size={13} />,
                    danger: true,
                    disabled: actionBusy || isSystemGrp,
                    tooltip: isSystemGrp ? 'Nhóm hệ thống mặc định không thể xóa' : undefined,
                    onSelect: () => setConfirmDeleteGroup(group),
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
                onSelect: () => dialAndRecord(toDialTarget(entry)),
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
            ...(!isReadOnlyPexip
                ? [
                    {
                        id: 'add-new-entry-ctx',
                        label: 'Thêm điểm cầu mới',
                        icon: <Plus size={13} />,
                        disabled: actionBusy,
                        onSelect: () => openCreateEntryModal(entry.groupId ?? undefined),
                    } satisfies ContextMenuEntry,
                ]
                : []),
            {
                id: 'dup-entry',
                label: 'Sao chép sang Danh bạ nội bộ (Copy)',
                icon: <Copy size={13} />,
                disabled: actionBusy,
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
                disabled: isReadOnlyPexip || actionBusy || moveGroupChildren.length === 0,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                children: moveGroupChildren.length > 0 ? moveGroupChildren : undefined,
            },
            {
                id: 'modify-entry',
                label: 'Chỉnh sửa (Modify)',
                icon: <Pencil size={13} />,
                disabled: isReadOnlyPexip || actionBusy,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                onSelect: () => openEditEntryModal(entry),
            },
            {
                id: 'delete-entry',
                label: 'Xóa mục Danh bạ (Delete)',
                icon: <Trash2 size={13} />,
                danger: true,
                disabled: isReadOnlyPexip || actionBusy,
                tooltip: isReadOnlyPexip ? 'Danh bạ đồng bộ từ Pexip (chỉ đọc)' : undefined,
                onSelect: () => setConfirmDeleteEntry(entry),
            },
        ];
    }, [
        abMenu,
        actionBusy,
        activeConferenceAlias,
        addressEntries.length,
        busy,
        canControl,
        dialAndRecord,
        editableGroups,
        handleCopyEntryToGroup,
        handleMoveEntryGroup,
        onCancelDialing,
        onStartTemplate,
        openCreateEntryModal,
        openCreateGroupModal,
        openEditEntryModal,
        openEditGroupModal,
        recentHistory.length,
        selectedGroup,
    ]);

    const handleDragStart = useCallback(
        (e: DragEvent<HTMLElement>, payload: DialTarget) => {
            setActiveDialDrag(payload);
            e.dataTransfer.setData(DIAL_DRAG_MIME, JSON.stringify(payload));
            e.dataTransfer.setData('text/plain', payload.displayName || payload.alias);
            e.dataTransfer.effectAllowed = 'copy';
            setCompactDragPreview(
                e.dataTransfer,
                payload.displayName || payload.alias,
                payload.displayName && payload.displayName !== payload.alias
                    ? payload.alias
                    : undefined
            );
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
            setCompactDragPreview(e.dataTransfer, groupName, `${targets.length} điểm cầu`);
        },
        []
    );

    const topControls = (
        <div className="shrink-0 flex flex-col">
            <div className="rmx-pane-header">
                <span className="whitespace-nowrap">Danh bạ &amp; Mẫu họp</span>
                {!embedded && (
                    <div className="inline-flex items-center gap-0.5 ml-auto">
                        <button
                            type="button"
                            onClick={onClose}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                            title="Đóng"
                            aria-label="Đóng"
                        >
                            <X size={12} />
                        </button>
                    </div>
                )}
            </div>
            <div className="rmx-pane-toolbar flex-nowrap gap-1 py-1 px-1.5">
                <PaneSearchInput
                    value={activeSearch}
                    onChange={setActiveSearch}
                    placeholder={tab === 'contacts' ? 'Tìm danh bạ...' : 'Tìm mẫu họp...'}
                    clearLabel="Xóa từ khóa tìm kiếm"
                />
            </div>

            <div className="ops-workbench-tabs px-1 overflow-hidden">
                <button
                    type="button"
                    onClick={() => setTab('contacts')}
                    className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                        tab === 'contacts' ? ' ops-workbench-tab--active' : ''
                    }`}
                    title={`Danh bạ (${addressEntries.length})`}
                >
                    <span className="truncate min-w-0">Danh bạ ({addressEntries.length})</span>
                </button>
                <button
                    type="button"
                    onClick={() => setTab('templates')}
                    className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                        tab === 'templates' ? ' ops-workbench-tab--active' : ''
                    }`}
                    title={`Mẫu họp (${templates.length})`}
                >
                    <span className="truncate min-w-0">Mẫu họp ({templates.length})</span>
                </button>
            </div>

            {tab === 'contacts' && entryActionError && (
                <div className="px-2 py-1 text-[11px] text-[var(--status-danger)] bg-[var(--badge-red-bg)] border-b border-[var(--badge-red-border)] flex items-center justify-between gap-1">
                    <span className="truncate">{entryActionError}</span>
                    <button
                        type="button"
                        className="ops-icon-btn w-[16px] h-[16px] border-0 p-0 shrink-0"
                        onClick={() => setEntryActionError(null)}
                        aria-label="Đóng thông báo lỗi"
                    >
                        <X size={10} />
                    </button>
                </div>
            )}
        </div>
    );

    const isRecentView = effectiveSelectedGroupId === RECENT_GROUP_ID;
    const activeGroupTitle = isRecentView
        ? 'Cuộc gọi gần đây'
        : selectedGroup
            ? selectedGroup.name
            : 'Main';
    const activeListCount = isRecentView ? filteredRecentEntries.length : visibleEntries.length;

    const contactsView = (
        <div className="flex flex-1 min-h-0 overflow-hidden bg-[var(--table-body-bg)]">
            <aside
                ref={hierarchyRef}
                style={{ width: hierarchyWidth }}
                className="shrink-0 border-r border-[var(--border-subtle)] bg-[var(--surface-panel)] flex flex-col overflow-hidden"
                aria-label="Cây thư mục danh bạ"
            >
                <div className="h-[22px] px-1.5 flex items-center justify-between gap-1 border-b border-[var(--table-head-border)] bg-[var(--surface-sub)] text-[10.5px] font-bold text-[var(--text-primary)] shrink-0">
                    <span className="truncate">Hierarchy</span>
                </div>
                <div
                    role="tree"
                    className="flex-1 min-h-0 overflow-y-auto py-0.5 text-[11px]"
                    onContextMenu={(e) => {
                        if (e.target === e.currentTarget) {
                            openAbMenu(e, { kind: 'root' });
                        }
                    }}
                >
                    <div
                        role="treeitem"
                        aria-selected={effectiveSelectedGroupId === ALL_GROUPS_ID}
                        onClick={() => setSelectedGroupId(ALL_GROUPS_ID)}
                        onContextMenu={(e) => openAbMenu(e, { kind: 'root' })}
                        className={`w-full flex items-center gap-1 px-1.5 py-[3px] text-left cursor-pointer select-none ${effectiveSelectedGroupId === ALL_GROUPS_ID
                            ? 'bg-[var(--table-row-selected)] text-[var(--table-body-fg)] font-semibold'
                            : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
                            }`}
                    >
                        {effectiveSelectedGroupId === ALL_GROUPS_ID ? (
                            <FolderOpen size={11} className="shrink-0 text-[var(--text-accent)]" />
                        ) : (
                            <Folder size={11} className="shrink-0 text-[var(--text-muted)]" />
                        )}
                        <span className="truncate flex-1">Main</span>
                        <span className="ops-tabular text-[10px] text-[var(--text-muted)]">
                            {filteredEntries.length}
                        </span>
                    </div>

                    {addressGroups.map((group) => {
                        const stats = groupStats.get(group.id);
                        const count = stats?.entries.length ?? 0;
                        const dialableTargets = stats?.dialableTargets ?? [];
                        const isSelected = effectiveSelectedGroupId === group.id;
                        const canDragGroup =
                            !busy &&
                            canControl &&
                            Boolean(activeConferenceAlias) &&
                            dialableTargets.length > 0;

                        return (
                            <div
                                key={group.id}
                                role="treeitem"
                                aria-selected={isSelected}
                                draggable={canDragGroup}
                                onDragStart={
                                    canDragGroup
                                        ? (e) =>
                                            handleGroupDragStart(
                                                e,
                                                group.name,
                                                dialableTargets
                                            )
                                        : undefined
                                }
                                onDragEnd={() => setActiveDialDrag(null)}
                                onClick={() => setSelectedGroupId(group.id)}
                                onContextMenu={(e) =>
                                    openAbMenu(e, {
                                        kind: 'group',
                                        group,
                                        dialableTargets,
                                        totalCount: count,
                                    })
                                }
                                className={`w-full flex items-center gap-1 pl-3.5 pr-1.5 py-[3px] text-left select-none ${canDragGroup ? 'cursor-grab' : 'cursor-pointer'
                                    } ${isSelected
                                        ? 'bg-[var(--table-row-selected)] text-[var(--table-body-fg)] font-semibold'
                                        : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
                                    }`}
                                title={
                                    canDragGroup
                                        ? `${group.name} (${count}) · Kéo thả vào phòng để mời ${dialableTargets.length} điểm cầu`
                                        : `${group.name} (${count})`
                                }
                            >
                                {isSelected ? (
                                    <FolderOpen
                                        size={11}
                                        className="shrink-0 text-[var(--text-accent)]"
                                    />
                                ) : (
                                    <Folder
                                        size={11}
                                        className="shrink-0 text-[var(--text-muted)]"
                                    />
                                )}
                                <span className="truncate flex-1 min-w-0">
                                    {group.name}
                                </span>
                                <span className="ops-tabular text-[10px] text-[var(--text-muted)]">
                                    {count}
                                </span>
                            </div>
                        );
                    })}

                    <div
                        role="treeitem"
                        aria-selected={isRecentView}
                        onClick={() => setSelectedGroupId(RECENT_GROUP_ID)}
                        onContextMenu={(e) => {
                            e.stopPropagation();
                            openAbMenu(e, { kind: 'recent_folder' });
                        }}
                        className={`w-full flex items-center gap-1 px-1.5 py-[3px] mt-0.5 border-t border-[var(--border-subtle)] text-left cursor-pointer select-none ${
                            isRecentView
                                ? 'bg-[var(--table-row-selected)] text-[var(--table-body-fg)] font-semibold'
                                : 'bg-transparent text-[var(--text-primary)] hover:bg-[var(--table-row-hover)]'
                        }`}
                        title={`Cuộc gọi gần đây (${filteredRecentEntries.length})`}
                    >
                        <Clock
                            size={11}
                            className={`shrink-0 ${
                                isRecentView ? 'text-[var(--text-accent)]' : 'text-[var(--text-muted)]'
                            }`}
                        />
                        <span className="truncate flex-1 min-w-0">Cuộc gọi gần đây</span>
                        <span className="ops-tabular text-[10px] text-[var(--text-muted)]">
                            {filteredRecentEntries.length}
                        </span>
                    </div>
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

            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
                <div className="h-[22px] px-1.5 flex items-center justify-between gap-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] shrink-0">
                    <div
                        className="flex items-center gap-1 min-w-0 text-[10.5px] font-bold text-[var(--text-primary)]"
                        title={`${activeGroupTitle} (${activeListCount})`}
                    >
                        <span className="truncate">{activeGroupTitle}</span>
                        <span className="ops-tabular text-[10px] text-[var(--text-muted)] font-semibold shrink-0">
                            ({activeListCount})
                        </span>
                    </div>
                    {isRecentView && recentHistory.length > 0 && (
                        <button
                            type="button"
                            onClick={() => setRecentHistory(clearRecentDialHistory())}
                            className="ops-btn ops-btn--xs ops-btn--ghost h-[18px] px-1.5 text-[10px] text-[var(--text-muted)]"
                            title="Xóa toàn bộ lịch sử cuộc gọi gần đây"
                        >
                            <Trash2 size={10} /> Xóa hết
                        </button>
                    )}
                </div>

                {isRecentView ? (
                    <div className="rmx-grid-wrap flex-1 min-w-0 min-h-0">
                        <table className="rmx-table rmx-grid rmx-table--vrow-26" aria-label="Bảng cuộc gọi gần đây">
                            <thead>
                                <tr>
                                    <th className="w-[26px] text-center">#</th>
                                    <th>Name</th>
                                    <th>Alias / IP</th>
                                    <th>Network</th>
                                    <th>Status</th>
                                    <th>Time</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRecentEntries.length === 0 ? (
                                    <tr data-empty-row="true">
                                        <td
                                            colSpan={7}
                                            className="py-4 text-center text-[11px] text-[var(--text-muted)]"
                                        >
                                            Chưa có cuộc gọi gần đây nào. Nhấp đúp điểm cầu hoặc bấm Gọi để ghi nhận.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRecentEntries.map((item) => {
                                        const st = resolveAliasStatus(item.alias);
                                        const isConnectedInRoom = st === 'connected';
                                        const isDialingInRoom = st === 'dialing';
                                        const isDroppedInRoom = st === 'dropped';
                                        const dialPayload = recentToDialTarget(item);
                                        const canDialInRoom = canControl && Boolean(activeConferenceAlias);
                                        const canDrag =
                                            !busy &&
                                            canDialInRoom &&
                                            !isConnectedInRoom &&
                                            !isDialingInRoom;
                                        const rowKey = `recent:${item.alias.toLowerCase()}`;

                                        return (
                                            <tr
                                                key={rowKey}
                                                className={selectedRowKey === rowKey ? 'rmx-row--selected' : undefined}
                                                draggable={canDrag}
                                                onClick={() => setSelectedRowKey(rowKey)}
                                                onDoubleClick={() => {
                                                    if (isDialingInRoom && onCancelDialing) {
                                                        onCancelDialing(item.alias);
                                                        return;
                                                    }
                                                    if (!busy && canDialInRoom && !isConnectedInRoom) {
                                                        dialAndRecord(dialPayload);
                                                    }
                                                }}
                                                onDragStart={
                                                    canDrag
                                                        ? (e) => handleDragStart(e, dialPayload)
                                                        : undefined
                                                }
                                                onDragEnd={() => setActiveDialDrag(null)}
                                                onContextMenu={(e) => {
                                                    setSelectedRowKey(rowKey);
                                                    openAbMenu(e, {
                                                        kind: 'recent_entry',
                                                        entry: item,
                                                        status: st,
                                                    });
                                                }}
                                                title={
                                                    canDrag
                                                        ? `Nhấp đúp hoặc kéo thả "${item.displayName}" để gọi vào phòng`
                                                        : item.displayName
                                                }
                                            >
                                                <td className="text-center">
                                                    {isDialingInRoom ? (
                                                        <Loader2 size={10} className="ops-spin text-[var(--text-accent)] inline-block" />
                                                    ) : isConnectedInRoom ? (
                                                        <StatusDot state="online" size={6} pulse title="Đang ở trong phòng" />
                                                    ) : (
                                                        <Clock size={10} className="text-[var(--text-muted)] inline-block" />
                                                    )}
                                                </td>
                                                <td className="font-semibold">{item.displayName}</td>
                                                <td className="ops-mono text-[var(--text-muted)]">{item.alias}</td>
                                                <td className="ops-mono">{item.protocol.toUpperCase()}</td>
                                                <td
                                                    className={`text-[10.5px] whitespace-nowrap ${
                                                        isDialingInRoom
                                                            ? 'text-[var(--text-accent)] font-semibold'
                                                            : isConnectedInRoom
                                                                ? 'text-[var(--text-success)] font-semibold'
                                                                : isDroppedInRoom
                                                                    ? 'text-[var(--badge-amber-text)]'
                                                                    : 'text-[var(--text-dim)]'
                                                    }`}
                                                >
                                                    {isDialingInRoom
                                                        ? 'Đang gọi...'
                                                        : isConnectedInRoom
                                                            ? 'Trong phòng'
                                                            : isDroppedInRoom
                                                                ? 'Đã ngắt'
                                                                : 'Sẵn sàng'}
                                                </td>
                                                <td className="ops-tabular text-[var(--text-muted)]">
                                                    {formatRecentDialTime(item.lastDialedAt)}
                                                </td>
                                                <td>
                                                    <div className="rmx-cell-inner">
                                                        {isConnectedInRoom ? (
                                                            <button type="button" disabled className={IN_ROOM_BTN_CLASS}>
                                                                <Check size={10} /> Đã vào
                                                            </button>
                                                        ) : isDialingInRoom ? (
                                                            onCancelDialing ? (
                                                                <button
                                                                    type="button"
                                                                    className={CANCEL_DIAL_BTN_CLASS}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onCancelDialing(item.alias);
                                                                    }}
                                                                >
                                                                    <X size={10} /> Hủy
                                                                </button>
                                                            ) : (
                                                                <button type="button" disabled className={DIALING_BTN_CLASS}>
                                                                    <Loader2 size={10} className="ops-spin" /> Đang gọi
                                                                </button>
                                                            )
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={busy || !canDialInRoom}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    dialAndRecord(dialPayload);
                                                                }}
                                                                className={isDroppedInRoom ? REDIAL_BTN_CLASS : DIAL_BTN_CLASS}
                                                            >
                                                                {isDroppedInRoom ? (
                                                                    <RotateCw size={10} />
                                                                ) : (
                                                                    <PhoneOutgoing size={10} />
                                                                )}
                                                                {isDroppedInRoom ? ' Gọi lại' : ' Gọi'}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setRecentHistory(removeRecentDialEntry(item.alias));
                                                            }}
                                                            className="ops-icon-btn w-[18px] h-[18px] border-0 text-[var(--text-muted)] shrink-0"
                                                            title="Xóa khỏi lịch sử gần đây"
                                                            aria-label={`Xóa ${item.displayName} khỏi lịch sử`}
                                                        >
                                                            <Trash2 size={10} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div
                        ref={contactsScrollRef}
                        onScroll={handleContactsScroll}
                        onContextMenu={(e) => {
                            const targetEl = e.target as HTMLElement | null;
                            if (targetEl?.closest('tbody tr:not([data-empty-row])')) return;
                            openAbMenu(e, { kind: 'table' });
                        }}
                        className="rmx-grid-wrap flex-1 min-w-0 min-h-0"
                    >
                        <table className="rmx-table rmx-grid rmx-table--vrow-26" aria-label="Bảng danh bạ Pexip">
                            <thead>
                                <tr>
                                    <th className="w-[28px] text-center">Type</th>
                                    <th>Name</th>
                                    <th>Alias / IP</th>
                                    <th>Network</th>
                                    <th>Status</th>
                                    <th>Group</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleEntries.length === 0 ? (
                                    <tr data-empty-row="true">
                                        <td
                                            colSpan={7}
                                            className="py-4 text-center text-[11px] text-[var(--text-muted)]"
                                        >
                                            Không có điểm cầu nào trong nhóm này.
                                        </td>
                                    </tr>
                                ) : (
                                    <>
                                        <VirtualSpacerRow
                                            height={contactsTopSpacer}
                                            colSpan={7}
                                            rowHeight={CONTACTS_ROW_HEIGHT}
                                        />
                                        {renderedEntries.map((entry) => {
                                            const isDeviceGroup = entry.groupId === PEXIP_DEVICES_GROUP_ID;
                                            const isOnline =
                                                isDeviceGroup &&
                                                registeredSet.has(entry.alias.toLowerCase());
                                            const entryStatus = entryStatusById.get(entry.id) ?? 'idle';
                                            const isConnectedInRoom = entryStatus === 'connected';
                                            const isDialingInRoom = entryStatus === 'dialing';
                                            const isDroppedInRoom = entryStatus === 'dropped';
                                            const dialPayload = toDialTarget(entry);
                                            const canDialInRoom =
                                                canControl && Boolean(activeConferenceAlias);
                                            const canDrag =
                                                !busy &&
                                                canDialInRoom &&
                                                !isConnectedInRoom &&
                                                !isDialingInRoom;
                                            const groupLabel =
                                                groupNameMap.get(entry.groupId ?? GUEST_GROUP_ID) ?? '—';
                                            const statusLabel = isDialingInRoom
                                                ? 'Đang gọi...'
                                                : isConnectedInRoom
                                                    ? 'Trong phòng'
                                                    : isOnline
                                                        ? 'Online'
                                                        : isDroppedInRoom
                                                            ? 'Đã ngắt'
                                                            : isDeviceGroup
                                                                ? 'Chưa đăng ký'
                                                                : 'Sẵn sàng';

                                            return (
                                                <tr
                                                    key={entry.id}
                                                    className={selectedRowKey === entry.id ? 'rmx-row--selected' : undefined}
                                                    draggable={canDrag}
                                                    onClick={() => setSelectedRowKey(entry.id)}
                                                    onDoubleClick={() => {
                                                        if (isDialingInRoom && onCancelDialing) {
                                                            onCancelDialing(entry.alias);
                                                            return;
                                                        }
                                                        if (!busy && canDialInRoom && !isConnectedInRoom) {
                                                            dialAndRecord(dialPayload);
                                                        }
                                                    }}
                                                    onDragStart={
                                                        canDrag
                                                            ? (e) => handleDragStart(e, dialPayload)
                                                            : undefined
                                                    }
                                                    onDragEnd={() => setActiveDialDrag(null)}
                                                    onContextMenu={(e) => {
                                                        setSelectedRowKey(entry.id);
                                                        openAbMenu(e, {
                                                            kind: 'entry',
                                                            entry,
                                                            status: entryStatus,
                                                        });
                                                    }}
                                                    title={
                                                        canDrag
                                                            ? `Nhấp đúp để gọi hoặc kéo thả "${entry.name}" vào phòng họp`
                                                            : entry.name
                                                    }
                                                >
                                                    <td className="text-center">
                                                        {isDialingInRoom ? (
                                                            <Loader2
                                                                size={10}
                                                                className="ops-spin text-[var(--text-accent)] inline-block"
                                                                aria-hidden="true"
                                                            />
                                                        ) : isConnectedInRoom ? (
                                                            <StatusDot
                                                                state="online"
                                                                size={6}
                                                                pulse
                                                                title="Điểm cầu đang có mặt trong phòng"
                                                            />
                                                        ) : isDeviceGroup ? (
                                                            <StatusDot
                                                                state={isOnline ? 'online' : 'disconnected'}
                                                                size={6}
                                                                title={
                                                                    isOnline
                                                                        ? 'Đang đăng ký với Pexip'
                                                                        : 'Chưa đăng ký'
                                                                }
                                                            />
                                                        ) : (
                                                            <Monitor
                                                                size={10}
                                                                className="text-[var(--text-muted)] inline-block"
                                                                aria-hidden="true"
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="font-semibold">{entry.name}</td>
                                                    <td className="ops-mono text-[var(--text-muted)]">{entry.alias}</td>
                                                    <td className="ops-mono">{entry.protocol.toUpperCase()}</td>
                                                    <td
                                                        className={`text-[10.5px] whitespace-nowrap ${
                                                            isDialingInRoom
                                                                ? 'text-[var(--text-accent)] font-semibold'
                                                                : isConnectedInRoom || isOnline
                                                                    ? 'text-[var(--text-success)] font-semibold'
                                                                    : isDroppedInRoom
                                                                        ? 'text-[var(--badge-amber-text)]'
                                                                        : 'text-[var(--text-dim)]'
                                                        }`}
                                                    >
                                                        {statusLabel}
                                                    </td>
                                                    <td title={groupLabel} className="text-[var(--text-secondary)]">
                                                        {groupLabel}
                                                    </td>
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
                                                                        <Loader2
                                                                            size={10}
                                                                            className="ops-spin"
                                                                        />{' '}
                                                                        Đang gọi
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
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        dialAndRecord(dialPayload);
                                                                    }}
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
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        dialAndRecord(dialPayload);
                                                                    }}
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
                                                                disabled={
                                                                    actionBusy ||
                                                                    isReadOnlyAddressEntry(entry)
                                                                }
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    openEditEntryModal(entry);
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
                                                                disabled={
                                                                    actionBusy ||
                                                                    isReadOnlyAddressEntry(entry)
                                                                }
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
                                        <VirtualSpacerRow
                                            height={contactsBottomSpacer}
                                            colSpan={7}
                                            rowHeight={CONTACTS_ROW_HEIGHT}
                                        />
                                    </>
                                )}
                            </tbody>
                        </table>
                    </div>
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
            {entryModal && (
                <AddressEntryModal
                    mode={entryModal.mode}
                    initialEntry={entryModal.mode === 'edit' ? entryModal.entry : null}
                    defaultGroupId={entryModal.mode === 'create' ? entryModal.defaultGroupId : undefined}
                    addressGroups={addressGroups}
                    onClose={() => setEntryModal(null)}
                />
            )}
            {groupModal && (
                <AddressGroupModal
                    mode={groupModal.mode}
                    initialGroup={groupModal.mode === 'edit' ? groupModal.group : null}
                    onSaved={(saved) => {
                        setSelectedGroupId(saved.id);
                    }}
                    onClose={() => setGroupModal(null)}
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
            {confirmDeleteGroup && (
                <ConfirmDialog
                    title="Xóa nhóm Danh bạ"
                    message={`Xác nhận xóa nhóm "${confirmDeleteGroup.name}"? Các điểm cầu trong nhóm sẽ chuyển về nhóm Khách mời.`}
                    confirmLabel="Xóa nhóm"
                    danger
                    onCancel={() => setConfirmDeleteGroup(null)}
                    onConfirm={() => {
                        const target = confirmDeleteGroup;
                        setConfirmDeleteGroup(null);
                        void handleDeleteGroup(target);
                    }}
                />
            )}
        </>
    );

    if (embedded) {
        return (
            <div data-rmx-pane="addressbook" className="flex flex-col flex-1 min-h-0 overflow-hidden">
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
