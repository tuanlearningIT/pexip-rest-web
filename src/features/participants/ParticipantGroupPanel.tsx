import {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FC,
} from 'react';
import {
    ChevronDown,
    ChevronUp,
    Loader2,
    RotateCw,
    Search,
    Trash2,
    Users,
    X,
} from 'lucide-react';
import type { OpsParticipant, Role } from '@contracts/cluster';
import { isSameEndpointAlias } from '@contracts/constants';
import type { ActiveSlotItem, PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    BatchParticipantAction,
    ClusterRoomOverview,
    ParticipantQosSummary,
} from '@/types/pexip';
import { isAdaptiveLayout } from '@/utils/layout';
import { BatchActionsBar } from './BatchActionsBar';
import { ParticipantGroupRow } from './ParticipantGroupRow';
import { resolveParticipantQuality } from './participantQuality';
import { TransferBar } from './TransferBar';

type FilterChip = 'all' | 'connected' | 'disconnected' | 'muted' | 'poor';

const EMPTY_OPS_PARTICIPANTS: OpsParticipant[] = [];
const EMPTY_UUIDS: string[] = [];

interface ParticipantGroupPanelProps {
    embedded?: boolean;
    participants: PexipParticipant[];
    opsParticipants?: OpsParticipant[];
    snapshot?: RoomSlotsSnapshot | null;
    isTabActive?: boolean;
    canControl: boolean;
    busy: boolean;
    qosByUuid: Record<string, ParticipantQosSummary>;
    availableRooms: ClusterRoomOverview[];
    currentAlias: string;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
}

