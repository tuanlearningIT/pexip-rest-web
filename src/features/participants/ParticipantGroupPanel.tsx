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
import { createPortal } from 'react-dom';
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
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { buildAliasIndex, matchesAliasIndex } from '@contracts/constants';
import { Z_INDEX } from '@/styles/zIndex';
import type { ActiveSlotItem, PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    BatchParticipantAction,
    BatchProgressState,
    ClusterRoomOverview,
    ParticipantQosSummary,
    QuickSelectMode,
} from '@/types/pexip';
import { isAdaptiveLayout } from '@/utils/layout';
import { BatchActionsBar } from './BatchActionsBar';
import { ParticipantGroupRow } from './ParticipantGroupRow';
import { resolveParticipantQuality } from './participantQuality';
import { TransferBar } from './TransferBar';

type FilterChip = 'all' | 'connected' | 'disconnected' | 'muted' | 'poor' | 'selected';

type VirtualTableRow =
    | { kind: 'live'; key: string; participant: PexipParticipant }
    | { kind: 'connecting'; key: string; row: OpsParticipant }
    | { kind: 'disconnected'; key: string; row: OpsParticipant };

const EMPTY_OPS_PARTICIPANTS: OpsParticipant[] = [];
const EMPTY_OPTIMISTIC_DIALING: readonly DialTarget[] = [];
const EMPTY_UUIDS: string[] = [];
const VIRTUAL_THRESHOLD = 50;
const VIRTUAL_ROW_HEIGHT = 31;
const VIRTUAL_OVERSCAN = 10;

interface ParticipantGroupPanelProps {
    embedded?: boolean;
    participants: PexipParticipant[];
    opsParticipants?: OpsParticipant[];
    optimisticDialing?: readonly DialTarget[];
    snapshot?: RoomSlotsSnapshot | null;
    isTabActive?: boolean;
    canControl: boolean;
    busy: boolean;
    batchProgress?: BatchProgressState | null;
    qosByUuid: Record<string, ParticipantQosSummary>;
    availableRooms: ClusterRoomOverview[];
    currentAlias: string;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onQuickPinSlot?: (uuid: string, targetSlotIndex: number) => void;
    onCancelDialing?: (alias: string) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
}

