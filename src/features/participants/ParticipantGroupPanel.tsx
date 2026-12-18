import {
    memo,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FC,
    type MouseEvent as ReactMouseEvent,
} from 'react';
import { ChevronDown, ChevronUp, Users } from 'lucide-react';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import {
    resolveParticipantSelectionFlags,
    resolveRightClickSelection,
} from '@/components/context-menu/contextMenuActions';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import { getCurrentUiZoom, POPOVER_BOUNDS } from '@/constants/layout';
import type { PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    BatchParticipantAction,
    BatchProgressState,
    ClusterRoomOverview,
    ParticipantQosSummary,
} from '@/types/pexip';
import { isAdaptiveLayout } from '@/utils/layout';
import {
    buildParticipantContextMenu,
    type ParticipantMenuTarget,
} from './buildParticipantContextMenu';
import {
    ConnectingParticipantRow,
    DisconnectedParticipantRow,
} from './ParticipantAuxiliaryRows';
import { ParticipantGroupRow } from './ParticipantGroupRow';
import { ParticipantPinMenu } from './ParticipantPinMenu';
import { ParticipantPropertiesModal } from './ParticipantPropertiesModal';
import { ParticipantTableToolbar } from './ParticipantTableToolbar';
import {
    EMPTY_OPS_PARTICIPANTS,
    EMPTY_OPTIMISTIC_DIALING,
    VIRTUAL_ROW_HEIGHT,
    type FilterChip,
    type PinMenuState,
} from './participantTableTypes';
import { useParticipantFiltering } from './useParticipantFiltering';
import { useParticipantSelection } from './useParticipantSelection';
import { useTableVirtualizer } from './useTableVirtualizer';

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
    nodeAddress?: string;
    token?: string;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onToggleSpotlight?: (uuid: string, enabled: boolean) => void;
    onQuickPinSlot?: (uuid: string, targetSlotIndex: number) => void;
    onCancelDialing?: (alias: string) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
    onOpenInvite?: () => void;
    onGrantFloor?: (uuid: string) => void;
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
    nodeAddress,
    token,
    onBatchAction,
    onBatchTransfer,
    onToggleSpotlight,
    onQuickPinSlot,
    onCancelDialing,
    onReconnectParticipants,
    onRemoveKeptParticipants,
    onSetRoleParticipants,
    onOpenInvite,
    onGrantFloor,
}) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
    const [pinMenu, setPinMenu] = useState<PinMenuState | null>(null);
    const [propsUuid, setPropsUuid] = useState<string | null>(null);
    const [pendingDisconnectUuids, setPendingDisconnectUuids] = useState<string[] | null>(null);
    const {
        menu: ctxMenu,
        menuDomRef: ctxMenuRef,
        openMenu: openCtxMenu,
        closeMenu: closeCtxMenu,
    } = useContextMenu<ParticipantMenuTarget>();
    const [searchText, setSearchText] = useState('');
    const [filterChip, setFilterChip] = useState<FilterChip>('all');
    const [copiedUuid, setCopiedUuid] = useState<string | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);
    const copyTimerRef = useRef<number | null>(null);

    const activePinMenu = pinMenu && pinMenu.room === currentAlias ? pinMenu : null;
    const closePinMenu = useCallback(() => setPinMenu(null), []);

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

    const {
        slotByUuid,
        opsMetaById,
        connectingRows,
        disconnectedRows,
        counts,
        filteredLive,
        quickStats,
        tableRows,
        waitingCount,
    } = useParticipantFiltering({
        participants,
        opsParticipants,
        optimisticDialing,
        snapshot,
        qosByUuid,
        currentAlias,
        selectedSet,
        filterChip,
        searchText,
        embedded,
    });

    const {
        headerCheckboxRef,
        validSelectedUuids,
        hasSelection,
        allFilteredSelected,
        toggleOne,
        selectAll,
        handleQuickSelect,
        clearSelection,
    } = useParticipantSelection({
        selectedSet,
        setSelectedSet,
        setFilterChip,
        filteredLive,
        opsMetaById,
        qosByUuid,
        slotByUuid,
        isTabActive,
    });

    const isBodyOpen = embedded || expanded;
    const {
        tableWrapRef,
        isVirtualized,
        handleTableScroll,
        visibleRows,
        topSpacerHeight,
        bottomSpacerHeight,
    } = useTableVirtualizer(tableRows, isBodyOpen, filterChip, searchText);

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

    const participantByUuid = useMemo(
        () => new Map(participants.map((p) => [p.uuid, p])),
        [participants]
    );

    const selectedParticipants = useMemo(
        () =>
            validSelectedUuids
                .map((id) => participantByUuid.get(id))
                .filter((p): p is PexipParticipant => Boolean(p)),
        [participantByUuid, validSelectedUuids]
    );

    const selectionFlags = useMemo(
        () => resolveParticipantSelectionFlags(selectedParticipants),
        [selectedParticipants]
    );

    const handleLiveRowContextMenu = useCallback(
        (e: ReactMouseEvent<HTMLTableRowElement>, uuid: string) => {
            const nextIds = resolveRightClickSelection(selectedSet, uuid);
            if (!selectedSet.has(uuid)) {
                setSelectedSet(new Set(nextIds));
            }
            openCtxMenu(e, { kind: 'live', clickedUuid: uuid });
        },
        [openCtxMenu, selectedSet]
    );

    const handleConnectingRowContextMenu = useCallback(
        (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => {
            openCtxMenu(e, { kind: 'connecting', row });
        },
        [openCtxMenu]
    );

    const handleDisconnectedRowContextMenu = useCallback(
        (e: ReactMouseEvent<HTMLTableRowElement>, row: OpsParticipant) => {
            openCtxMenu(e, { kind: 'disconnected', row });
        },
        [openCtxMenu]
    );

    const totalSlots = snapshot?.total_slots ?? 0;
    const canDragToSlot = Boolean(canControl && !isAdaptive && onQuickPinSlot);

    const ctxMenuItems = useMemo(() => {
        if (!ctxMenu) return [];
        const liveClickedUuid = ctxMenu.target.kind === 'live' ? ctxMenu.target.clickedUuid : null;
        const targetParticipants =
            liveClickedUuid !== null
                ? selectedParticipants.length > 0 &&
                  selectedParticipants.some((p) => p.uuid === liveClickedUuid)
                    ? selectedParticipants
                    : [participantByUuid.get(liveClickedUuid)].filter(
                          (p): p is PexipParticipant => Boolean(p)
                      )
                : [];
        const flags =
            targetParticipants === selectedParticipants
                ? selectionFlags
                : resolveParticipantSelectionFlags(targetParticipants);
        return buildParticipantContextMenu({
            target: ctxMenu.target,
            selectedParticipants: targetParticipants,
            flags,
            canControl,
            canDragToSlot,
            totalSlots,
            busy,
            otherRooms,
            onOpenInvite,
            onGrantFloor,
            onBatchAction,
            onRequestDisconnect: (uuids) => setPendingDisconnectUuids(uuids),
            onBatchTransfer,
            onSetRoleParticipants,
            onToggleSpotlight,
            onQuickPinSlot,
            onCancelDialing,
            onReconnectParticipants,
            onRemoveKeptParticipants,
            onOpenProperties: (p) => setPropsUuid(p.uuid),
        });
    }, [
        busy,
        canControl,
        canDragToSlot,
        ctxMenu,
        onBatchAction,
        onBatchTransfer,
        onCancelDialing,
        onGrantFloor,
        onOpenInvite,
        onQuickPinSlot,
        onReconnectParticipants,
        onRemoveKeptParticipants,
        onSetRoleParticipants,
        onToggleSpotlight,
        otherRooms,
        participantByUuid,
        selectedParticipants,
        selectionFlags,
        totalSlots,
    ]);

    const propsParticipant = propsUuid ? participantByUuid.get(propsUuid) ?? null : null;

    if (participants.length === 0 && connectingRows.length === 0 && disconnectedRows.length === 0) {
        if (!embedded) return null;
        return (
            <>
                <div
                    onContextMenu={(e) => openCtxMenu(e, { kind: 'empty' })}
                    className="flex-1 min-h-0 flex items-center justify-center px-3 py-[18px] text-center text-[12px] text-[var(--text-muted)] select-none"
                >
                    <span>
                        Chưa có điểm cầu nào trong phòng họp. Bấm <b>Mời (Ctrl+I)</b>, click chuột phải hoặc kéo thả điểm cầu từ <b>Danh bạ</b> bên phải vào đây.
                    </span>
                </div>
                {ctxMenu && (
                    <ContextMenu
                        x={ctxMenu.x}
                        y={ctxMenu.y}
                        items={ctxMenuItems}
                        menuRef={ctxMenuRef}
                        onClose={closeCtxMenu}
                        ariaLabel="Menu ngữ cảnh điểm cầu"
                    />
                )}
            </>
        );
    }

    const totalColCount = canControl ? 10 : 8;

    const bodyNode = (
        <div className={`flex flex-col gap-1.5 ${embedded ? 'flex-1 min-h-0 mt-0' : 'mt-2'}`}>
            <ParticipantTableToolbar
                canControl={canControl}
                busy={busy}
                validSelectedUuids={validSelectedUuids}
                selectionFlags={selectionFlags}
                hasSelection={hasSelection}
                quickStats={quickStats}
                counts={counts}
                disconnectedRows={disconnectedRows}
                otherRooms={otherRooms}
                batchProgress={batchProgress}
                searchText={searchText}
                onSearchChange={setSearchText}
                searchInputRef={searchInputRef}
                filterChip={filterChip}
                onFilterChange={setFilterChip}
                onQuickSelect={handleQuickSelect}
                onClearSelection={clearSelection}
                onBatchAction={onBatchAction}
                onBatchTransfer={onBatchTransfer}
                onSetRoleParticipants={onSetRoleParticipants}
                onReconnectParticipants={onReconnectParticipants}
            />

            <div
                ref={tableWrapRef}
                onScroll={isVirtualized ? handleTableScroll : undefined}
                onContextMenu={(e) => openCtxMenu(e, { kind: 'empty' })}
                className={`rmx-table-wrap overflow-y-auto ${embedded ? 'flex-1 min-h-0' : ''}`}
                style={embedded ? undefined : { maxHeight: 'calc(50vh / var(--ui-zoom, 1))' }}
            >
                <table className="rmx-table rmx-table--vrow-participants" aria-label="Bảng điểm cầu trong phòng họp">
                    <thead>
                        <tr>
                            {canControl && (
                                <th className="w-[30px] text-center">
                                    <input
                                        ref={headerCheckboxRef}
                                        type="checkbox"
                                        disabled={filteredLive.length === 0}
                                        checked={allFilteredSelected}
                                        onChange={() => (allFilteredSelected ? clearSelection() : selectAll())}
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
                        <VirtualSpacerRow
                            height={topSpacerHeight}
                            colSpan={totalColCount}
                            rowHeight={VIRTUAL_ROW_HEIGHT}
                        />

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
                                        onRowContextMenu={handleLiveRowContextMenu}
                                    />
                                );
                            }
                            if (item.kind === 'connecting') {
                                return (
                                    <ConnectingParticipantRow
                                        key={item.key}
                                        row={item.row}
                                        canControl={canControl}
                                        onCancelDialing={onCancelDialing}
                                        onRowContextMenu={handleConnectingRowContextMenu}
                                    />
                                );
                            }
                            return (
                                <DisconnectedParticipantRow
                                    key={item.key}
                                    row={item.row}
                                    canControl={canControl}
                                    busy={busy}
                                    onReconnectParticipants={onReconnectParticipants}
                                    onRemoveKeptParticipants={onRemoveKeptParticipants}
                                    onRowContextMenu={handleDisconnectedRowContextMenu}
                                />
                            );
                        })}

                        <VirtualSpacerRow
                            height={bottomSpacerHeight}
                            colSpan={totalColCount}
                            rowHeight={VIRTUAL_ROW_HEIGHT}
                        />

                        {tableRows.length === 0 && (
                            <tr>
                                <td colSpan={totalColCount} className="text-center px-2 py-3.5 text-[var(--text-muted)]">
                                    Không có điểm cầu nào khớp bộ lọc hiện tại.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {activePinMenu && totalSlots > 0 && onQuickPinSlot && (
                <ParticipantPinMenu
                    menu={activePinMenu}
                    totalSlots={totalSlots}
                    mainSlotCount={snapshot?.main_slot_count ?? 1}
                    onSelectSlot={onQuickPinSlot}
                    onClose={closePinMenu}
                />
            )}

            {ctxMenu && (
                <ContextMenu
                    x={ctxMenu.x}
                    y={ctxMenu.y}
                    items={ctxMenuItems}
                    menuRef={ctxMenuRef}
                    onClose={closeCtxMenu}
                    ariaLabel="Menu ngữ cảnh điểm cầu"
                />
            )}

            {propsParticipant && (
                <ParticipantPropertiesModal
                    key={`${currentAlias}:${propsParticipant.uuid}`}
                    participant={propsParticipant}
                    allParticipants={participants}
                    nodeAddress={nodeAddress}
                    conferenceAlias={currentAlias}
                    token={token}
                    canControl={canControl}
                    opsMeta={opsMetaById.get(propsParticipant.uuid)}
                    qos={qosByUuid[propsParticipant.uuid]}
                    slotItem={slotByUuid.get(propsParticipant.uuid)}
                    totalSlots={totalSlots}
                    canPinSlot={canDragToSlot}
                    onPinSlot={onQuickPinSlot}
                    onClose={() => setPropsUuid(null)}
                />
            )}

            {pendingDisconnectUuids && pendingDisconnectUuids.length > 0 && (
                <ConfirmDialog
                    title="Ngắt kết nối điểm cầu"
                    message={
                        pendingDisconnectUuids.length === 1
                            ? `Xác nhận ngắt kết nối điểm cầu "${
                                  participantByUuid.get(pendingDisconnectUuids[0])?.overlay_text ||
                                  participantByUuid.get(pendingDisconnectUuids[0])?.display_name ||
                                  pendingDisconnectUuids[0]
                              }"?`
                            : `Xác nhận ngắt kết nối ${pendingDisconnectUuids.length} điểm cầu đang chọn?`
                    }
                    confirmLabel="Ngắt kết nối"
                    danger
                    onCancel={() => setPendingDisconnectUuids(null)}
                    onConfirm={() => {
                        const targets = pendingDisconnectUuids;
                        setPendingDisconnectUuids(null);
                        onBatchAction(targets, 'disconnect');
                    }}
                />
            )}
        </div>
    );

    if (embedded) return bodyNode;

    return (
        <section className="ops-panel px-3.5 py-2.5 mb-3">
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box">
                        <Users size={14} className="text-[var(--text-accent)]" aria-hidden="true" />
                    </div>
                    <strong className="text-[13px] text-[var(--text-primary)]">
                        Danh sách Điểm cầu &amp; Thao tác nhóm ({participants.length})
                    </strong>
                    {disconnectedRows.length > 0 && (
                        <span className="ops-badge ops-badge--red">{disconnectedRows.length} đã ngắt</span>
                    )}
                    {waitingCount > 0 && (
                        <span className="ops-badge ops-badge--amber">● {waitingCount} phòng chờ</span>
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
                    {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                    {expanded ? 'Thu gọn' : 'Mở bảng điểm cầu'}
                </button>
            </div>
            {isBodyOpen && bodyNode}
        </section>
    );
};

export const ParticipantGroupPanel = memo(ParticipantGroupPanelComponent);