const ParticipantGroupPanelComponent: FC<ParticipantGroupPanelProps> = ({
    embedded = false,
    participants,
    opsParticipants = EMPTY_OPS_PARTICIPANTS,
    snapshot = null,
    isTabActive = true,
    canControl,
    busy,
    qosByUuid,
    availableRooms,
    currentAlias,
    onBatchAction,
    onBatchTransfer,
    onToggleSpotlight,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onSetRoleParticipants,
}) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
    const [searchText, setSearchText] = useState('');
    const [filterChip, setFilterChip] = useState<FilterChip>('all');
    const [copiedUuid, setCopiedUuid] = useState<string | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const copyTimerRef = useRef<number | null>(null);

    useEffect(() => {
        if (!isTabActive) return;
        let focusTimer: number | null = null;
        const onFocusSearch = () => {
            setExpanded(true);
            if (focusTimer !== null) window.clearTimeout(focusTimer);
            focusTimer = window.setTimeout(() => {
                focusTimer = null;
                searchInputRef.current?.focus();
            }, 40);
        };
        window.addEventListener('ops:focus-participant-search', onFocusSearch);
        return () => {
            window.removeEventListener('ops:focus-participant-search', onFocusSearch);
            if (focusTimer !== null) window.clearTimeout(focusTimer);
        };
    }, [isTabActive]);

    useEffect(
        () => () => {
            if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        },
        []
    );

    const handleCopyUuid = useCallback((uuid: string) => {
        if (navigator.clipboard?.writeText) {
            void navigator.clipboard.writeText(uuid).catch(() => undefined);
        }
        setCopiedUuid(uuid);
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
            setCopiedUuid((prev) => (prev === uuid ? null : prev));
        }, 1600);
    }, []);

    const isAdaptive = Boolean(snapshot && isAdaptiveLayout(snapshot.layout));

    const slotByUuid = useMemo(() => {
        const map = new Map<string, ActiveSlotItem>();
        if (snapshot) {
            for (const item of snapshot.active_slots) {
                map.set(item.uuid, item);
            }
        }
        return map;
    }, [snapshot]);

    const opsMetaById = useMemo(() => {
        const m = new Map<string, OpsParticipant>();
        for (const op of opsParticipants) m.set(op.id, op);
        return m;
    }, [opsParticipants]);

    const connectingRows = useMemo(
        () =>
            opsParticipants.filter(
                (op) =>
                    op.state === 'connecting' &&
                    !participants.some(
                        (p) => p.uuid === op.id || isSameEndpointAlias(p.uri || p.display_name, op.alias)
                    )
            ),
        [opsParticipants, participants]
    );

    const disconnectedRows = useMemo(
        () =>
            opsParticipants.filter(
                (op) =>
                    (op.state === 'disconnected' || op.state === 'failed') &&
                    !participants.some(
                        (p) => p.uuid === op.id || isSameEndpointAlias(p.uri || p.display_name, op.alias)
                    ) &&
                    !connectingRows.some((c) => isSameEndpointAlias(c.alias, op.alias))
            ),
        [connectingRows, opsParticipants, participants]
    );

    const counts = useMemo(() => {
        let muted = 0;
        let poor = 0;
        for (const p of participants) {
            if (p.is_muted === 'YES' || p.is_client_muted) muted++;
            const quality = resolveParticipantQuality(
                qosByUuid[p.uuid],
                opsMetaById.get(p.uuid)?.packetLoss
            );
            if (quality === 'bad' || quality === 'terrible') {
                poor++;
            }
        }
        return {
            all: participants.length + connectingRows.length + disconnectedRows.length,
            connected: participants.length,
            disconnected: disconnectedRows.length,
            muted,
            poor,
        };
    }, [connectingRows.length, disconnectedRows.length, opsMetaById, participants, qosByUuid]);

    const filteredLive = useMemo(() => {
        if (filterChip === 'disconnected') return [];
        const q = searchText.trim().toLowerCase();
        return participants.filter((p) => {
            if (filterChip === 'muted' && p.is_muted !== 'YES' && !p.is_client_muted) return false;
            if (filterChip === 'poor') {
                const quality = resolveParticipantQuality(
                    qosByUuid[p.uuid],
                    opsMetaById.get(p.uuid)?.packetLoss
                );
                if (quality !== 'bad' && quality !== 'terrible') return false;
            }
            if (!q) return true;
            const op = opsMetaById.get(p.uuid);
            return (
                (p.overlay_text || p.display_name || '').toLowerCase().includes(q) ||
                (p.uri || '').toLowerCase().includes(q) ||
                (op?.node || '').toLowerCase().includes(q)
            );
        });
    }, [filterChip, opsMetaById, participants, qosByUuid, searchText]);

    const filteredConnecting = useMemo(() => {
        if (filterChip !== 'all') return [];
        const q = searchText.trim().toLowerCase();
        if (!q) return connectingRows;
        return connectingRows.filter(
            (c) =>
                c.displayName.toLowerCase().includes(q) ||
                c.alias.toLowerCase().includes(q) ||
                (c.node || '').toLowerCase().includes(q)
        );
    }, [connectingRows, filterChip, searchText]);

    const filteredDisconnected = useMemo(() => {
        if (filterChip !== 'all' && filterChip !== 'disconnected') return [];
        const q = searchText.trim().toLowerCase();
        if (!q) return disconnectedRows;
        return disconnectedRows.filter(
            (p) =>
                p.displayName.toLowerCase().includes(q) ||
                p.alias.toLowerCase().includes(q) ||
                (p.failReason || '').toLowerCase().includes(q)
        );
    }, [disconnectedRows, filterChip, searchText]);

    const validSelectedUuids = useMemo(() => {
        if (selectedSet.size === 0) return EMPTY_UUIDS;
        const visibleIds = new Set(filteredLive.map((p) => p.uuid));
        const valid: string[] = [];
        for (const id of selectedSet) {
            if (visibleIds.has(id)) valid.push(id);
        }
        return valid.length > 0 ? valid : EMPTY_UUIDS;
    }, [filteredLive, selectedSet]);

    const filteredLiveRef = useRef(filteredLive);
    useEffect(() => {
        filteredLiveRef.current = filteredLive;
    }, [filteredLive]);

    const waitingCount = useMemo(() => {
        if (embedded) return 0;
        return participants.filter(
            (p) => String(p.service_type ?? '').toLowerCase() === 'waiting_room'
        ).length;
    }, [embedded, participants]);

    const handleToggleSingleRole = useMemo(
        () =>
            onSetRoleParticipants
                ? (uuid: string, nextRole: Role) => onSetRoleParticipants([uuid], nextRole)
                : undefined,
        [onSetRoleParticipants]
    );

    const otherRooms = useMemo(
        () =>
            availableRooms.filter(
                (r) => r.primaryAlias.trim().toLowerCase() !== currentAlias.trim().toLowerCase()
            ),
        [availableRooms, currentAlias]
    );

    const toggleOne = useCallback((uuid: string) => {
        setSelectedSet((prev) => {
            const next = new Set(prev);
            if (next.has(uuid)) next.delete(uuid);
            else next.add(uuid);
            return next;
        });
    }, []);

    const selectAll = useCallback(
        () => setSelectedSet(new Set(filteredLiveRef.current.map((p) => p.uuid))),
        []
    );
    const selectGuests = useCallback(
        () =>
            setSelectedSet(
                new Set(filteredLiveRef.current.filter((p) => p.role !== 'chair').map((p) => p.uuid))
            ),
        []
    );
    const clearSelection = useCallback(() => setSelectedSet(new Set()), []);

    if (participants.length === 0 && connectingRows.length === 0 && disconnectedRows.length === 0) {
        if (!embedded) return null;
        return (
            <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                Chưa có điểm cầu nào trong phòng họp. Bấm <b>Mời (Ctrl+I)</b> hoặc kéo thả điểm cầu từ <b>Danh bạ</b> bên phải vào đây.
            </div>
        );
    }

    const hasSelection = validSelectedUuids.length > 0;
    const allFilteredSelected =
        filteredLive.length > 0 && filteredLive.every((p) => selectedSet.has(p.uuid));
    const isBodyOpen = embedded || expanded;
    const totalColCount = canControl ? 9 : 7;

    const bodyNode = (
        <div style={{ marginTop: embedded ? 0 : 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={styles.filterToolbar}>
                {canControl && (
                    <BatchActionsBar
                        busy={busy}
                        selectedUuids={validSelectedUuids}
                        onSelectGuests={selectGuests}
                        onClearSelection={clearSelection}
                        onBatchAction={onBatchAction}
                        onSetRoleParticipants={onSetRoleParticipants}
                    />
                )}

                {disconnectedRows.length > 0 && onReconnectParticipants && (
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => onReconnectParticipants(disconnectedRows.map((d) => d.id))}
                        className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                        style={{ width: 24, height: 24, padding: 0 }}
                        title="Gọi lại tất cả điểm cầu đã ngắt (F5)"
                        aria-label="Gọi lại tất cả đã ngắt"
                    >
                        <RotateCw size={12} />
                    </button>
                )}

                <div className="ops-search-box" style={styles.searchWrap}>
                    <Search size={11} color="var(--text-dim)" style={{ flexShrink: 0 }} />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input"
                        style={styles.searchInput}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        placeholder="Tìm tên, alias, node... (Ctrl+F)"
                    />
                    {searchText && (
                        <button
                            type="button"
                            className="ops-search-clear"
                            onClick={() => {
                                setSearchText('');
                                searchInputRef.current?.focus();
                            }}
                            title="Xóa từ khóa tìm kiếm"
                            aria-label="Xóa tìm kiếm điểm cầu"
                        >
                            <X size={11} />
                        </button>
                    )}
                </div>

                <div className="ops-segmented" style={{ marginLeft: 'auto' }}>
                    {(
                        [
                            ['all', `Tất cả ${counts.all}`],
                            ['connected', `Kết nối ${counts.connected}`],
                            ['disconnected', `Ngắt ${counts.disconnected}`],
                            ['muted', `Tắt mic ${counts.muted}`],
                            ['poor', `Kém ${counts.poor}`],
                        ] as const
                    ).map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setFilterChip(id)}
                            className={`ops-segmented__btn${
                                filterChip === id ? ' ops-segmented__btn--active' : ''
                            }`}
                            style={{ padding: '2px 6px', fontSize: 10.5 }}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {canControl && hasSelection && (
                <div className="ops-subpanel" style={{ padding: '5px 8px' }}>
                    <TransferBar
                        busy={busy}
                        selectedUuids={validSelectedUuids}
                        otherRooms={otherRooms}
                        onBatchTransfer={onBatchTransfer}
                        onClearSelection={clearSelection}
                    />
                </div>
            )}

            <div className="rmx-table-wrap" style={embedded ? undefined : styles.tableMaxHeight}>
                <table className="rmx-table" aria-label="Bảng điểm cầu trong phòng họp">
                    <thead>
                        <tr>
                            {canControl && (
                                <th style={{ width: 30, textAlign: 'center' }}>
                                    <input
                                        type="checkbox"
                                        disabled={filteredLive.length === 0}
                                        checked={allFilteredSelected}
                                        onChange={() =>
                                            allFilteredSelected ? clearSelection() : selectAll()
                                        }
                                        style={styles.headerCheckbox}
                                        aria-label="Chọn tất cả điểm cầu đang hiển thị"
                                    />
                                </th>
                            )}
                            <th>Tên điểm cầu</th>
                            <th>Thời gian gọi</th>
                            <th>Trạng thái</th>
                            <th>Vai trò</th>
                            <th>Địa chỉ IP / Alias</th>
                            <th>Giao thức</th>
                            <th>Node</th>
                            {canControl && <th style={{ textAlign: 'right' }}>Thao tác</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {filteredLive.map((p) => {
                            const op = opsMetaById.get(p.uuid);
                            return (
                                <ParticipantGroupRow
                                    key={p.uuid}
                                    participant={p}
                                    slotItem={slotByUuid.get(p.uuid)}
                                    isAdaptive={isAdaptive}
                                    isTabActive={isTabActive}
                                    nodeName={op?.node}
                                    packetLoss={op?.packetLoss}
                                    isChecked={selectedSet.has(p.uuid)}
                                    isCopied={copiedUuid === p.uuid}
                                    canControl={canControl}
                                    busy={busy}
                                    qos={qosByUuid[p.uuid]}
                                    onToggleSelect={toggleOne}
                                    onSingleAction={onBatchAction}
                                    onToggleRole={handleToggleSingleRole}
                                    onToggleSpotlight={onToggleSpotlight}
                                    onCopyUuid={handleCopyUuid}
                                />
                            );
                        })}

                        {filteredConnecting.map((c) => (
                            <tr key={c.id}>
                                {canControl && <td />}
                                <td>
                                    <strong style={{ color: 'var(--text-primary)' }}>{c.displayName}</strong>
                                </td>
                                <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                                <td>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, color: 'var(--text-accent)' }}>
                                        <Loader2 size={10} className="ops-spin" /> Đang gọi...
                                    </span>
                                </td>
                                <td style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                                    {c.role === 'chair' ? 'Host' : 'Guest'}
                                </td>
                                <td>
                                    <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                        {c.alias}
                                    </span>
                                </td>
                                <td>
                                    <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                        {c.protocol.toUpperCase()}
                                    </span>
                                </td>
                                <td>{c.node || '—'}</td>
                                {canControl && <td />}
                            </tr>
                        ))}

                        {filteredDisconnected.map((d) => (
                            <tr key={d.id} className="rmx-row--disconnected">
                                {canControl && <td />}
                                <td>
                                    <strong style={{ color: 'var(--text-primary)' }}>{d.displayName}</strong>
                                    {d.failReason && (
                                        <div style={{ fontSize: 10.5, color: 'var(--badge-red-text)' }}>
                                            {d.failReason}
                                        </div>
                                    )}
                                </td>
                                <td className="ops-mono" style={{ color: 'var(--text-dim)' }}>—</td>
                                <td>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--badge-red-text)' }}>
                                        {d.state === 'failed' ? 'Gọi lỗi' : 'Đã ngắt'}
                                    </span>
                                </td>
                                <td style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                                    {d.role === 'chair' ? 'Host' : 'Guest'}
                                </td>
                                <td>
                                    <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                        {d.alias}
                                    </span>
                                </td>
                                <td>
                                    <span className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                                        {d.protocol.toUpperCase()}
                                    </span>
                                </td>
                                <td style={{ color: 'var(--text-secondary)' }}>
                                    {d.node || '—'}
                                </td>
                                {canControl && (
                                    <td>
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 4 }}>
                                            {onReconnectParticipants && (
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => onReconnectParticipants([d.id])}
                                                    className="ops-btn ops-btn--xs"
                                                    title="Gọi lại điểm cầu này"
                                                >
                                                    <RotateCw size={11} /> Gọi lại
                                                </button>
                                            )}
                                            {onRemoveKeptParticipants && (
                                                <button
                                                    type="button"
                                                    onClick={() => onRemoveKeptParticipants([d.id])}
                                                    className="ops-btn ops-btn--xs"
                                                    title="Xóa khỏi danh sách giữ lại"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                )}
                            </tr>
                        ))}

                        {filteredLive.length === 0 &&
                            filteredConnecting.length === 0 &&
                            filteredDisconnected.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={totalColCount}
                                        style={{ textAlign: 'center', padding: '14px 8px', color: 'var(--text-muted)' }}
                                    >
                                        Không có điểm cầu nào khớp bộ lọc hiện tại.
                                    </td>
                                </tr>
                            )}
                    </tbody>
                </table>
            </div>
        </div>
    );

    if (embedded) return bodyNode;

    return (
        <section className="ops-panel" style={{ padding: '10px 14px', marginBottom: 12 }}>
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box">
                        <Users size={14} color="var(--text-accent)" />
                    </div>
                    <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                        Danh sách Điểm cầu &amp; Thao tác nhóm ({participants.length})
                    </strong>
                    {disconnectedRows.length > 0 && (
                        <span className="ops-badge ops-badge--red">
                            {disconnectedRows.length} đã ngắt
                        </span>
                    )}
                    {waitingCount > 0 && (
                        <span className="ops-badge ops-badge--amber">
                            ● {waitingCount} phòng chờ
                        </span>
                    )}
                    {hasSelection && (
                        <span className="ops-badge ops-badge--sky">
                            Đang chọn {validSelectedUuids.length} điểm cầu
                        </span>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="ops-btn ops-btn--sm"
                >
                    {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    {expanded ? 'Thu gọn' : 'Mở bảng điểm cầu'}
                </button>
            </div>
            {isBodyOpen && bodyNode}
        </section>
    );
};

export const ParticipantGroupPanel = memo(ParticipantGroupPanelComponent);

const styles: Record<string, CSSProperties> = {
    filterToolbar: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        flexWrap: 'wrap',
    },
    searchWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '0 7px',
        height: 24,
        borderRadius: 0,
        backgroundColor: 'var(--surface-input)',
        border: '1px solid var(--border-default)',
        flex: '1 1 155px',
        maxWidth: 220,
    },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 11.5,
        outline: 'none',
        width: '100%',
    },
    tableMaxHeight: {
        maxHeight: 380,
        overflowY: 'auto',
    },
    headerCheckbox: {
        width: 13,
        height: 13,
        accentColor: 'var(--accent-primary)',
        cursor: 'pointer',
        verticalAlign: 'middle',
    },
};
