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
import { useTranslation } from 'react-i18next';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import { ConfirmDialog } from '@/components/ConfirmDialog';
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
    TransferringState,
} from '@/types/pexip';
import { isAdaptiveLayout } from '@/utils/layout';
import {
    buildParticipantContextMenu,
    opsRowToFallbackParticipant,
    type ParticipantMenuTarget,
} from './buildParticipantContextMenu';
import { ParticipantPinMenu } from './ParticipantPinMenu';
import { ParticipantPropertiesModal } from './ParticipantPropertiesModal';
import { ParticipantTableToolbar } from './ParticipantTableToolbar';
import {
    EMPTY_OPS_PARTICIPANTS,
    EMPTY_OPTIMISTIC_DIALING,
    type FilterChip,
    type PinMenuState,
} from './participantTableTypes';
import { useParticipantFiltering } from './useParticipantFiltering';
import { useParticipantSelection } from './useParticipantSelection';
import { VirtualizedParticipantTable } from './VirtualizedParticipantTable';

interface ParticipantGroupPanelProps {
    embedded?: boolean;
    participants: PexipParticipant[];
    opsParticipants?: OpsParticipant[];
    optimisticDialing?: readonly DialTarget[];
    snapshot?: RoomSlotsSnapshot | null;
    isTabActive?: boolean;
    canControl: boolean;
    busy: boolean;
    loading?: boolean;
    batchProgress?: BatchProgressState | null;
    transferringState?: TransferringState | null;
    recentlyArrivedUuids?: ReadonlySet<string>;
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
    loading = false,
    batchProgress = null,
    transferringState = null,
    recentlyArrivedUuids,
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
    const { t } = useTranslation();
    const [expanded, setExpanded] = useState(false);
    const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
    const [pinMenu, setPinMenu] = useState<PinMenuState | null>(null);
    const [propsTarget, setPropsTarget] = useState<{
        uuid: string;
        fallback?: PexipParticipant;
        opsFallback?: OpsParticipant;
    } | null>(null);
    const [pendingDisconnectUuids, setPendingDisconnectUuids] = useState<string[] | null>(null);
    const [pendingTransfer, setPendingTransfer] = useState<{
        uuids: string[];
        targetAlias: string;
        targetLabel: string;
        role: 'guest' | 'chair';
    } | null>(null);
    const {
        menu: ctxMenu,
        menuDomRef: ctxMenuRef,
        openMenu: openCtxMenu,
        closeMenu: closeCtxMenu,
    } = useContextMenu<ParticipantMenuTarget>();
    const [searchText, setSearchText] = useState('');
    const [filterChip, setFilterChip] = useState<FilterChip>('all');
    const searchInputRef = useRef<HTMLInputElement | null>(null);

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

    const isAdaptive = Boolean(snapshot && isAdaptiveLayout(snapshot.layout));

