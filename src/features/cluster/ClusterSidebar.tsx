import { memo, useCallback, useMemo, useState, type FC } from 'react';
import {
    BookmarkPlus,
    Copy,
    Disc,
    ExternalLink,
    Info,
    Lock,
    MessageSquare,
    Pause,
    PhoneOff,
    Plus,
    RefreshCw,
    Square,
    Unlock,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_LAYOUT, isSameEndpointAlias } from '@contracts/constants';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ContextMenu } from '@/components/context-menu/ContextMenu';
import type { ContextMenuEntry } from '@/components/context-menu/contextMenuTypes';
import { useContextMenu } from '@/components/context-menu/useContextMenu';
import {
    useNodeParticipantCounts,
    useOpsAuth,
    useOpsDirectory,
    useOpsInfra,
    useOpsRoomStore,
} from '@/context/OpsBackendContext';
import { findConfInList } from '@/context/opsRoomSelectors';
import { PaneRowResizer } from '@/components/PaneRowResizer';
import { StatusDot, type DotState } from '@/components/StatusDot';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { useResizablePaneHeight } from '@/hooks/useResizablePaneHeight';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { getErrorMessage } from '@/utils/formatters';
import { ClusterMcuPane } from './ClusterMcuPane';
import {
    ConferenceBannerModal,
    ConferencePropertiesModal,
} from './ConferenceContextMenuModals';
import { PaneSearchInput } from '@/components/PaneSearchInput';
import { useClusterRooms } from './useClusterRooms';

const MCU_PANE_HEIGHT_KEY = 'pexip_ops_left_mcu_pane_h_v1';

interface ClusterSidebarProps {
    mgmtNode: string;
    setMgmtNode: (val: string) => void;
    username: string;
    setUsername: (val: string) => void;
    password: string;
    setPassword: (val: string) => void;
    activeAlias: string;
    tabSummaries?: Readonly<Record<string, RoomTabSummary>>;
    onOpenRoom: (room: ClusterRoomOverview) => void;
    onCloseActiveRoom?: () => void;
    onRoomsLoaded?: (rooms: ClusterRoomOverview[]) => void;
    onCreateRoom?: () => void;
    onLogResponse?: (text: string) => void;
}

