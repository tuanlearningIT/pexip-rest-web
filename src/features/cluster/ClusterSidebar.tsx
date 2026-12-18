import { memo, useCallback, useMemo, useState, type FC } from 'react';
import {
    BookmarkPlus,
    Copy,
    Disc,
    Info,
    Lock,
    MessageSquare,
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
import { TableSkeletonRows } from '@/components/TableSkeletonRows';
import { VirtualSpacerRow } from '@/components/VirtualSpacerRow';
import { useListVirtualizer } from '@/hooks/useListVirtualizer';
import { useResizablePaneHeight } from '@/hooks/useResizablePaneHeight';
import { queryClient } from '@/queries/queryClient';
import { queryKeys } from '@/queries/queryKeys';
import { opsApi } from '@/services';
import type { ClusterRoomOverview, RoomTabSummary } from '@/types/pexip';
import { coerceAliasList, getErrorMessage, safeTrim } from '@/utils/formatters';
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
        threshold: 20,
        overscan: 5,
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
        const showRecControls = recorderEnabled || room.isRecording;

        return [
            {
                id: 'copy-alias',
                label: 'Sao chép số / mã phòng',
                icon: <Copy size={15} className="text-[var(--text-secondary)]" />,
                hint: room.primaryAlias,
                onSelect: () => {
                    void navigator.clipboard?.writeText(room.primaryAlias);
                },
            },
            {
                id: 'conf-props',
                label: 'Thông tin phòng họp',
                icon: <Info size={15} className="text-[var(--text-accent)]" />,
                onSelect: () => setPropsRoom(room),
            },
            { kind: 'divider', id: 'div-ctrl' },
            {
                id: 'terminate',
                label: 'Kết thúc cuộc họp',
                icon: <PhoneOff size={15} className="text-[var(--badge-red-text)]" />,
                danger: true,
                disabled: !canMutateActive,
                onSelect: () => setTerminateRoom(room),
            },
            {
                id: 'toggle-lock',
                label: room.isLocked ? 'Mở khóa phòng' : 'Khóa phòng',
                icon: room.isLocked ? (
                    <Unlock size={15} className="text-[var(--badge-emerald-text)]" />
                ) : (
                    <Lock size={15} className="text-[var(--badge-amber-text)]" />
                ),
                disabled: !canMutateActive,
                onSelect: () =>
                    void runRoomOp(
                        () => opsApi.setConferenceLock(room.primaryAlias, !room.isLocked),
                        `${room.name}: ${!room.isLocked ? 'Đã khóa phòng' : 'Đã mở khóa phòng'}`
                    ),
            },
            {
                id: 'send-banner',
                label: 'Quản lý Banner & Lớp phủ hình ảnh',
                icon: <MessageSquare size={15} className="text-[var(--text-accent)]" />,
                disabled: !canMutateActive,
                onSelect: () => setBannerRoom(room),
            },
            ...(showRecControls
                ? [
                      room.isRecording
                          ? ({
                                id: 'rec-stop',
                                label: 'Dừng ghi hình cuộc họp',
                                icon: <Square size={15} className="text-[var(--badge-red-text)]" />,
                                disabled: !canMutateActive,
                                onSelect: () =>
                                    void runRoomOp(
                                        () => opsApi.stopRecording(room.primaryAlias),
                                        `${room.name}: Đã dừng ghi hình`
                                    ),
                            } satisfies ContextMenuEntry)
                          : ({
                                id: 'rec-start',
                                label: 'Bắt đầu ghi hình cuộc họp',
                                icon: <Disc size={15} className="text-[var(--badge-red-text)]" />,
                                disabled: !canMutateActive || !recorderEnabled,
                                onSelect: () =>
                                    void runRoomOp(
                                        () => opsApi.startRecording(room.primaryAlias),
                                        `${room.name}: Đã bắt đầu ghi hình`
                                    ),
                            } satisfies ContextMenuEntry),
                  ]
                : []),
            { kind: 'divider', id: 'div-meta' },
            {
                id: 'save-template',
                label: 'Lưu làm mẫu cuộc họp',
                icon: <BookmarkPlus size={15} className="text-[var(--text-accent)]" />,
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
                            record: recorderEnabled ? Boolean(room.isRecording) : false,
                        });
                        void queryClient.invalidateQueries({ queryKey: queryKeys.templates.all });
                    });
                },
            },
        ];
    }, [
        addressEntries,
        backendOnline,
        canAdmin,
        canConsole,
        loadRooms,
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
                        <table className="rmx-table rmx-grid rmx-table--vrow-26 min-w-full w-max">
                            <thead>
                                <tr>
                                    <th>{t('cluster.colRoomName')}</th>
                                    <th>{t('cluster.colRoomNumber')}</th>
                                    <th className="text-right">{t('cluster.colRoomParticipants')}</th>
                                    <th>Trạng thái</th>
                                    <th>Bố cục</th>
                                    <th>Máy chủ</th>
                                </tr>
                            </thead>
                            <tbody>
                                <TableSkeletonRows columns={6} rowHeight={26} count={8} />
                            </tbody>
                        </table>
                    ) : visibleRooms.length === 0 ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            {statusMsg?.tone === 'error'
                                ? statusMsg.text
                                : t('cluster.emptyRooms')}
                        </div>
                    ) : (
                        <table className="rmx-table rmx-grid rmx-table--vrow-26 min-w-full w-max">
                            <thead>
                                <tr>
                                    <th>{t('cluster.colRoomName')}</th>
                                    <th>{t('cluster.colRoomNumber')}</th>
                                    <th className="text-right">{t('cluster.colRoomParticipants')}</th>
                                    <th>Trạng thái</th>
                                    <th>Bố cục</th>
                                    <th>Máy chủ</th>
                                </tr>
                            </thead>
                            <tbody>
                                <VirtualSpacerRow height={confTopPad} colSpan={6} rowHeight={26} />
                                {renderedRooms.map((room) => {
                                    const isSelected =
                                        Boolean(activeAlias) &&
                                        (safeTrim(room.primaryAlias).toLowerCase() === activeAlias ||
                                            coerceAliasList(room.aliases).some((a) => a.toLowerCase() === activeAlias));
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
                                    const roomStatusText = room.isLocked
                                        ? 'Đã khóa'
                                        : room.isActive
                                            ? 'Đang họp'
                                            : 'Chờ';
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
                                            <td className="font-semibold whitespace-nowrap">
                                                <div className="rmx-cell-inner">
                                                    <StatusDot
                                                        state={dotState}
                                                        size={7}
                                                    />
                                                    <span className="whitespace-nowrap">{room.name}</span>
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
                                            <td className="ops-mono text-[var(--text-muted)] whitespace-nowrap">{room.primaryAlias}</td>
                                            <td className="rmx-cell--num ops-mono">{room.participantCount}</td>
                                            <td
                                                className={`text-[10.5px] whitespace-nowrap font-semibold ${
                                                    room.isLocked
                                                        ? 'text-[var(--badge-amber-text)]'
                                                        : room.isActive
                                                            ? 'text-[var(--text-success)]'
                                                            : 'text-[var(--text-dim)]'
                                                }`}
                                            >
                                                {roomStatusText}
                                            </td>
                                            <td className="ops-mono text-[var(--text-secondary)] whitespace-nowrap">
                                                {room.defaultLayout || '1:7'}
                                            </td>
                                            <td className="ops-mono text-[var(--text-muted)] whitespace-nowrap">
                                                {room.mediaNodeIp || '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                                <VirtualSpacerRow height={confBottomPad} colSpan={6} rowHeight={26} />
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