    const {
        participantByUuid,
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

    const handleToggleSingleRole = useMemo(
        () =>
            onSetRoleParticipants
                ? (uuid: string, nextRole: Role) => onSetRoleParticipants([uuid], nextRole)
                : undefined,
        [onSetRoleParticipants]
    );

    const otherRooms = useMemo(() => {
        const currentNorm = currentAlias.trim().toLowerCase();
        if (!currentNorm) return availableRooms;
        return availableRooms.filter((r) => {
            if (r.primaryAlias.trim().toLowerCase() === currentNorm) return false;
            if (r.name.trim().toLowerCase() === currentNorm) return false;
            if (r.aliases.some((a) => a.trim().toLowerCase() === currentNorm)) return false;
            return true;
        });
    }, [availableRooms, currentAlias]);

    const handleRequestTransfer = useCallback(
        (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => {
            if (uuids.length >= 20) {
                const norm = targetAlias.trim().toLowerCase();
                const matched = otherRooms.find(
                    (r) =>
                        r.primaryAlias.trim().toLowerCase() === norm ||
                        r.name.trim().toLowerCase() === norm ||
                        r.aliases.some((a) => a.trim().toLowerCase() === norm)
                );
                setPendingTransfer({
                    uuids,
                    targetAlias,
                    targetLabel: matched?.name ? `${matched.name} (${matched.primaryAlias})` : targetAlias,
                    role,
                });
                return;
            }
            onBatchTransfer(uuids, targetAlias, role);
        },
        [onBatchTransfer, otherRooms]
    );

    const selectedSetRef = useRef(selectedSet);
    useEffect(() => {
        selectedSetRef.current = selectedSet;
    }, [selectedSet]);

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
            const currentSelected = selectedSetRef.current;
            const nextIds = resolveRightClickSelection(currentSelected, uuid);
            if (!currentSelected.has(uuid)) {
                setSelectedSet(new Set(nextIds));
            }
            openCtxMenu(e, { kind: 'live', clickedUuid: uuid });
        },
        [openCtxMenu]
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

    const handleEmptyContextMenu = useCallback(
        (e: ReactMouseEvent<HTMLDivElement>) => {
            openCtxMenu(e, { kind: 'empty' });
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
            t,
            onOpenInvite,
            onGrantFloor,
            onBatchAction,
            onRequestDisconnect: (uuids) => setPendingDisconnectUuids(uuids),
            onBatchTransfer: handleRequestTransfer,
            onSetRoleParticipants,
            onToggleSpotlight,
            onQuickPinSlot,
            onCancelDialing,
            onReconnectParticipants,
            onRemoveKeptParticipants,
            onOpenProperties: (p) => {
                const opsFallback =
                    ctxMenu.target.kind === 'connecting' || ctxMenu.target.kind === 'disconnected'
                        ? ctxMenu.target.row
                        : undefined;
                setPropsTarget({ uuid: p.uuid, fallback: p, opsFallback });
            },
        });
    }, [
        busy,
        canControl,
        canDragToSlot,
        ctxMenu,
        onBatchAction,
        handleRequestTransfer,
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
        t,
        totalSlots,
    ]);

    const propsLiveParticipant = propsTarget ? participantByUuid.get(propsTarget.uuid) ?? null : null;
    const propsOpsMeta = propsTarget
        ? opsMetaById.get(propsTarget.uuid) ?? propsTarget.opsFallback
        : undefined;
    const propsParticipant =
        propsLiveParticipant ??
        (propsOpsMeta
            ? opsRowToFallbackParticipant(propsOpsMeta)
            : propsTarget?.fallback ?? null);

    if (!loading && participants.length === 0 && connectingRows.length === 0 && disconnectedRows.length === 0) {
        if (!embedded) return null;
        return (
            <>
                <div
                    onContextMenu={(e) => openCtxMenu(e, { kind: 'empty' })}
                    className="flex-1 min-h-0 flex items-center justify-center px-3 py-[18px] text-center text-[12px] text-[var(--text-muted)] select-none"
                >
                    <span>
                        {t('participants.emptyEmbeddedPrefix')}
                        <b>{t('participants.inviteShortcutText')}</b>
                        {t('participants.emptyEmbeddedMiddle')}
                        <b>{t('participants.directoryStrong')}</b>
                        {t('participants.emptyEmbeddedSuffix')}
                    </span>
                </div>
                {ctxMenu && (
                    <ContextMenu
                        x={ctxMenu.x}
                        y={ctxMenu.y}
                        items={ctxMenuItems}
                        menuRef={ctxMenuRef}
                        onClose={closeCtxMenu}
                        ariaLabel={t('participants.ctxMenuAria')}
                    />
                )}
            </>
        );
    }

    const bodyNode = (
        <div className={`flex flex-col ${embedded ? 'gap-0 flex-1 min-h-0 mt-0' : 'gap-1.5 mt-2'}`}>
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
                onBatchTransfer={handleRequestTransfer}
                onSetRoleParticipants={onSetRoleParticipants}
                onReconnectParticipants={onReconnectParticipants}
            />

            <VirtualizedParticipantTable
                embedded={embedded}
                isBodyOpen={isBodyOpen}
                tableRows={tableRows}
                filterChip={filterChip}
                searchText={searchText}
                canControl={canControl}
                canDragToSlot={canDragToSlot}
                busy={busy}
                loading={loading}
                isAdaptive={isAdaptive}
                isTabActive={isTabActive}
                totalSlots={totalSlots}
                filteredLiveCount={filteredLive.length}
                allFilteredSelected={allFilteredSelected}
                headerCheckboxRef={headerCheckboxRef}
                selectedSet={selectedSet}
                transferringState={transferringState}
                recentlyArrivedUuids={recentlyArrivedUuids}
                slotByUuid={slotByUuid}
                opsMetaById={opsMetaById}
                qosByUuid={qosByUuid}
                onSelectAll={selectAll}
                onClearSelection={clearSelection}
                onToggleSelect={toggleOne}
                onBatchAction={onBatchAction}
                onToggleRole={handleToggleSingleRole}
                onToggleSpotlight={onToggleSpotlight}
                onOpenPinMenu={onQuickPinSlot ? handleOpenPinMenu : undefined}
                onOpenProperties={(uuid) => setPropsTarget({ uuid })}
                onCancelDialing={onCancelDialing}
                onReconnectParticipants={onReconnectParticipants}
                onRemoveKeptParticipants={onRemoveKeptParticipants}
                onLiveRowContextMenu={handleLiveRowContextMenu}
                onConnectingRowContextMenu={handleConnectingRowContextMenu}
                onDisconnectedRowContextMenu={handleDisconnectedRowContextMenu}
                onEmptyContextMenu={handleEmptyContextMenu}
            />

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
                    ariaLabel={t('participants.ctxMenuAria')}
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
                    opsMeta={propsOpsMeta}
                    qos={qosByUuid[propsParticipant.uuid]}
                    slotItem={slotByUuid.get(propsParticipant.uuid)}
                    totalSlots={totalSlots}
                    canPinSlot={canDragToSlot}
                    onPinSlot={onQuickPinSlot}
                    onClose={() => setPropsTarget(null)}
                />
            )}

            {pendingTransfer && pendingTransfer.uuids.length > 0 && (
                <ConfirmDialog
                    title={t('participants.transferConfirmTitle')}
                    message={t('participants.transferConfirmMsg', {
                        count: pendingTransfer.uuids.length,
                        target: pendingTransfer.targetLabel,
                    })}
                    confirmLabel={t('participants.transferBtn')}
                    danger={false}
                    onCancel={() => setPendingTransfer(null)}
                    onConfirm={() => {
                        const pending = pendingTransfer;
                        setPendingTransfer(null);
                        onBatchTransfer(pending.uuids, pending.targetAlias, pending.role);
                    }}
                />
            )}

            {pendingDisconnectUuids && pendingDisconnectUuids.length > 0 && (
                <ConfirmDialog
                    title={t('participants.disconnectConfirmTitle')}
                    message={
                        pendingDisconnectUuids.length === 1
                            ? t('participants.disconnectConfirmOne', {
                                  name:
                                      participantByUuid.get(pendingDisconnectUuids[0])?.overlay_text ||
                                      participantByUuid.get(pendingDisconnectUuids[0])?.display_name ||
                                      pendingDisconnectUuids[0],
                              })
                            : t('participants.disconnectConfirmMany', {
                                  count: pendingDisconnectUuids.length,
                              })
                    }
                    confirmLabel={t('participants.disconnectConfirmBtn')}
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
                        {t('participants.panelTitle', { count: participants.length })}
                    </strong>
                    {disconnectedRows.length > 0 && (
                        <span className="ops-badge ops-badge--red">
                            {t('participants.panelDisconnectedBadge', { count: disconnectedRows.length })}
                        </span>
                    )}
                    {waitingCount > 0 && (
                        <span className="ops-badge ops-badge--amber">
                            {t('participants.panelWaitingBadge', { count: waitingCount })}
                        </span>
                    )}
                    {hasSelection && (
                        <span className="ops-badge ops-badge--sky">
                            {t('participants.panelSelectedBadge', { count: validSelectedUuids.length })}
                        </span>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="ops-btn ops-btn--sm"
                >
                    {expanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                    {expanded ? t('participants.collapseBtn') : t('participants.expandBtn')}
                </button>
            </div>
            {isBodyOpen && bodyNode}
        </section>
    );
};

export const ParticipantGroupPanel = memo(ParticipantGroupPanelComponent);