const ClusterSidebarComponent: FC<ClusterSidebarProps> = ({
    mgmtNode,
    setMgmtNode,
    username,
    setUsername,
    password,
    setPassword,
    activeAlias,
    tabSummaries,
    onOpenRoom,
    onCloseActiveRoom,
    onRoomsLoaded,
    onCreateRoom,
    onLogResponse,
}) => {
    const { t } = useTranslation();
    const { backendOnline, authDisabled, recorderEnabled, hasPerm } = useOpsAuth();
    const { addressEntries } = useOpsDirectory();
    const { platforms } = useOpsInfra();
    const roomStore = useOpsRoomStore();
    const canConsole = authDisabled || hasPerm('console');
    const canAdmin = authDisabled || hasPerm('admin');
    const [showCreds, setShowCreds] = useState(false);
    const [propsRoom, setPropsRoom] = useState<ClusterRoomOverview | null>(null);
    const [bannerRoom, setBannerRoom] = useState<ClusterRoomOverview | null>(null);
    const [terminateRoom, setTerminateRoom] = useState<ClusterRoomOverview | null>(null);
    const {
        menu: roomMenu,
        menuDomRef: roomMenuRef,
        openMenu: openRoomMenu,
        closeMenu: closeRoomMenu,
    } = useContextMenu<ClusterRoomOverview | null>();
    const {
        paneRef: mcuPaneRef,
        height: mcuHeight,
        startResize: startResizeMcu,
        resetHeight: resetMcuHeight,
    } = useResizablePaneHeight<HTMLElement>({ storageKey: MCU_PANE_HEIGHT_KEY });

    const {
        busy,
        rooms,
        visibleRooms,
        activeCount,
        hasLoaded,
        filterMode,
        setFilterMode,
        searchText,
        setSearchText,
        statusMsg,
        loadRooms,
    } = useClusterRooms({
        backendOnline,
        mgmtNode,
        username,
        password,
        expanded: true,
        tabSummaries,
        onRoomsLoaded,
        onLogResponse,
    });

    const nodes = useMemo(() => platforms.flatMap((p) => p.nodes), [platforms]);
    const nodeCounts = useNodeParticipantCounts(backendOnline);
    const displayMgmt = backendOnline ? platforms[0]?.managementNode || mgmtNode : mgmtNode;

    const {
        containerRef: confListRef,
        isVirtualized: confVirtualized,
        handleScroll: handleConfScroll,
        visibleItems: renderedRooms,
        topSpacerHeight: confTopPad,
        bottomSpacerHeight: confBottomPad,
    } = useListVirtualizer(visibleRooms, {
        rowHeight: 26,
        threshold: 60,
        overscan: 10,
        resetKey: `${filterMode}:${searchText}`,
    });

    const handleManualRefresh = useCallback(() => {
        void loadRooms(false);
    }, [loadRooms]);

    const handleToggleCreds = useCallback(() => {
        setShowCreds((v) => !v);
    }, []);

    const runRoomOp = useCallback(
        async (fn: () => Promise<unknown>, okMsg?: string) => {
            try {
                await fn();
                if (okMsg) onLogResponse?.(okMsg);
                void loadRooms(true);
            } catch (err) {
                onLogResponse?.(`${t('common.unknownError')}: ${getErrorMessage(err)}`);
            }
        },
        [loadRooms, onLogResponse, t]
    );

    const roomMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!roomMenu) return [];
        const room = roomMenu.target;
        if (!room) {
            return [
                {
                    id: 'refresh-rooms',
                    label: t('cluster.refreshMcuTitle'),
                    icon: <RefreshCw size={13} />,
                    onSelect: () => {
                        void loadRooms();
                    },
                },
            ];
        }

        const isOnline = room.isActive;
        const canMutateActive = backendOnline && canConsole && isOnline;

        return [
            { kind: 'header', id: 'hdr', label: `${room.name} (${room.primaryAlias})` },
            {
                id: 'open-room',
                label: t('overview.openNowBtn'),
                icon: <ExternalLink size={13} />,
                onSelect: () => onOpenRoom(room),
            },
            {
                id: 'copy-alias',
                label: t('common.copy'),
                icon: <Copy size={13} />,
                hint: room.primaryAlias,
                onSelect: () => {
                    void navigator.clipboard?.writeText(room.primaryAlias);
                },
            },
            { kind: 'divider', id: 'div-ctrl' },
            {
                id: 'toggle-lock',
                label: room.isLocked ? t('room.lockTitleLocked') : t('room.lockTitleOpen'),
                icon: room.isLocked ? <Unlock size={13} /> : <Lock size={13} />,
                disabled: !canMutateActive,
                onSelect: () =>
                    void runRoomOp(
                        () => opsApi.setConferenceLock(room.primaryAlias, !room.isLocked),
                        `${room.name}: ${!room.isLocked ? t('room.lockedBtn') : t('room.lockPinBtn')}`
                    ),
            },
            {
                id: 'send-banner',
                label: 'Banner Overlay...',
                icon: <MessageSquare size={13} />,
                disabled: !canMutateActive,
                onSelect: () => setBannerRoom(room),
            },
            room.isRecording
                ? {
                      id: 'rec-stop',
                      label: t('room.stopRecordingTitle'),
                      icon: <Square size={13} />,
                      disabled: !canMutateActive,
                      onSelect: () =>
                          void runRoomOp(
                              () => opsApi.stopRecording(room.primaryAlias),
                              `${room.name}: ${t('room.stopRecordingTitle')}`
                          ),
                  }
                : {
                      id: 'rec-start',
                      label: t('room.startRecordingTitle'),
                      icon: <Disc size={13} />,
                      disabled: !canMutateActive || !recorderEnabled,
                      onSelect: () =>
                          void runRoomOp(
                              () => opsApi.startRecording(room.primaryAlias),
                              `${room.name}: ${t('room.startRecordingTitle')}`
                          ),
                  },
            {
                id: 'rec-pause',
                label: 'Pause Recording',
                icon: <Pause size={13} />,
                disabled: true,
            },
            { kind: 'divider', id: 'div-meta' },
            {
                id: 'save-template',
                label: t('header.adminItems.templates'),
                icon: <BookmarkPlus size={13} />,
                disabled: !backendOnline || !canAdmin,
                onSelect: () => {
                    const conf = findConfInList(roomStore.getConferences(), room.primaryAlias);
                    const connectedAliases = conf
                        ? roomStore
                              .getParticipants()
                              .filter(
                                  (p) =>
                                      p.conferenceId === conf.id &&
                                      !p.isControlSession &&
                                      p.state === 'connected'
                              )
                              .map((p) => p.alias)
                              .filter(Boolean)
                        : [];
                    const matchedIds =
                        connectedAliases.length > 0
                            ? addressEntries
                                  .filter((entry) =>
                                      connectedAliases.some((a) =>
                                          isSameEndpointAlias(a, entry.alias)
                                      )
                                  )
                                  .map((entry) => entry.id)
                            : [];
                    void runRoomOp(async () => {
                        await opsApi.saveTemplate({
                            name: `${room.name}`,
                            vmrAlias: room.primaryAlias,
                            layout: DEFAULT_LAYOUT,
                            bannerText: '',
                            participantIds: matchedIds,
                            record: Boolean(room.isRecording),
                        });
                        void queryClient.invalidateQueries({ queryKey: queryKeys.templates.all });
                    });
                },
            },
            {
                id: 'conf-props',
                label: t('common.details'),
                icon: <Info size={13} />,
                onSelect: () => setPropsRoom(room),
            },
            { kind: 'divider', id: 'div-end' },
            {
                id: 'terminate',
                label: t('room.stopRoomTitle'),
                icon: <PhoneOff size={13} />,
                danger: true,
                disabled: !canMutateActive,
                onSelect: () => setTerminateRoom(room),
            },
        ];
    }, [
        addressEntries,
        backendOnline,
        canAdmin,
        canConsole,
        loadRooms,
        onOpenRoom,
        recorderEnabled,
        roomMenu,
        roomStore,
        runRoomOp,
        t,
    ]);

    return (
        <aside className="cockpit-left" aria-label={t('cluster.conferencesTitle', { count: rooms.length })}>
            <ClusterMcuPane
                backendOnline={backendOnline}
                displayMgmt={displayMgmt}
                nodes={nodes}
                nodeParticipantCounts={nodeCounts.byNode}
                busy={busy}
                showCreds={showCreds}
                onToggleCreds={handleToggleCreds}
                onRefresh={handleManualRefresh}
                paneRef={mcuPaneRef}
                paneHeight={mcuHeight}
            />

            {!backendOnline && showCreds && (
                <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] flex flex-col gap-1.5">
                    <input
                        className="ops-input ops-input--sm"
                        value={mgmtNode}
                        onChange={(e) => setMgmtNode(e.target.value)}
                        placeholder="IP Management"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={t('auth.usernamePlaceholder')}
                    />
                    <input
                        className="ops-input ops-input--sm"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t('auth.passwordPlaceholder')}
                    />
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleManualRefresh}
                        className="ops-btn ops-btn--xs ops-btn--primary"
                    >
                        {t('common.refresh')}
                    </button>
                </div>
            )}

            <PaneRowResizer
                label={t('cluster.resizeHeightAria')}
                onPointerDown={startResizeMcu}
                onReset={resetMcuHeight}
            />

            <section
                data-rmx-pane="conferences"
                data-rmx-active="true"
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
                aria-label={t('cluster.conferencesTitle', { count: rooms.length })}
            >
                <div className="rmx-pane-header">
                    <span className="whitespace-nowrap">
                        {t('cluster.conferencesTitle', { count: rooms.length })}
                    </span>
                </div>
                <div className="rmx-pane-toolbar flex-nowrap gap-1 py-1 px-1.5">
                    <PaneSearchInput
                        value={searchText}
                        onChange={setSearchText}
                        placeholder={t('cluster.searchConfPlaceholder')}
                        clearLabel={t('cluster.clearConfSearchAria')}
                    />
                    {backendOnline && canAdmin && onCreateRoom && (
                        <button
                            type="button"
                            onClick={onCreateRoom}
                            className="ops-icon-btn w-[22px] h-[22px] shrink-0"
                            title={t('cluster.createConfTitle')}
                            aria-label={t('cluster.createConfTitle')}
                        >
                            <Plus size={12} />
                        </button>
                    )}
                </div>

                <div className="ops-workbench-tabs px-1 overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setFilterMode('active')}
                        className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                            filterMode === 'active' ? ' ops-workbench-tab--active' : ''
                        }`}
                        title={t('cluster.tabLive', { count: activeCount })}
                    >
                        <span className="truncate min-w-0">{t('cluster.tabLive', { count: activeCount })}</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setFilterMode('all')}
                        className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                            filterMode === 'all' ? ' ops-workbench-tab--active' : ''
                        }`}
                        title={t('cluster.tabAll', { count: rooms.length })}
                    >
                        <span className="truncate min-w-0">{t('cluster.tabAll', { count: rooms.length })}</span>
                    </button>
                </div>

                <div
                    ref={confListRef}
                    onScroll={confVirtualized ? handleConfScroll : undefined}
                    className="rmx-grid-wrap flex-1 min-h-0"
                    onContextMenu={(e) => openRoomMenu(e, null)}
                >
                    {!hasLoaded && busy ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            {t('common.loading')}
                        </div>
                    ) : visibleRooms.length === 0 ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            {statusMsg?.tone === 'error'
                                ? statusMsg.text
                                : t('cluster.emptyRooms')}
                        </div>
                    ) : (
                        <table className="rmx-table rmx-grid rmx-table--vrow-26 w-full">
                            <thead>
                                <tr>
                                    <th>{t('cluster.colRoomName')}</th>
                                    <th className="w-[54px]">{t('cluster.colRoomNumber')}</th>
                                    <th className="w-[48px] text-right">{t('cluster.colRoomParticipants')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                <VirtualSpacerRow height={confTopPad} colSpan={3} rowHeight={26} />
                                {renderedRooms.map((room) => {
                                    const isSelected =
                                        Boolean(activeAlias) &&
                                        (room.primaryAlias.trim().toLowerCase() === activeAlias ||
                                            room.aliases.some((a) => a.trim().toLowerCase() === activeAlias));
                                    const dotState: DotState =
                                        room.recordingStatus === 'error'
                                            ? 'error'
                                            : room.recordingStatus === 'starting' ||
                                                room.recordingStatus === 'reconnecting'
                                                ? 'connecting'
                                                : room.isActive
                                                    ? 'online'
                                                    : 'disconnected';
                                    const toggleRoom = () => {
                                        if (isSelected && onCloseActiveRoom) {
                                            onCloseActiveRoom();
                                            return;
                                        }
                                        onOpenRoom(room);
                                    };
                                    return (
                                        <tr
                                            key={room.key}
                                            tabIndex={0}
                                            onClick={toggleRoom}
                                            onContextMenu={(e) => openRoomMenu(e, room)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter' || e.key === ' ') {
                                                    e.preventDefault();
                                                    toggleRoom();
                                                }
                                            }}
                                            className={isSelected ? 'rmx-row--selected' : undefined}
                                            title={
                                                room.isActive
                                                    ? t('cluster.roomTooltipLive', {
                                                          name: room.name,
                                                          alias: room.primaryAlias,
                                                          count: room.participantCount,
                                                      })
                                                    : t('cluster.roomTooltipStandby', {
                                                          name: room.name,
                                                          alias: room.primaryAlias,
                                                      })
                                            }
                                        >
                                            <td className="font-semibold max-w-[138px]">
                                                <div className="rmx-cell-inner">
                                                    <StatusDot
                                                        state={dotState}
                                                        size={7}
                                                        pulse={Boolean(
                                                            room.isActive ||
                                                                room.recordingStatus === 'starting' ||
                                                                room.recordingStatus === 'reconnecting'
                                                        )}
                                                    />
                                                    <span className="rmx-cell-text truncate">{room.name}</span>
                                                    {room.isLocked && (
                                                        <Lock size={10} className="text-[var(--status-warning)] shrink-0" />
                                                    )}
                                                    {room.isRecording && (
                                                        <span
                                                            className="w-1.5 h-1.5 rounded-full bg-[var(--status-danger)] shrink-0"
                                                            title={t('room.recordingActiveShort')}
                                                        />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="ops-mono text-[var(--text-muted)]">{room.primaryAlias}</td>
                                            <td className="rmx-cell--num ops-mono">{room.participantCount}</td>
                                        </tr>
                                    );
                                })}
                                <VirtualSpacerRow height={confBottomPad} colSpan={3} rowHeight={26} />
                            </tbody>
                        </table>
                    )}
                </div>
            </section>

            {roomMenu && (
                <ContextMenu
                    x={roomMenu.x}
                    y={roomMenu.y}
                    items={roomMenuItems}
                    menuRef={roomMenuRef}
                    onClose={closeRoomMenu}
                    ariaLabel={t('cluster.conferencesTitle', { count: rooms.length })}
                />
            )}

            {propsRoom && (
                <ConferencePropertiesModal
                    room={propsRoom}
                    onOpenRoom={onOpenRoom}
                    onClose={() => setPropsRoom(null)}
                />
            )}

            {bannerRoom && (
                <ConferenceBannerModal
                    room={bannerRoom}
                    onClose={() => setBannerRoom(null)}
                    onSuccess={(msg) => onLogResponse?.(msg)}
                />
            )}

            {terminateRoom && (
                <ConfirmDialog
                    title={t('room.stopRoomTitle')}
                    message={`${terminateRoom.name} (${terminateRoom.primaryAlias})`}
                    confirmLabel={t('room.stopRoomShort')}
                    danger
                    onCancel={() => setTerminateRoom(null)}
                    onConfirm={() => {
                        const target = terminateRoom;
                        setTerminateRoom(null);
                        void runRoomOp(
                            () => opsApi.endConference(target.primaryAlias),
                            `${target.name}: ${t('room.stopRoomShort')}`
                        );
                    }}
                />
            )}
        </aside>
    );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);
