import {
    memo,
    useCallback,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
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
        <div style={embedded ? styles.embeddedTopControls : undefined}>
            <div className="ops-panel-header">
                <div className="ops-header-left" style={embedded ? { width: '100%' } : undefined}>
                    {!embedded && (
                        <>
                            <div className="ops-icon-box">
                                <BookUser size={14} color="var(--text-accent)" />
                            </div>
                            <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                                Danh bạ Pexip &amp; Mẫu cuộc họp
                            </strong>
                        </>
                    )}
                    <div className="ops-segmented" style={embedded ? { width: '100%' } : undefined}>
                        <button
                            type="button"
                            onClick={() => setTab('contacts')}
                            className={`ops-segmented__btn${tab === 'contacts' ? ' ops-segmented__btn--active' : ''}`}
                            style={embedded ? { flex: 1, fontSize: 11, padding: '3px 6px' } : undefined}
                        >
                            Danh bạ ({addressEntries.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('templates')}
                            className={`ops-segmented__btn${tab === 'templates' ? ' ops-segmented__btn--active' : ''}`}
                            style={embedded ? { flex: 1, fontSize: 11, padding: '3px 6px' } : undefined}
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
                    <div className="ops-search-box" style={{ height: 26, marginTop: 6 }}>
                        <Search size={11} color="var(--text-dim)" />
                        <input
                            ref={searchInputRef}
                            className="ops-bare-input"
                            style={styles.searchInput}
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
                    <div style={styles.hierarchyBar}>
                        <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>
                            Cây thư mục
                            {activeConferenceAlias && (
                                <span style={{ fontWeight: 500, color: 'var(--text-dim)', marginLeft: 4 }}>
                                    · Kéo thả để gọi
                                </span>
                            )}
                        </span>
                        <button
                            type="button"
                            onClick={toggleAllGroups}
                            className="ops-btn ops-btn--xs ops-btn--ghost"
                            style={{ height: 19, padding: '0 5px', fontSize: 10.5 }}
                        >
                            {allCollapsed ? 'Mở tất cả' : 'Thu gọn'}
                        </button>
                    </div>
                    {entryActionError && (
                        <div style={{ fontSize: 11, color: 'var(--status-danger)', marginTop: 4 }}>
                            {entryActionError}
                        </div>
                    )}
                    {editingEntry && (
                        <div
                            style={{
                                marginTop: 6,
                                padding: 6,
                                borderRadius: 6,
                                border: '1px solid var(--border-subtle)',
                                backgroundColor: 'var(--surface-sub)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 4,
                            }}
                        >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, fontWeight: 600 }}>
                                <span>Sửa danh bạ</span>
                                <button
                                    type="button"
                                    className="ops-icon-btn"
                                    style={{ width: 18, height: 18, border: 'none' }}
                                    onClick={() => setEditingEntry(null)}
                                    title="Đóng"
                                >
                                    <X size={11} />
                                </button>
                            </div>
                            <input
                                className="ops-input"
                                style={{ height: 24, fontSize: 11.5, padding: '0 6px' }}
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder="Tên hiển thị"
                                disabled={editBusy}
                            />
                            <div style={{ display: 'flex', gap: 4 }}>
                                <input
                                    className="ops-input ops-mono"
                                    style={{ flex: 1, height: 24, fontSize: 11.5, padding: '0 6px' }}
                                    value={editAlias}
                                    onChange={(e) => setEditAlias(e.target.value)}
                                    placeholder="Alias / IP"
                                    disabled={editBusy}
                                />
                                <select
                                    className="ops-input"
                                    style={{ width: 74, height: 24, fontSize: 11, padding: '0 4px' }}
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
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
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
        <div style={embedded ? styles.embeddedScroll : { marginTop: 8 }}>
            {tab === 'contacts' ? (
                <div
                    style={
                        embedded
                            ? { display: 'flex', flexDirection: 'column', gap: 0 }
                            : styles.groupsGrid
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
                                    className="rmx-tree-header"
                                    style={{ cursor: canDragGroup ? 'grab' : 'pointer' }}
                                    title={
                                        canDragGroup
                                            ? `Nhấp để mở/thu gọn · Kéo thả nhóm "${group.name}" vào phòng để mời ${dialableTargets.length} điểm cầu`
                                            : group.name
                                    }
                                >
                                    {canDragGroup && (
                                        <GripVertical
                                            size={11}
                                            color="var(--text-dim)"
                                            style={{ flexShrink: 0 }}
                                        />
                                    )}
                                    {isCollapsed ? (
                                        <ChevronRight size={11} color="var(--text-dim)" />
                                    ) : (
                                        <ChevronDown size={11} color="var(--text-dim)" />
                                    )}
                                    {isCollapsed ? (
                                        <Folder size={12} color="var(--text-muted)" />
                                    ) : (
                                        <FolderOpen size={12} color="var(--text-muted)" />
                                    )}
                                    <span style={styles.groupName}>{group.name}</span>
                                    <span className="ops-tabular" style={styles.groupCount}>
                                        {entries.length}
                                    </span>
                                </div>

                                {!isCollapsed && (
                                    <div className="rmx-tree-branch">
                                        {entries.length === 0 ? (
                                            <div style={{ fontSize: 11, color: 'var(--text-muted)', padding: '4px 4px' }}>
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
                                                        className="rmx-entry-row ops-contact-row"
                                                        draggable={canDrag}
                                                        onDragStart={
                                                            canDrag
                                                                ? (e) => handleDragStart(e, dialPayload)
                                                                : undefined
                                                        }
                                                        onDragEnd={() => setActiveDialDrag(null)}
                                                        style={{
                                                            ...(isConnectedInRoom
                                                                ? styles.entryRowConnected
                                                                : undefined),
                                                            cursor: canDrag ? 'grab' : 'default',
                                                        }}
                                                        title={
                                                            canDrag
                                                                ? `Kéo thả "${entry.name}" vào vùng phòng họp hoặc bấm Gọi`
                                                                : entry.name
                                                        }
                                                    >
                                                        <div style={styles.entryMain}>
                                                            {canDrag && (
                                                                <GripVertical
                                                                    size={11}
                                                                    color="var(--text-dim)"
                                                                    style={{ flexShrink: 0 }}
                                                                />
                                                            )}
                                                            <div style={{ minWidth: 0 }}>
                                                                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                                                    {entry.groupId === PEXIP_DEVICES_GROUP_ID && (
                                                                        <span
                                                                            style={{
                                                                                width: 6,
                                                                                height: 6,
                                                                                borderRadius: '50%',
                                                                                backgroundColor: isOnline
                                                                                    ? 'var(--status-success)'
                                                                                    : 'var(--text-dim)',
                                                                                flexShrink: 0,
                                                                            }}
                                                                            title={
                                                                                isOnline
                                                                                    ? 'Đang đăng ký với Pexip'
                                                                                    : 'Chưa đăng ký'
                                                                            }
                                                                        />
                                                                    )}
                                                                    <strong style={styles.entryName} title={entry.name}>
                                                                        {entry.name}
                                                                    </strong>
                                                                    <span className="ops-mono" style={styles.protoTag}>
                                                                        {entry.protocol.toUpperCase()}
                                                                    </span>
                                                                </div>
                                                                <div
                                                                    className="ops-mono ops-tabular"
                                                                    style={styles.entryAlias}
                                                                    title={entry.alias}
                                                                >
                                                                    {entry.alias}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                                                            <span
                                                                className="ops-contact-hover-actions"
                                                                style={{ alignItems: 'center', gap: 2 }}
                                                            >
                                                                <button
                                                                    type="button"
                                                                    disabled={editBusy}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleStartEdit(entry);
                                                                    }}
                                                                    className="ops-icon-btn"
                                                                    style={{ width: 20, height: 20, border: 'none' }}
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
                                                                    className="ops-icon-btn"
                                                                    style={{ width: 20, height: 20, border: 'none', color: 'var(--status-danger)' }}
                                                                    title={`Xóa "${entry.name}"`}
                                                                >
                                                                    <Trash2 size={10} />
                                                                </button>
                                                            </span>
                                                            {isConnectedInRoom ? (
                                                            <button
                                                                type="button"
                                                                disabled
                                                                className="ops-btn ops-btn--xs"
                                                                style={styles.inRoomBtn}
                                                                title="Điểm cầu đã có mặt trong phòng — chỉ gọi lại được khi rời phòng hoặc mất kết nối"
                                                            >
                                                                <Check size={10} /> Đã vào
                                                            </button>
                                                        ) : isDialingInRoom ? (
                                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                                                                <button
                                                                    type="button"
                                                                    disabled
                                                                    className="ops-btn ops-btn--xs ops-btn--sky-soft"
                                                                    style={{ cursor: 'wait', flexShrink: 0, opacity: 0.9 }}
                                                                    title="Đang gửi lệnh gọi tới điểm cầu này..."
                                                                >
                                                                    <Loader2 size={10} className="ops-spin" /> Đang gọi
                                                                </button>
                                                                {onCancelDialing && (
                                                                    <button
                                                                        type="button"
                                                                        className="ops-btn ops-btn--xs ops-btn--red-soft"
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
                                                                className="ops-btn ops-btn--xs ops-btn--amber-soft"
                                                                style={{ flexShrink: 0 }}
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
                                                                className="ops-btn ops-btn--xs"
                                                                style={styles.dialBtn}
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {templates.length === 0 ? (
                        <div style={{ padding: 14, textAlign: 'center', fontSize: 11.5, color: 'var(--text-muted)' }}>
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
                                <div key={tpl.id} className="ops-subpanel" style={styles.tplRow}>
                                    <div style={{ minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                                            <FileText size={12} color="var(--text-accent)" />
                                            <strong style={{ fontSize: 11.5, color: 'var(--text-primary)' }}>
                                                {tpl.name}
                                            </strong>
                                            <span className="ops-badge ops-badge--sky">{tpl.vmrAlias}</span>
                                            <span className="ops-badge">{tpl.layout}</span>
                                            {tpl.record && <span className="ops-badge ops-badge--red">Tự ghi REC</span>}
                                        </div>
                                        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>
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
                                            className="ops-btn ops-btn--xs"
                                            style={styles.inRoomBtn}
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
            <div style={styles.embeddedRoot}>
                {topControls}
                {scrollBody}
            </div>
        );
    }

    return (
        <section className="ops-panel" style={styles.panel}>
            {topControls}
            {scrollBody}
        </section>
    );
};

export const AddressBookDrawer = memo(AddressBookDrawerComponent);

const styles: Record<string, CSSProperties> = {
    panel: { padding: '10px 14px', marginBottom: 12 },
    embeddedRoot: {
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
    },
    embeddedTopControls: {
        padding: '6px 8px 5px',
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
        backgroundColor: 'var(--surface-panel)',
    },
    embeddedScroll: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: 0,
    },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        outline: 'none',
        width: '100%',
    },
    hierarchyBar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: 10.5,
        marginTop: 5,
        padding: '0 2px',
    },
    groupsGrid: {
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
        gap: 10,
    },
    groupName: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    groupCount: {
        marginLeft: 'auto',
        fontSize: 10.5,
        fontWeight: 600,
        color: 'var(--text-dim)',
    },
    entryRowConnected: {
        backgroundColor: 'var(--surface-sub)',
    },
    entryMain: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
        flex: 1,
    },
    entryName: {
        fontSize: 11.5,
        fontWeight: 600,
        color: 'var(--text-primary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    protoTag: {
        fontSize: 9.5,
        fontWeight: 600,
        padding: '1px 4px',
        color: 'var(--text-muted)',
        backgroundColor: 'var(--surface-sub)',
        flexShrink: 0,
        letterSpacing: '0.02em',
    },
    entryAlias: {
        fontSize: 10.5,
        color: 'var(--text-muted)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        marginTop: 1,
    },
    dialBtn: {
        flexShrink: 0,
        height: 22,
        padding: '0 8px',
        fontSize: 11,
        fontWeight: 500,
    },
    inRoomBtn: {
        flexShrink: 0,
        color: 'var(--badge-emerald-text)',
        backgroundColor: 'var(--badge-emerald-bg)',
        borderColor: 'var(--badge-emerald-border)',
        opacity: 0.88,
        cursor: 'not-allowed',
    },
    tplRow: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        padding: '7px 9px',
        flexWrap: 'wrap',
    },
};
