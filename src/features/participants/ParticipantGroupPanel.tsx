import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FC } from 'react';
import { ChevronDown, ChevronUp, Loader2, RotateCw, Search, ShieldCheck, Trash2, Users } from 'lucide-react';
import type { OpsParticipant, Role } from '../../../shared/cluster';
import { isSameEndpointAlias } from '../../../shared/constants';
import type { PexipParticipant } from '../../types/layout';
import type {
    BatchParticipantAction,
    ClusterRoomOverview,
    ParticipantQosSummary,
} from '../../types/pexip';
import { BatchActionsBar } from './BatchActionsBar';
import { ParticipantGroupRow } from './ParticipantGroupRow';
import { TransferBar } from './TransferBar';

type FilterChip = 'all' | 'connected' | 'disconnected' | 'muted' | 'poor';

const EMPTY_OPS_PARTICIPANTS: OpsParticipant[] = [];

interface ParticipantGroupPanelProps {
    embedded?: boolean;
    participants: PexipParticipant[];
    opsParticipants?: OpsParticipant[];
    canControl: boolean;
    busy: boolean;
    qosByUuid: Record<string, ParticipantQosSummary>;
    availableRooms: ClusterRoomOverview[];
    currentAlias: string;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
}

const ParticipantGroupPanelComponent: FC<ParticipantGroupPanelProps> = ({
    embedded = false,
    participants,
    opsParticipants = EMPTY_OPS_PARTICIPANTS,
    canControl,
    busy,
    qosByUuid,
    availableRooms,
    currentAlias,
    onBatchAction,
    onBatchTransfer,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onSetRoleParticipants,
}) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
    const [searchText, setSearchText] = useState('');
    const [filterChip, setFilterChip] = useState<FilterChip>('all');
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    // Lắng nghe phím tắt Ctrl+F để mở bảng và focus ô tìm kiếm điểm cầu
    useEffect(() => {
        const onFocusSearch = () => {
            setExpanded(true);
            window.setTimeout(() => searchInputRef.current?.focus(), 40);
        };
        window.addEventListener('ops:focus-participant-search', onFocusSearch);
        return () => window.removeEventListener('ops:focus-participant-search', onFocusSearch);
    }, []);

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
            const qos = qosByUuid[p.uuid];
            const op = opsMetaById.get(p.uuid);
            if (
                (qos && (qos.quality === 'bad' || qos.quality === 'terrible')) ||
                (op && op.packetLoss >= 3)
            ) {
                poor++;
            }
        }
        return {
            all: participants.length + disconnectedRows.length,
            connected: participants.length,
            disconnected: disconnectedRows.length,
            muted,
            poor,
        };
    }, [disconnectedRows.length, opsMetaById, participants, qosByUuid]);

    const filteredLive = useMemo(() => {
        if (filterChip === 'disconnected') return [];
        const q = searchText.trim().toLowerCase();
        return participants.filter((p) => {
            if (filterChip === 'muted' && p.is_muted !== 'YES' && !p.is_client_muted) return false;
            if (filterChip === 'poor') {
                const qos = qosByUuid[p.uuid];
                const op = opsMetaById.get(p.uuid);
                const isPoor =
                    (qos && (qos.quality === 'bad' || qos.quality === 'terrible')) ||
                    (op && op.packetLoss >= 3);
                if (!isPoor) return false;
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
        if (selectedSet.size === 0) return [];
        const present = new Set(participants.map((p) => p.uuid));
        const valid: string[] = [];
        for (const id of selectedSet) {
            if (present.has(id)) valid.push(id);
        }
        return valid;
    }, [participants, selectedSet]);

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
        () => setSelectedSet(new Set(filteredLive.map((p) => p.uuid))),
        [filteredLive]
    );
    const selectGuests = useCallback(
        () =>
            setSelectedSet(new Set(filteredLive.filter((p) => p.role !== 'chair').map((p) => p.uuid))),
        [filteredLive]
    );
    const clearSelection = useCallback(() => setSelectedSet(new Set()), []);

    if (participants.length === 0 && connectingRows.length === 0 && disconnectedRows.length === 0) {
        if (!embedded) return null;
        return (
            <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                Chưa có điểm cầu nào trong phòng họp. Bấm <b>Mời (Ctrl+I)</b> hoặc chọn từ <b>Danh bạ</b> bên phải.
            </div>
        );
    }

    const hasSelection = validSelectedUuids.length > 0;
    const isBodyOpen = embedded || expanded;

    const bodyNode = (
        <div style={{ marginTop: embedded ? 0 : 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    {/* Thanh tìm kiếm Ctrl+F & 5 chip lọc giống pexip-ops-console */}
                    <div style={styles.filterToolbar}>
                        <div className="ops-search-box" style={styles.searchWrap}>
                            <Search size={12} color="var(--text-dim)" />
                            <input
                                ref={searchInputRef}
                                className="ops-bare-input"
                                style={styles.searchInput}
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                                placeholder="Tìm tên, alias, node... (Ctrl+F)"
                            />
                        </div>
                        <div className="ops-segmented">
                            {(
                                [
                                    ['all', `Tất cả ${counts.all}`],
                                    ['connected', `Kết nối ${counts.connected}`],
                                    ['disconnected', `Đã ngắt ${counts.disconnected}`],
                                    ['muted', `Tắt tiếng ${counts.muted}`],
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
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                        {canControl && !hasSelection && filteredLive.length > 0 && (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
                                <button type="button" onClick={selectAll} className="ops-btn ops-btn--xs">
                                    Chọn tất cả
                                </button>
                                <button type="button" onClick={selectGuests} className="ops-btn ops-btn--xs">
                                    Chọn Guest
                                </button>
                            </div>
                        )}
                        {disconnectedRows.length > 0 && onReconnectParticipants && (
                            <button
                                type="button"
                                disabled={busy}
                                onClick={() => onReconnectParticipants(disconnectedRows.map((d) => d.id))}
                                className="ops-btn ops-btn--xs ops-btn--emerald-soft"
                                title="Gọi lại tất cả điểm cầu đã ngắt (F5)"
                            >
                                <RotateCw size={11} /> Gọi lại tất cả đã ngắt
                            </button>
                        )}
                    </div>

                    {canControl && hasSelection && (
                        <div
                            className="ops-subpanel"
                            style={{ padding: 9, display: 'flex', flexDirection: 'column', gap: 8 }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <BatchActionsBar
                                    busy={busy}
                                    selectedUuids={validSelectedUuids}
                                    onSelectAll={selectAll}
                                    onSelectGuests={selectGuests}
                                    onClearSelection={clearSelection}
                                    onBatchAction={onBatchAction}
                                />
                                {onSetRoleParticipants && validSelectedUuids.length > 0 && (
                                    <div style={{ display: 'inline-flex', gap: 5 }}>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => onSetRoleParticipants(validSelectedUuids, 'chair')}
                                            className="ops-btn ops-btn--xs ops-btn--amber"
                                            title="Nâng nhóm đã chọn lên Host"
                                        >
                                            <ShieldCheck size={11} /> → Host
                                        </button>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => onSetRoleParticipants(validSelectedUuids, 'guest')}
                                            className="ops-btn ops-btn--xs"
                                            title="Chuyển nhóm đã chọn thành Guest"
                                        >
                                            → Guest
                                        </button>
                                    </div>
                                )}
                            </div>
                            <TransferBar
                                busy={busy}
                                selectedUuids={validSelectedUuids}
                                otherRooms={otherRooms}
                                onBatchTransfer={onBatchTransfer}
                                onClearSelection={clearSelection}
                            />
                        </div>
                    )}

                    <div style={embedded ? styles.listScrollEmbedded : styles.listScroll}>
                        {filteredLive.map((p) => {
                            const op = opsMetaById.get(p.uuid);
                            return (
                                <ParticipantGroupRow
                                    key={p.uuid}
                                    participant={p}
                                    nodeName={op?.node}
                                    isChecked={selectedSet.has(p.uuid)}
                                    canControl={canControl}
                                    busy={busy}
                                    qos={qosByUuid[p.uuid]}
                                    onToggleSelect={toggleOne}
                                    onSingleAction={onBatchAction}
                                    onToggleRole={handleToggleSingleRole}
                                />
                            );
                        })}

                        {connectingRows.map((c) => (
                            <div key={c.id} className="ops-row-card" style={styles.connectingRow}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <span className="ops-badge ops-badge--sky">
                                            <Loader2 size={10} className="ops-spin" /> ĐANG GỌI...
                                        </span>
                                        <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                            {c.displayName}
                                        </strong>
                                        <span className="ops-badge">{c.protocol.toUpperCase()}</span>
                                    </div>
                                    <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 2 }}>
                                        {c.alias}
                                    </div>
                                </div>
                            </div>
                        ))}

                        {filteredDisconnected.map((d) => (
                            <div key={d.id} className="ops-row-card" style={styles.disconnectedRow}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <span className="ops-badge ops-badge--red">
                                            {d.state === 'failed' ? 'GỌI LỖI' : 'ĐÃ NGẮT'}
                                        </span>
                                        <strong style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                                            {d.displayName}
                                        </strong>
                                        <span className="ops-badge">{d.protocol.toUpperCase()}</span>
                                        {d.node && <span className="ops-badge ops-badge--sky">{d.node}</span>}
                                        {d.failReason && (
                                            <span style={{ fontSize: 11.5, color: 'var(--badge-red-text)' }}>
                                                · {d.failReason}
                                            </span>
                                        )}
                                    </div>
                                    <div className="ops-mono" style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 2 }}>
                                        {d.alias}
                                    </div>
                                </div>
                                {canControl && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                        {onReconnectParticipants && (
                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => onReconnectParticipants([d.id])}
                                                className="ops-btn ops-btn--xs ops-btn--success"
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
                                )}
                            </div>
                        ))}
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
                            {disconnectedRows.length} đã ngắt (chờ gọi lại)
                        </span>
                    )}
                    {waitingCount > 0 && (
                        <span className="ops-badge ops-badge--amber">
                            ● {waitingCount} điểm cầu đang ở phòng chờ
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
        gap: 8,
        flexWrap: 'wrap',
    },
    searchWrap: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '0 9px',
        height: 30,
        borderRadius: 8,
        backgroundColor: 'var(--surface-input)',
        border: '1px solid var(--border-default)',
        flex: '1 1 200px',
        maxWidth: 300,
    },
    searchInput: {
        border: 'none',
        background: 'transparent',
        color: 'var(--text-primary)',
        fontSize: 12,
        outline: 'none',
        width: '100%',
    },
    listScroll: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        maxHeight: 360,
        overflowY: 'auto',
        paddingRight: 2,
    },
    listScrollEmbedded: {
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
    },
    connectingRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        padding: '8px 10px',
        borderRadius: 9,
        backgroundColor: 'var(--surface-card)',
        border: '1px dashed var(--badge-sky-border)',
    },
    disconnectedRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 10,
        flexWrap: 'wrap',
        padding: '8px 10px',
        borderRadius: 9,
        backgroundColor: 'var(--surface-card)',
        border: '1px dashed var(--badge-red-border)',
        opacity: 0.9,
    },
};