const ParticipantGroupPanelComponent: FC<ParticipantGroupPanelProps> = ({
    embedded = false,
    participants,
    opsParticipants = EMPTY_OPS_PARTICIPANTS,
    optimisticDialing = EMPTY_OPTIMISTIC_DIALING,
    snapshot = null,
    isTabActive = true,
    canControl,
    busy,
    batchProgress = null,
    qosByUuid,
    availableRooms,
    currentAlias,
    onBatchAction,
    onBatchTransfer,
    onToggleSpotlight,
    onQuickPinSlot,
    onCancelDialing,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onSetRoleParticipants,
}) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
    const [pinMenu, setPinMenu] = useState<{
        room: string;
        uuid: string;
        label: string;
        left: number;
        top: number;
    } | null>(null);
    const pinMenuRef = useRef<HTMLDivElement | null>(null);
    const activePinMenu = pinMenu && pinMenu.room === currentAlias ? pinMenu : null;

    useEffect(() => {
        if (!activePinMenu) return;
        const close = () => setPinMenu(null);
        const onMouseDown = (e: MouseEvent) => {
            if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) {
                return;
            }
            close();
        };
        const onScroll = (e: Event) => {
            if (pinMenuRef.current && e.target instanceof Node && pinMenuRef.current.contains(e.target)) {
                return;
            }
            close();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', close);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('scroll', onScroll, true);
            window.removeEventListener('resize', close);
            window.removeEventListener('keydown', onKey);
        };
    }, [activePinMenu]);

    const handleOpenPinMenu = useCallback(
        (uuid: string, label: string, rect: DOMRect) => {
            setPinMenu({
                room: currentAlias,
                uuid,
                label,
                left: Math.max(8, rect.left - 90),
                top: rect.bottom + 4,
            });
        },
        [currentAlias]
    );
    const [searchText, setSearchText] = useState('');
    const [filterChip, setFilterChip] = useState<FilterChip>('all');
    const [copiedUuid, setCopiedUuid] = useState<string | null>(null);
    const [scrollTop, setScrollTop] = useState(0);
    const [viewportHeight, setViewportHeight] = useState(380);

    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const headerCheckboxRef = useRef<HTMLInputElement | null>(null);
    const tableWrapRef = useRef<HTMLDivElement | null>(null);
    const scrollRafRef = useRef<number | null>(null);
    const lastClickedUuidRef = useRef<string | null>(null);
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
            if (scrollRafRef.current !== null) window.cancelAnimationFrame(scrollRafRef.current);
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

    const liveParticipantLookup = useMemo(() => {
        const ids = new Set<string>();
        const aliases: string[] = [];
        for (const p of participants) {
            ids.add(p.uuid);
            const raw = p.uri || p.display_name;
            if (raw) aliases.push(raw);
        }
        return { ids, aliasIndex: buildAliasIndex(aliases) };
    }, [participants]);

    const connectingRows = useMemo(() => {
        const backendConnecting = opsParticipants.filter(
            (op) =>
                op.state === 'connecting' &&
                !liveParticipantLookup.ids.has(op.id) &&
                !matchesAliasIndex(op.alias, liveParticipantLookup.aliasIndex)
        );
        if (optimisticDialing.length === 0) return backendConnecting;
        const existingIndex = buildAliasIndex(backendConnecting.map((c) => c.alias));
        const seenOptKeys = new Set<string>();
        const extra: OpsParticipant[] = [];
        for (const t of optimisticDialing) {
            const normKey = t.alias.trim().toLowerCase();
            if (
                !normKey ||
                seenOptKeys.has(normKey) ||
                matchesAliasIndex(t.alias, liveParticipantLookup.aliasIndex) ||
                matchesAliasIndex(t.alias, existingIndex)
            ) {
                continue;
            }
            seenOptKeys.add(normKey);
            extra.push({
                id: `opt:${t.alias}`,
                conferenceId: currentAlias,
                alias: t.alias,
                displayName: t.displayName || t.alias,
                protocol: t.protocol || 'sip',
                role: t.role === 'chair' ? 'chair' : 'guest',
                state: 'connecting',
                direction: 'out',
                audioMuted: false,
                videoMuted: false,
                presenting: false,
                isStreaming: false,
                connectTime: 0,
                rxBitrate: 0,
                txBitrate: 0,
                packetLoss: 0,
                vendor: '',
                node: '',
            });
        }
        return extra.length > 0 ? [...backendConnecting, ...extra] : backendConnecting;
    }, [currentAlias, liveParticipantLookup, opsParticipants, optimisticDialing]);

    const disconnectedRows = useMemo(() => {
        const connectingAliasIndex = buildAliasIndex(connectingRows.map((c) => c.alias));
        const seenAliases = new Set<string>();
        const out: OpsParticipant[] = [];
        for (const op of opsParticipants) {
            if (
                (op.state !== 'disconnected' && op.state !== 'failed') ||
                liveParticipantLookup.ids.has(op.id) ||
                matchesAliasIndex(op.alias, liveParticipantLookup.aliasIndex) ||
                matchesAliasIndex(op.alias, connectingAliasIndex)
            ) {
                continue;
            }
            const norm = op.alias.trim().toLowerCase();
            if (norm && seenAliases.has(norm)) continue;
            if (norm) seenAliases.add(norm);
            out.push(op);
        }
        return out;
    }, [connectingRows, liveParticipantLookup, opsParticipants]);

    const counts = useMemo(() => {
        let muted = 0;
        let poor = 0;
        let selected = 0;
        for (const p of participants) {
            if (p.is_muted === 'YES' || p.is_client_muted) muted++;
            if (selectedSet.has(p.uuid)) selected++;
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
            selected,
        };
    }, [connectingRows.length, disconnectedRows.length, opsMetaById, participants, qosByUuid, selectedSet]);

    const filteredLive = useMemo(() => {
        if (filterChip === 'disconnected') return [];
        const q = searchText.trim().toLowerCase();
        return participants.filter((p) => {
            if (filterChip === 'selected' && !selectedSet.has(p.uuid)) return false;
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
    }, [filterChip, opsMetaById, participants, qosByUuid, searchText, selectedSet]);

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

    const quickStats = useMemo(() => {
        let guests = 0;
        let hosts = 0;
        let unmuted = 0;
        let poor = 0;
        let raisedHand = 0;
        for (const p of filteredLive) {
            if (p.role === 'chair') hosts++;
            else guests++;
            if (p.is_muted !== 'YES' && !p.is_client_muted) unmuted++;
            const quality = resolveParticipantQuality(
                qosByUuid[p.uuid],
                opsMetaById.get(p.uuid)?.packetLoss
            );
            if (quality === 'bad' || quality === 'terrible') poor++;
            if ((p.buzz_time ?? 0) > 0 || Boolean(slotByUuid.get(p.uuid)?.hand_raised)) {
                raisedHand++;
            }
        }
        return {
            filteredCount: filteredLive.length,
            guests,
            hosts,
            unmuted,
            poor,
            raisedHand,
        };
    }, [filteredLive, opsMetaById, qosByUuid, slotByUuid]);

    const validSelectedUuids = useMemo(() => {
        if (selectedSet.size === 0) return EMPTY_UUIDS;
        const visibleIds = new Set(filteredLive.map((p) => p.uuid));
        const valid: string[] = [];
        for (const id of selectedSet) {
            if (visibleIds.has(id)) valid.push(id);
        }
        return valid.length > 0 ? valid : EMPTY_UUIDS;
    }, [filteredLive, selectedSet]);

    const tableRows = useMemo<VirtualTableRow[]>(() => {
        const list: VirtualTableRow[] = [];
        for (const p of filteredLive) {
            list.push({ kind: 'live', key: p.uuid, participant: p });
        }
        for (const c of filteredConnecting) {
            list.push({ kind: 'connecting', key: c.id, row: c });
        }
        for (const d of filteredDisconnected) {
            list.push({ kind: 'disconnected', key: d.id, row: d });
        }
        return list;
    }, [filteredConnecting, filteredDisconnected, filteredLive]);

    const quickContextRef = useRef({
        filteredLive,
        opsMetaById,
        qosByUuid,
        slotByUuid,
    });
    useEffect(() => {
        quickContextRef.current = {
            filteredLive,
            opsMetaById,
            qosByUuid,
            slotByUuid,
        };
    }, [filteredLive, opsMetaById, qosByUuid, slotByUuid]);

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

    const toggleOne = useCallback((uuid: string, shiftKey = false) => {
        const liveList = quickContextRef.current.filteredLive;
        const lastUuid = lastClickedUuidRef.current;
        lastClickedUuidRef.current = uuid;

        setSelectedSet((prev) => {
            const next = new Set(prev);
            if (shiftKey && lastUuid && lastUuid !== uuid) {
                const fromIdx = liveList.findIndex((p) => p.uuid === lastUuid);
                const toIdx = liveList.findIndex((p) => p.uuid === uuid);
                if (fromIdx !== -1 && toIdx !== -1) {
                    const start = Math.min(fromIdx, toIdx);
                    const end = Math.max(fromIdx, toIdx);
                    const targetChecked = !prev.has(uuid);
                    for (let i = start; i <= end; i++) {
                        const id = liveList[i].uuid;
                        if (targetChecked) next.add(id);
                        else next.delete(id);
                    }
                    return next;
                }
            }
            if (next.has(uuid)) next.delete(uuid);
            else next.add(uuid);
            return next;
        });
    }, []);

    const selectAll = useCallback(
        () => setSelectedSet(new Set(quickContextRef.current.filteredLive.map((p) => p.uuid))),
        []
    );

    const handleQuickSelect = useCallback((mode: QuickSelectMode) => {
        const {
            filteredLive: liveList,
            opsMetaById: opsMap,
            qosByUuid: qosMap,
            slotByUuid: slotMap,
        } = quickContextRef.current;

        if (mode === 'invert') {
            setSelectedSet((prev) => {
                const next = new Set(prev);
                for (const p of liveList) {
                    if (next.has(p.uuid)) next.delete(p.uuid);
                    else next.add(p.uuid);
                }
                return next;
            });
            return;
        }

        const picked = new Set<string>();
        for (const p of liveList) {
            if (mode === 'all') {
                picked.add(p.uuid);
            } else if (mode === 'guests' && p.role !== 'chair') {
                picked.add(p.uuid);
            } else if (mode === 'hosts' && p.role === 'chair') {
                picked.add(p.uuid);
            } else if (mode === 'unmuted' && p.is_muted !== 'YES' && !p.is_client_muted) {
                picked.add(p.uuid);
            } else if (mode === 'poor') {
                const q = resolveParticipantQuality(qosMap[p.uuid], opsMap.get(p.uuid)?.packetLoss);
                if (q === 'bad' || q === 'terrible') picked.add(p.uuid);
            } else if (
                mode === 'raised_hand' &&
                ((p.buzz_time ?? 0) > 0 || Boolean(slotMap.get(p.uuid)?.hand_raised))
            ) {
                picked.add(p.uuid);
            }
        }
        setSelectedSet(picked);
    }, []);

    const clearSelection = useCallback(() => {
        lastClickedUuidRef.current = null;
        setSelectedSet(new Set());
        setFilterChip((prev) => (prev === 'selected' ? 'all' : prev));
    }, []);

    const hasSelection = validSelectedUuids.length > 0;
    const allFilteredSelected =
        filteredLive.length > 0 && filteredLive.every((p) => selectedSet.has(p.uuid));

    useEffect(() => {
        if (headerCheckboxRef.current) {
            headerCheckboxRef.current.indeterminate = hasSelection && !allFilteredSelected;
        }
    }, [allFilteredSelected, hasSelection]);

    useEffect(() => {
        if (!isTabActive || !hasSelection) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;
            if (document.querySelector('.ops-modal-overlay, .ops-popover')) return;
            const activeTag = document.activeElement?.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
                return;
            }
            clearSelection();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [clearSelection, hasSelection, isTabActive]);

    const isBodyOpen = embedded || expanded;
    const isVirtualized = isBodyOpen && tableRows.length > VIRTUAL_THRESHOLD;

    useEffect(() => {
        const el = tableWrapRef.current;
        if (!el || !isVirtualized || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver((entries) => {
            const h = entries[0]?.contentRect.height;
            if (typeof h === 'number' && h > 0) {
                const rounded = Math.round(h);
                setViewportHeight((prev) => (Math.abs(prev - rounded) >= 2 ? rounded : prev));
            }
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [isVirtualized]);

    useEffect(() => {
        if (tableWrapRef.current) {
            tableWrapRef.current.scrollTop = 0;
        }
        queueMicrotask(() => setScrollTop(0));
    }, [filterChip, searchText]);

    const handleTableScroll = useCallback(() => {
        if (scrollRafRef.current !== null) return;
        scrollRafRef.current = window.requestAnimationFrame(() => {
            scrollRafRef.current = null;
            setScrollTop(tableWrapRef.current?.scrollTop ?? 0);
        });
    }, []);

    const { visibleRows, topSpacerHeight, bottomSpacerHeight } = useMemo(() => {
        if (!isVirtualized) {
            return {
                visibleRows: tableRows,
                topSpacerHeight: 0,
                bottomSpacerHeight: 0,
            };
        }
        const total = tableRows.length;
        const totalHeight = total * VIRTUAL_ROW_HEIGHT;
        const maxScrollTop = Math.max(0, totalHeight - viewportHeight);
        const effectiveTop = Math.min(scrollTop, maxScrollTop);

        let start = Math.max(0, Math.floor(effectiveTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
        // Giữ nguyên tính chẵn/lẻ cho :nth-child(even) khi chèn 1 dòng đệm phía trên
        if (start > 0 && start % 2 === 0) start -= 1;
        const end = Math.min(
            total,
            Math.ceil((effectiveTop + viewportHeight) / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN
        );
        return {
            visibleRows: tableRows.slice(start, end),
            topSpacerHeight: start * VIRTUAL_ROW_HEIGHT,
            bottomSpacerHeight: Math.max(0, (total - end) * VIRTUAL_ROW_HEIGHT),
        };
    }, [isVirtualized, scrollTop, tableRows, viewportHeight]);

    if (participants.length === 0 && connectingRows.length === 0 && disconnectedRows.length === 0) {
        if (!embedded) return null;
        return (
            <div style={{ padding: '18px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                Chưa có điểm cầu nào trong phòng họp. Bấm <b>Mời (Ctrl+I)</b> hoặc kéo thả điểm cầu từ <b>Danh bạ</b> bên phải vào đây.
            </div>
        );
    }

    const totalColCount = canControl ? 10 : 8;
    const totalSlots = snapshot?.total_slots ?? 0;
    const canDragToSlot = Boolean(canControl && !isAdaptive && onQuickPinSlot);
    const progressPct = batchProgress
        ? Math.min(100, Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100))
        : 0;

    const filterButtons: Array<[FilterChip, string]> = [
        ['all', `Tất cả ${counts.all}`],
        ['connected', `Kết nối ${counts.connected}`],
        ['disconnected', `Ngắt ${counts.disconnected}`],
        ['muted', `Tắt mic ${counts.muted}`],
        ['poor', `Kém ${counts.poor}`],
    ];
    if (counts.selected > 0 || filterChip === 'selected') {
        filterButtons.push(['selected', `Đã chọn ${counts.selected}`]);
    }

    const bodyNode = (
        <div style={{ marginTop: embedded ? 0 : 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={styles.filterToolbar}>
                {canControl && (
                    <BatchActionsBar
                        busy={busy}
                        selectedUuids={validSelectedUuids}
                        filteredCount={quickStats.filteredCount}
                        guestCount={quickStats.guests}
                        hostCount={quickStats.hosts}
                        unmutedCount={quickStats.unmuted}
                        poorCount={quickStats.poor}
                        raisedHandCount={quickStats.raisedHand}
                        onQuickSelect={handleQuickSelect}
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
                    {filterButtons.map(([id, label]) => (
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

            {batchProgress && (
                <div style={styles.progressWrap} role="status" aria-live="polite">
                    <div style={styles.progressHead}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <Loader2 size={11} className="ops-spin" color="var(--text-accent)" />
                            <strong>{batchProgress.label}:</strong>
                            <span className="ops-tabular">
                                {batchProgress.completed}/{batchProgress.total} điểm cầu
                            </span>
                            {batchProgress.failed > 0 && (
                                <span style={{ color: 'var(--badge-red-text)' }}>
                                    ({batchProgress.failed} lỗi)
                                </span>
                            )}
                        </span>
                        <span className="ops-mono ops-tabular" style={{ fontWeight: 700 }}>
                            {progressPct}%
                        </span>
                    </div>
                    <div style={styles.progressTrack}>
                        <div style={{ ...styles.progressFill, width: `${progressPct}%` }} />
                    </div>
                </div>
            )}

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

            <div
                ref={tableWrapRef}
                onScroll={isVirtualized ? handleTableScroll : undefined}
                className="rmx-table-wrap"
                style={embedded ? styles.embeddedTableWrap : styles.tableMaxHeight}
            >
                <table className="rmx-table" aria-label="Bảng điểm cầu trong phòng họp">
                    <thead>
                        <tr>
                            {canControl && (
                                <th style={{ width: 30, textAlign: 'center' }}>
                                    <input
                                        ref={headerCheckboxRef}
                                        type="checkbox"
                                        disabled={filteredLive.length === 0}
                                        checked={allFilteredSelected}
                                        onChange={() =>
                                            allFilteredSelected ? clearSelection() : selectAll()
                                        }
                                        style={styles.headerCheckbox}
                                        title="Chọn / bỏ chọn tất cả đang hiển thị (giữ Shift khi tick để chọn theo dải)"
                                        aria-label="Chọn tất cả điểm cầu đang hiển thị"
                                    />
                                </th>
                            )}
                            <th>Tên điểm cầu</th>
                            <th className="ops-col-hide-sm">Thời gian gọi</th>
                            <th>Trạng thái</th>
                            <th className="ops-col-hide-sm">Vai trò</th>
                            <th className="ops-col-hide-md">Địa chỉ IP / Alias</th>
                            <th className="ops-col-hide-md">Giao thức</th>
                            <th className="ops-col-hide-md">Node</th>
                            <th style={{ width: 42, textAlign: 'center' }}>Ô</th>
                            {canControl && <th style={{ textAlign: 'right' }}>Thao tác</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {topSpacerHeight > 0 && (
                            <tr aria-hidden="true" style={{ height: topSpacerHeight }}>
                                <td colSpan={totalColCount} style={styles.spacerCell} />
                            </tr>
                        )}

                        {visibleRows.map((item) => {
                            if (item.kind === 'live') {
                                const p = item.participant;
                                const op = opsMetaById.get(p.uuid);
                                return (
                                    <ParticipantGroupRow
                                        key={item.key}
                                        participant={p}
                                        slotItem={slotByUuid.get(p.uuid)}
                                        totalSlots={totalSlots}
                                        isAdaptive={isAdaptive}
                                        isTabActive={isTabActive}
                                        nodeName={op?.node}
                                        packetLoss={op?.packetLoss}
                                        isChecked={selectedSet.has(p.uuid)}
                                        isCopied={copiedUuid === p.uuid}
                                        canControl={canControl}
                                        canDragToSlot={canDragToSlot}
                                        busy={busy}
                                        qos={qosByUuid[p.uuid]}
                                        onToggleSelect={toggleOne}
                                        onSingleAction={onBatchAction}
                                        onToggleRole={handleToggleSingleRole}
                                        onToggleSpotlight={onToggleSpotlight}
                                        onOpenPinMenu={onQuickPinSlot ? handleOpenPinMenu : undefined}
                                        onCopyUuid={handleCopyUuid}
                                    />
                                );
                            }

                            if (item.kind === 'connecting') {
                                const c = item.row;
                                return (
                                    <tr key={item.key} style={styles.fixedRow}>
                                        {canControl && <td />}
                                        <td>
                                            <strong style={{ color: 'var(--text-primary)' }}>
                                                {c.displayName}
                                            </strong>
                                        </td>
                                        <td className="ops-mono ops-col-hide-sm" style={{ color: 'var(--text-dim)' }}>
                                            —
                                        </td>
                                        <td>
                                            <span
                                                style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: 4,
                                                    fontSize: 11,
                                                    fontWeight: 600,
                                                    color: 'var(--text-accent)',
                                                }}
                                            >
                                                <Loader2 size={10} className="ops-spin" /> Đang gọi...
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-sm" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                                            {c.role === 'chair' ? 'Host' : 'Guest'}
                                        </td>
                                        <td className="ops-col-hide-md">
                                            <span
                                                className="ops-mono"
                                                style={{ fontSize: 10.5, color: 'var(--text-muted)' }}
                                            >
                                                {c.alias}
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-md">
                                            <span
                                                className="ops-mono"
                                                style={{ fontSize: 10.5, color: 'var(--text-muted)' }}
                                            >
                                                {c.protocol.toUpperCase()}
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-md">{c.node || '—'}</td>
                                        <td style={{ textAlign: 'center', color: 'var(--text-dim)' }}>—</td>
                                        {canControl && (
                                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                                {onCancelDialing && (
                                                    <button
                                                        type="button"
                                                        className="ops-btn ops-btn--xs ops-btn--red-soft"
                                                        style={{ height: 22, padding: '0 7px' }}
                                                        title="Hủy cuộc gọi đang thực hiện"
                                                        onClick={() => onCancelDialing(c.alias)}
                                                    >
                                                        <X size={10} /> Hủy
                                                    </button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                );
                            }

                            const d = item.row;
                            return (
                                <tr
                                    key={item.key}
                                    className="rmx-row--disconnected"
                                    style={styles.fixedRow}
                                >
                                    {canControl && <td />}
                                    <td>
                                        <div style={styles.disconnectedNameWrap}>
                                            <strong style={{ color: 'var(--text-primary)' }}>
                                                {d.displayName}
                                            </strong>
                                            {d.failReason && (
                                                <span
                                                    style={styles.failReasonText}
                                                    title={d.failReason}
                                                >
                                                    ({d.failReason})
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="ops-mono ops-col-hide-sm" style={{ color: 'var(--text-dim)' }}>
                                        —
                                    </td>
                                    <td>
                                        <span
                                            style={{
                                                fontSize: 11,
                                                fontWeight: 600,
                                                color: 'var(--badge-red-text)',
                                            }}
                                        >
                                            {d.state === 'failed' ? 'Gọi lỗi' : 'Đã ngắt'}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-sm" style={{ color: 'var(--text-muted)', fontSize: 11 }}>
                                        {d.role === 'chair' ? 'Host' : 'Guest'}
                                    </td>
                                    <td className="ops-col-hide-md">
                                        <span
                                            className="ops-mono"
                                            style={{ fontSize: 10.5, color: 'var(--text-muted)' }}
                                        >
                                            {d.alias}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-md">
                                        <span
                                            className="ops-mono"
                                            style={{ fontSize: 10.5, color: 'var(--text-muted)' }}
                                        >
                                            {d.protocol.toUpperCase()}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-md" style={{ color: 'var(--text-secondary)' }}>{d.node || '—'}</td>
                                    <td style={{ textAlign: 'center', color: 'var(--text-dim)' }}>—</td>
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
                            );
                        })}

                        {bottomSpacerHeight > 0 && (
                            <tr aria-hidden="true" style={{ height: bottomSpacerHeight }}>
                                <td colSpan={totalColCount} style={styles.spacerCell} />
                            </tr>
                        )}

                        {tableRows.length === 0 && (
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

            {activePinMenu &&
                totalSlots > 0 &&
                onQuickPinSlot &&
                createPortal(
                    <div
                        ref={pinMenuRef}
                        className="ops-panel ops-popover"
                        style={{
                            position: 'fixed',
                            left: Math.max(
                                8,
                                Math.min(
                                    activePinMenu.left,
                                    window.innerWidth /
                                        (Number.parseFloat(
                                            document.documentElement.style.getPropertyValue('--ui-zoom')
                                        ) || 1) -
                                        210
                                )
                            ),
                            top: Math.max(
                                8,
                                Math.min(
                                    activePinMenu.top,
                                    window.innerHeight /
                                        (Number.parseFloat(
                                            document.documentElement.style.getPropertyValue('--ui-zoom')
                                        ) || 1) -
                                        230
                                )
                            ),
                            width: 200,
                            maxHeight: 220,
                            overflowY: 'auto',
                            padding: 8,
                            zIndex: Z_INDEX.popover,
                            boxShadow: 'var(--shadow-popover)',
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                    >
                        <div
                            style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                color: 'var(--text-secondary)',
                                marginBottom: 6,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                            }}
                        >
                            Ghim {activePinMenu.label} vào ô:
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
                            {Array.from({ length: totalSlots }, (_, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    className={`ops-btn ops-btn--xs${idx < (snapshot?.main_slot_count ?? 1) ? ' ops-btn--sky-soft' : ''}`}
                                    style={{ justifyContent: 'center', fontWeight: 700 }}
                                    onClick={() => {
                                        onQuickPinSlot(activePinMenu.uuid, idx);
                                        setPinMenu(null);
                                    }}
                                >
                                    #{idx + 1}
                                </button>
                            ))}
                        </div>
                    </div>,
                    document.body
                )}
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
    progressWrap: {
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        padding: '5px 8px',
        backgroundColor: 'var(--badge-sky-bg)',
        border: '1px solid var(--badge-sky-border)',
    },
    progressHead: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: 11,
        color: 'var(--badge-sky-text)',
    },
    progressTrack: {
        height: 4,
        width: '100%',
        backgroundColor: 'var(--surface-panel)',
        overflow: 'hidden',
    },
    progressFill: {
        height: '100%',
        backgroundColor: 'var(--accent-primary)',
        transition: 'width 0.1s linear',
    },
    embeddedTableWrap: {
        maxHeight: 'clamp(260px, calc(54vh / var(--ui-zoom, 1)), 600px)',
        overflowY: 'auto',
    },
    tableMaxHeight: {
        maxHeight: 'calc(50vh / var(--ui-zoom, 1))',
        overflowY: 'auto',
    },
    headerCheckbox: {
        width: 13,
        height: 13,
        accentColor: 'var(--accent-primary)',
        cursor: 'pointer',
        verticalAlign: 'middle',
    },
    fixedRow: {
        height: VIRTUAL_ROW_HEIGHT,
    },
    spacerCell: {
        padding: 0,
        border: 'none',
    },
    disconnectedNameWrap: {
        display: 'flex',
        alignItems: 'center',
        gap: 5,
        minWidth: 0,
        maxWidth: 220,
    },
    failReasonText: {
        fontSize: 10.5,
        color: 'var(--badge-red-text)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        minWidth: 0,
    },
};
