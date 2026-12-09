import {
    memo,
    useCallback,
    useMemo,
    useRef,
    useState,
    type DragEvent,
    type FC,
} from 'react';
import {
    BookUser,
    Check,
    ChevronDown,
    ChevronRight,
    FileText,
    Folder,
    FolderOpen,
    GripVertical,
    Loader2,
    Pencil,
    PhoneOutgoing,
    Play,
    RotateCw,
    Search,
    Trash2,
    X,
} from 'lucide-react';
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

const EMPTY_ALIASES: readonly string[] = [];
const ROW_ACTION_BASE_CLASS =
    'inline-flex items-center gap-1 h-[22px] px-1.5 text-[11px] font-semibold border-0 bg-transparent cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed';
const IN_ROOM_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-emerald-text)] disabled:opacity-100 disabled:cursor-default`;
const DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--text-accent)] hover:bg-[var(--badge-sky-bg)]`;
const REDIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-amber-text)] hover:bg-[var(--badge-amber-bg)]`;
const DIALING_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-sky-text)] disabled:opacity-100 disabled:cursor-wait`;
const CANCEL_DIAL_BTN_CLASS = `${ROW_ACTION_BASE_CLASS} text-[var(--badge-red-text)] hover:bg-[var(--badge-red-bg)]`;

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
    const [search, setSearch] = useState('');
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
    const [editingEntry, setEditingEntry] = useState<AddressEntry | null>(null);
    const [editName, setEditName] = useState('');
    const [editAlias, setEditAlias] = useState('');
    const [editProtocol, setEditProtocol] = useState<AddressEntry['protocol']>('sip');
    const [editBusy, setEditBusy] = useState(false);
    const [entryActionError, setEntryActionError] = useState<string | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);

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

    const handleDeleteEntry = useCallback(async (entry: AddressEntry) => {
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
    }, [editingEntry]);

    const registeredSet = useMemo(
        () => new Set(registrations.map((r) => r.alias.toLowerCase())),
        [registrations]
    );

    const entryMap = useMemo(
        () => new Map(addressEntries.map((e) => [e.id, e])),
        [addressEntries]
    );

    const entryStatusById = useMemo(() => {
        const connectedIdx = buildAliasIndex(connectedAliases);
        const dialingIdx = buildAliasIndex(dialingAliases);
        const droppedIdx = buildAliasIndex(disconnectedAliases);
        const statusMap = new Map<string, 'connected' | 'dialing' | 'dropped' | 'idle'>();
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
        const q = search.trim().toLowerCase();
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
    }, [addressEntries, addressGroups, search]);

    const toggleGroup = useCallback((groupId: string) => {
        setCollapsedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupId)) next.delete(groupId);
            else next.add(groupId);
            return next;
        });
    }, []);

    const allCollapsed =
        groupedEntries.length > 0 && groupedEntries.every((g) => collapsedGroups.has(g.group.id));

    const toggleAllGroups = useCallback(() => {
        if (allCollapsed) {
            setCollapsedGroups(new Set());
        } else {
            setCollapsedGroups(new Set(groupedEntries.map((g) => g.group.id)));
        }
    }, [allCollapsed, groupedEntries]);

    const handleDragStart = useCallback(
        (e: DragEvent<HTMLDivElement>, payload: DialTarget) => {
            setActiveDialDrag(payload);
            e.dataTransfer.setData(DIAL_DRAG_MIME, JSON.stringify(payload));
            e.dataTransfer.setData('text/plain', payload.displayName || payload.alias);
            e.dataTransfer.effectAllowed = 'copy';
        },
        []
    );

    const handleGroupDragStart = useCallback(
        (e: DragEvent<HTMLDivElement>, groupName: string, targets: DialTarget[]) => {
            const groupPayload = { kind: 'group' as const, name: groupName, targets };
            setActiveDialDrag(groupPayload);
            e.dataTransfer.setData(DIAL_DRAG_MIME, JSON.stringify(groupPayload));
            e.dataTransfer.setData('text/plain', groupName);
            e.dataTransfer.effectAllowed = 'copy';
        },
        []
    );

    const topControls = (
        <div
            className={
                embedded
                    ? 'pt-1.5 px-2 pb-[5px] border-b border-[var(--border-subtle)] shrink-0 bg-[var(--surface-panel)]'
                    : undefined
            }
        >
            <div className="ops-panel-header">
                <div className={`ops-header-left ${embedded ? 'w-full' : ''}`}>
                    {!embedded && (
                        <>
                            <div className="ops-icon-box">
                                <BookUser size={14} className="text-[var(--text-accent)]" />
                            </div>
                            <strong className="text-[13px] text-[var(--text-primary)]">
                                Danh bạ Pexip &amp; Mẫu cuộc họp
                            </strong>
                        </>
                    )}
                    <div className={`ops-segmented ${embedded ? 'w-full' : ''}`}>
                        <button
                            type="button"
                            onClick={() => setTab('contacts')}
                            className={`ops-segmented__btn${tab === 'contacts' ? ' ops-segmented__btn--active' : ''}${
                                embedded ? ' flex-1 text-[11px] px-1.5 py-[3px]' : ''
                            }`}
                        >
                            Danh bạ ({addressEntries.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('templates')}
                            className={`ops-segmented__btn${tab === 'templates' ? ' ops-segmented__btn--active' : ''}${
                                embedded ? ' flex-1 text-[11px] px-1.5 py-[3px]' : ''
                            }`}
                        >
                            Mẫu họp ({templates.length})
                        </button>
                    </div>
                </div>
                {!embedded && (
                    <button type="button" onClick={onClose} className="ops-btn ops-btn--xs">
                        <X size={13} /> Đóng
                    </button>
                )}
            </div>

            {tab === 'contacts' && (
                <>
                    <div className="ops-search-box h-[26px] mt-1.5">
                        <Search size={11} className="text-[var(--text-dim)]" />
                        <input
                            ref={searchInputRef}
                            className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[11.5px] outline-none w-full"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Tìm tên, alias, IP..."
                        />
                        {search && (
                            <button
                                type="button"
                                className="ops-search-clear"
                                onClick={() => {
                                    setSearch('');
                                    searchInputRef.current?.focus();
                                }}
                                title="Xóa từ khóa tìm kiếm"
                                aria-label="Xóa tìm kiếm danh bạ"
                            >
                                <X size={11} />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10.5px] mt-[5px] px-0.5 min-w-0">
                        <span className="font-bold text-[var(--text-secondary)] truncate min-w-0">
                            Cây thư mục
                            {activeConferenceAlias && (
                                <span className="font-medium text-[var(--text-dim)] ml-1">
                                    · Kéo thả để gọi
                                </span>
                            )}
                        </span>
                        <button
                            type="button"
                            onClick={toggleAllGroups}
                            className="ops-btn ops-btn--xs ops-btn--ghost h-[19px] px-[5px] text-[10.5px] shrink-0"
                        >
                            {allCollapsed ? 'Mở tất cả' : 'Thu gọn'}
                        </button>
                    </div>
                    {entryActionError && (
                        <div className="text-[11px] text-[var(--status-danger)] mt-1">
                            {entryActionError}
                        </div>
                    )}
                    {editingEntry && (
                        <div className="mt-1.5 p-1.5 border border-[var(--border-subtle)] bg-[var(--surface-sub)] flex flex-col gap-1 min-w-0">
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
                                className="ops-input w-full min-w-0 h-6 text-[11.5px] px-1.5"
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder="Tên hiển thị"
                                disabled={editBusy}
                            />
                            <div className="flex gap-1 min-w-0">
                                <input
                                    className="ops-input ops-mono flex-1 w-0 min-w-0 h-6 text-[11.5px] px-1.5"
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
                </>
            )}
        </div>
    );

    const scrollBody = (
        <div className={embedded ? 'flex-1 min-h-0 overflow-y-auto p-0' : 'mt-2'}>
            {tab === 'contacts' ? (
                <div
                    className={
                        embedded
                            ? 'flex flex-col gap-0'
                            : 'grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-2.5'
                    }
                >
                    {groupedEntries.map(({ group, entries }) => {
                        const isCollapsed = !search.trim() && collapsedGroups.has(group.id);
                        const dialableTargets: DialTarget[] = entries
                            .filter((entry) => {
                                const st = entryStatusById.get(entry.id) ?? 'idle';
                                return st !== 'connected' && st !== 'dialing';
                            })
                            .map((entry) => ({
                                alias: entry.alias,
                                protocol: entry.protocol,
                                displayName: entry.name,
                                role: entry.defaultRole,
                                dtmf: entry.dtmf,
                                source: 'addressbook',
                            }));
                        const canDragGroup =
                            !busy &&
                            canControl &&
                            Boolean(activeConferenceAlias) &&
                            dialableTargets.length > 0;
                        return (
                            <div key={group.id} className="rmx-tree-group">
                                <div
                                    role="button"
                                    tabIndex={0}
                                    draggable={canDragGroup}
                                    onDragStart={
                                        canDragGroup
                                            ? (e) => handleGroupDragStart(e, group.name, dialableTargets)
                                            : undefined
                                    }
                                    onDragEnd={() => setActiveDialDrag(null)}
                                    onClick={() => toggleGroup(group.id)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            toggleGroup(group.id);
                                        }
                                    }}
                                    className={`rmx-tree-header ${canDragGroup ? 'cursor-grab' : 'cursor-pointer'}`}
                                    title={
                                        canDragGroup
                                            ? `Nhấp để mở/thu gọn · Kéo thả nhóm "${group.name}" vào phòng để mời ${dialableTargets.length} điểm cầu`
                                            : group.name
                                    }
                                >
                                    {canDragGroup && (
                                        <GripVertical
                                            size={11}
                                            className="text-[var(--text-dim)] shrink-0"
                                        />
                                    )}
                                    {isCollapsed ? (
                                        <ChevronRight size={11} className="text-[var(--text-dim)]" />
                                    ) : (
                                        <ChevronDown size={11} className="text-[var(--text-dim)]" />
                                    )}
                                    {isCollapsed ? (
                                        <Folder size={12} className="text-[var(--text-muted)]" />
                                    ) : (
                                        <FolderOpen size={12} className="text-[var(--text-muted)]" />
                                    )}
                                    <span className="truncate">{group.name}</span>
                                    <span className="ops-tabular ml-auto text-[10.5px] font-semibold text-[var(--text-dim)]">
                                        {entries.length}
                                    </span>
                                </div>

                                {!isCollapsed && (
                                    <div className="rmx-tree-branch">
                                        {entries.length === 0 ? (
                                            <div className="text-[11px] text-[var(--text-muted)] p-1">
                                                Không có mục nào.
                                            </div>
                                        ) : (
                                            entries.map((entry) => {
                                                const isOnline =
                                                    entry.groupId === PEXIP_DEVICES_GROUP_ID &&
                                                    registeredSet.has(entry.alias.toLowerCase());
                                                const entryStatus = entryStatusById.get(entry.id) ?? 'idle';
                                                const isConnectedInRoom = entryStatus === 'connected';
                                                const isDialingInRoom = entryStatus === 'dialing';
                                                const isDroppedInRoom = entryStatus === 'dropped';
                                                const dialPayload: DialTarget = {
                                                    alias: entry.alias,
                                                    protocol: entry.protocol,
                                                    displayName: entry.name,
                                                    role: entry.defaultRole,
                                                    dtmf: entry.dtmf,
                                                    source: 'addressbook',
                                                };
                                                const canDialInRoom =
                                                    canControl && Boolean(activeConferenceAlias);
                                                const canDrag =
                                                    !busy &&
                                                    canDialInRoom &&
                                                    !isConnectedInRoom &&
                                                    !isDialingInRoom;

                                                return (
                                                    <div
                                                        key={entry.id}
                                                        className={`rmx-entry-row ops-contact-row ${
                                                            isConnectedInRoom ? 'bg-[var(--surface-sub)]' : ''
                                                        } ${canDrag ? 'cursor-grab' : 'cursor-default'}`}
                                                        draggable={canDrag}
                                                        onDragStart={
                                                            canDrag
                                                                ? (e) => handleDragStart(e, dialPayload)
                                                                : undefined
                                                        }
                                                        onDragEnd={() => setActiveDialDrag(null)}
                                                        title={
                                                            canDrag
                                                                ? `Kéo thả "${entry.name}" vào vùng phòng họp hoặc bấm Gọi`
                                                                : entry.name
                                                        }
                                                    >
                                                        <div className="flex items-center gap-[5px] min-w-0 flex-1">
                                                            {canDrag && (
                                                                <GripVertical
                                                                    size={11}
                                                                    className="text-[var(--text-dim)] shrink-0"
                                                                />
                                                            )}
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-1">
                                                                    {entry.groupId === PEXIP_DEVICES_GROUP_ID && (
                                                                        <span
                                                                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                                                                isOnline
                                                                                    ? 'bg-[var(--status-success)]'
                                                                                    : 'bg-[var(--text-dim)]'
                                                                            }`}
                                                                            title={
                                                                                isOnline
                                                                                    ? 'Đang đăng ký với Pexip'
                                                                                    : 'Chưa đăng ký'
                                                                            }
                                                                        />
                                                                    )}
                                                                    <strong
                                                                        className="text-[11.5px] font-semibold text-[var(--text-primary)] truncate"
                                                                        title={entry.name}
                                                                    >
                                                                        {entry.name}
                                                                    </strong>
                                                                    <span className="ops-mono text-[9.5px] font-semibold px-1 py-[1px] text-[var(--text-muted)] bg-[var(--surface-sub)] shrink-0 tracking-[0.02em]">
                                                                        {entry.protocol.toUpperCase()}
                                                                    </span>
                                                                </div>
                                                                <div
                                                                    className="ops-mono ops-tabular text-[10.5px] text-[var(--text-muted)] truncate mt-[1px]"
                                                                    title={entry.alias}
                                                                >
                                                                    {entry.alias}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-[3px] shrink-0">
                                                            <span className="ops-contact-hover-actions items-center gap-0.5">
                                                                <button
                                                                    type="button"
                                                                    disabled={editBusy}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleStartEdit(entry);
                                                                    }}
                                                                    className="ops-icon-btn w-5 h-5 border-0"
                                                                    title={`Sửa "${entry.name}"`}
                                                                >
                                                                    <Pencil size={10} />
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    disabled={editBusy}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        void handleDeleteEntry(entry);
                                                                    }}
                                                                    className="ops-icon-btn w-5 h-5 border-0 text-[var(--status-danger)]"
                                                                    title={`Xóa "${entry.name}"`}
                                                                >
                                                                    <Trash2 size={10} />
                                                                </button>
                                                            </span>
                                                            {isConnectedInRoom ? (
                                                            <button
                                                                type="button"
                                                                disabled
                                                                className={IN_ROOM_BTN_CLASS}
                                                                title="Điểm cầu đã có mặt trong phòng — chỉ gọi lại được khi rời phòng hoặc mất kết nối"
                                                            >
                                                                <Check size={10} /> Đã vào
                                                            </button>
                                                        ) : isDialingInRoom ? (
                                                            <span className="inline-flex items-center gap-[3px] shrink-0">
                                                                <button
                                                                    type="button"
                                                                    disabled
                                                                    className={DIALING_BTN_CLASS}
                                                                    title="Đang gửi lệnh gọi tới điểm cầu này..."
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
                                                            </span>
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
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="flex flex-col gap-1.5">
                    {templates.length === 0 ? (
                        <div className="p-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            Chưa có mẫu cuộc họp dùng chung nào. Mở <b>Quản trị → Mẫu cuộc họp</b> để tạo mới.
                        </div>
                    ) : (
                        templates.map((tpl) => {
                            const isSameRoom =
                                Boolean(activeConferenceAlias) &&
                                tpl.vmrAlias.trim().toLowerCase() === activeConferenceAlias.trim().toLowerCase();
                            const tplEntries = tpl.participantIds
                                .map((id) => entryMap.get(id))
                                .filter((e): e is AddressEntry => Boolean(e));
                            const activeInTpl = isSameRoom
                                ? tplEntries.filter((e) => {
                                      const st = entryStatusById.get(e.id);
                                      return st === 'connected' || st === 'dialing';
                                  }).length
                                : 0;
                            const allJoined = isSameRoom && tplEntries.length > 0 && activeInTpl >= tplEntries.length;

                            return (
                                <div
                                    key={tpl.id}
                                    className="ops-subpanel flex items-center justify-between gap-2 px-[9px] py-[7px] flex-wrap"
                                >
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-[5px] flex-wrap">
                                            <FileText size={12} className="text-[var(--text-accent)]" />
                                            <strong className="text-[11.5px] text-[var(--text-primary)]">
                                                {tpl.name}
                                            </strong>
                                            <span className="ops-badge ops-badge--sky">{tpl.vmrAlias}</span>
                                            <span className="ops-badge">{tpl.layout}</span>
                                            {tpl.record && <span className="ops-badge ops-badge--red">Tự ghi REC</span>}
                                        </div>
                                        <div className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                                            {tplEntries.length} điểm cầu
                                            {isSameRoom && tplEntries.length > 0 && (
                                                <span> · Đã vào {activeInTpl}/{tplEntries.length}</span>
                                            )}
                                        </div>
                                    </div>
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
                                            className="ops-btn ops-btn--xs ops-btn--success"
                                        >
                                            <Play size={10} /> Chạy mẫu
                                        </button>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );

    if (embedded) {
        return (
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
                {topControls}
                {scrollBody}
            </div>
        );
    }

    return (
        <section className="ops-panel px-3.5 py-2.5 mb-3">
            {topControls}
            {scrollBody}
        </section>
    );
};

export const AddressBookDrawer = memo(AddressBookDrawerComponent);
