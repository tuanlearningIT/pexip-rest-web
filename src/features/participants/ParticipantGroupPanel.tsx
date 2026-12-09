import {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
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
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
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
            const zoom = getCurrentUiZoom();
            setPinMenu({
                room: currentAlias,
                uuid,
                label,
                left: Math.max(POPOVER_BOUNDS.viewportMargin, rect.left / zoom - 90),
                top: rect.bottom / zoom + 4,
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
            <div className="px-3 py-[18px] text-center text-[12px] text-[var(--text-muted)]">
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
        <div className={`flex flex-col gap-1.5 ${embedded ? 'mt-0' : 'mt-2'}`}>
            <div className="flex items-center gap-1.5 flex-wrap">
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
                        className="ops-btn ops-btn--xs ops-btn--emerald-soft w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] p-0"
                        title="Gọi lại tất cả điểm cầu đã ngắt (F5)"
                        aria-label="Gọi lại tất cả đã ngắt"
                    >
                        <RotateCw size={12} />
                    </button>
                )}

                <div className="ops-search-box inline-flex items-center gap-[5px] px-[7px] h-[var(--ctrl-xs)] bg-[var(--surface-input)] border border-[var(--border-default)] flex-[1_1_155px] max-w-[220px]">
                    <Search size={11} className="text-[var(--text-dim)] shrink-0" />
                    <input
                        ref={searchInputRef}
                        className="ops-bare-input border-0 bg-transparent text-[var(--text-primary)] text-[11.5px] outline-none w-full"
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

                <div className="ops-segmented ml-auto">
                    {filterButtons.map(([id, label]) => (
                        <button
                            key={id}
                            type="button"
                            onClick={() => setFilterChip(id)}
                            className={`ops-segmented__btn px-1.5 py-0.5 text-[10.5px]${
                                filterChip === id ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {batchProgress && (
                <div
                    className="flex flex-col gap-1 px-2 py-[5px] bg-[var(--badge-sky-bg)] border border-[var(--badge-sky-border)]"
                    role="status"
                    aria-live="polite"
                >
                    <div className="flex items-center justify-between text-[11px] text-[var(--badge-sky-text)]">
                        <span className="inline-flex items-center gap-[5px]">
                            <Loader2 size={11} className="ops-spin text-[var(--text-accent)]" />
                            <strong>{batchProgress.label}:</strong>
                            <span className="ops-tabular">
                                {batchProgress.completed}/{batchProgress.total} điểm cầu
                            </span>
                            {batchProgress.failed > 0 && (
                                <span className="text-[var(--badge-red-text)]">
                                    ({batchProgress.failed} lỗi)
                                </span>
                            )}
                        </span>
                        <span className="ops-mono ops-tabular font-bold">
                            {progressPct}%
                        </span>
                    </div>
                    <div className="h-1 w-full bg-[var(--surface-panel)] overflow-hidden">
                        <div
                            className="h-full bg-[var(--accent-primary)] transition-[width] duration-100 ease-linear"
                            style={{ width: `${progressPct}%` }}
                        />
                    </div>
                </div>
            )}

            {canControl && hasSelection && (
                <div className="ops-subpanel px-2 py-[5px]">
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
                className="rmx-table-wrap overflow-y-auto"
                style={{
                    maxHeight: embedded
                        ? 'clamp(260px, calc(54vh / var(--ui-zoom, 1)), 600px)'
                        : 'calc(50vh / var(--ui-zoom, 1))',
                }}
            >
                <table className="rmx-table" aria-label="Bảng điểm cầu trong phòng họp">
                    <thead>
                        <tr>
                            {canControl && (
                                <th className="w-[30px] text-center">
                                    <input
                                        ref={headerCheckboxRef}
                                        type="checkbox"
                                        disabled={filteredLive.length === 0}
                                        checked={allFilteredSelected}
                                        onChange={() =>
                                            allFilteredSelected ? clearSelection() : selectAll()
                                        }
                                        className="w-[13px] h-[13px] accent-[var(--accent-primary)] cursor-pointer align-middle"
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
                            <th className="w-[42px] text-center">Ô</th>
                            {canControl && <th className="text-right">Thao tác</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {topSpacerHeight > 0 && (
                            <tr aria-hidden="true" style={{ height: topSpacerHeight }}>
                                <td colSpan={totalColCount} className="p-0 border-0" />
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
                                    <tr key={item.key} style={{ height: VIRTUAL_ROW_HEIGHT }}>
                                        {canControl && <td />}
                                        <td>
                                            <strong className="text-[var(--text-primary)]">
                                                {c.displayName}
                                            </strong>
                                        </td>
                                        <td className="ops-mono ops-col-hide-sm text-[var(--text-dim)]">
                                            —
                                        </td>
                                        <td>
                                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-accent)]">
                                                <Loader2 size={10} className="ops-spin" /> Đang gọi...
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-sm text-[var(--text-muted)] text-[11px]">
                                            {c.role === 'chair' ? 'Host' : 'Guest'}
                                        </td>
                                        <td className="ops-col-hide-md">
                                            <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                                                {c.alias}
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-md">
                                            <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                                                {c.protocol.toUpperCase()}
                                            </span>
                                        </td>
                                        <td className="ops-col-hide-md">{c.node || '—'}</td>
                                        <td className="text-center text-[var(--text-dim)]">—</td>
                                        {canControl && (
                                            <td className="text-right whitespace-nowrap">
                                                {onCancelDialing && (
                                                    <button
                                                        type="button"
                                                        className="ops-btn ops-btn--xs ops-btn--red-soft h-[22px] px-[7px]"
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
                                    style={{ height: VIRTUAL_ROW_HEIGHT }}
                                >
                                    {canControl && <td />}
                                    <td>
                                        <div className="flex items-center gap-[5px] min-w-0 max-w-[220px]">
                                            <strong className="text-[var(--text-primary)]">
                                                {d.displayName}
                                            </strong>
                                            {d.failReason && (
                                                <span
                                                    className="text-[10.5px] text-[var(--badge-red-text)] truncate min-w-0"
                                                    title={d.failReason}
                                                >
                                                    ({d.failReason})
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                    <td className="ops-mono ops-col-hide-sm text-[var(--text-dim)]">
                                        —
                                    </td>
                                    <td>
                                        <span className="text-[11px] font-semibold text-[var(--badge-red-text)]">
                                            {d.state === 'failed' ? 'Gọi lỗi' : 'Đã ngắt'}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-sm text-[var(--text-muted)] text-[11px]">
                                        {d.role === 'chair' ? 'Host' : 'Guest'}
                                    </td>
                                    <td className="ops-col-hide-md">
                                        <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                                            {d.alias}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-md">
                                        <span className="ops-mono text-[10.5px] text-[var(--text-muted)]">
                                            {d.protocol.toUpperCase()}
                                        </span>
                                    </td>
                                    <td className="ops-col-hide-md text-[var(--text-secondary)]">{d.node || '—'}</td>
                                    <td className="text-center text-[var(--text-dim)]">—</td>
                                    {canControl && (
                                        <td>
                                            <div className="flex justify-end gap-1">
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
                                <td colSpan={totalColCount} className="p-0 border-0" />
                            </tr>
                        )}

                        {tableRows.length === 0 && (
                            <tr>
                                <td
                                    colSpan={totalColCount}
                                    className="text-center px-2 py-3.5 text-[var(--text-muted)]"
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
                        className="ops-panel ops-popover fixed w-[200px] max-h-[220px] overflow-y-auto p-2 shadow-[var(--shadow-popover)]"
                        style={{
                            left: Math.max(
                                POPOVER_BOUNDS.viewportMargin,
                                Math.min(
                                    activePinMenu.left,
                                    window.innerWidth / getCurrentUiZoom() - POPOVER_BOUNDS.pinMenuWidth
                                )
                            ),
                            top: Math.max(
                                POPOVER_BOUNDS.viewportMargin,
                                Math.min(
                                    activePinMenu.top,
                                    window.innerHeight / getCurrentUiZoom() - POPOVER_BOUNDS.pinMenuHeight
                                )
                            ),
                            zIndex: Z_INDEX.popover,
                        }}
                        onMouseDown={(e) => e.stopPropagation()}
                    >
                        <div className="text-[10.5px] font-bold text-[var(--text-secondary)] mb-1.5 truncate">
                            Ghim {activePinMenu.label} vào ô:
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                            {Array.from({ length: totalSlots }, (_, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    className={`ops-btn ops-btn--xs justify-center font-bold${idx < (snapshot?.main_slot_count ?? 1) ? ' ops-btn--sky-soft' : ''}`}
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
        <section className="ops-panel px-3.5 py-2.5 mb-3">
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box">
                        <Users size={14} className="text-[var(--text-accent)]" />
                    </div>
                    <strong className="text-[13px] text-[var(--text-primary)]">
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
