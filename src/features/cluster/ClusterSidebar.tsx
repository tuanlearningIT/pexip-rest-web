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
    RefreshCw,
    Square,
    Unlock,
} from 'lucide-react';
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

const EMPTY_CELL = '—';
const MCU_PANE_HEIGHT_KEY = 'pexip_ops_left_mcu_pane_h_v1';

function formatStartTime(iso?: string): string {
    if (!iso) return EMPTY_CELL;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return EMPTY_CELL;
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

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
    onLogResponse,
}) => {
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
                onLogResponse?.(`Lỗi thao tác phòng họp: ${getErrorMessage(err)}`);
            }
        },
        [loadRooms, onLogResponse]
    );

    const roomMenuItems = useMemo<ContextMenuEntry[]>(() => {
        if (!roomMenu) return [];
        const room = roomMenu.target;
        if (!room) {
            return [
                {
                    id: 'refresh-rooms',
                    label: 'Làm mới danh sách phòng họp',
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
                label: 'Vào Bàn điều hành phòng',
                icon: <ExternalLink size={13} />,
                onSelect: () => onOpenRoom(room),
            },
            {
                id: 'copy-alias',
                label: 'Sao chép Alias phòng',
                icon: <Copy size={13} />,
                hint: room.primaryAlias,
                onSelect: () => {
                    void navigator.clipboard?.writeText(room.primaryAlias);
                },
            },
            { kind: 'divider', id: 'div-ctrl' },
            {
                id: 'toggle-lock',
                label: room.isLocked ? 'Mở khóa phòng (Unlock)' : 'Khóa phòng họp (Lock)',
                icon: room.isLocked ? <Unlock size={13} /> : <Lock size={13} />,
                disabled: !canMutateActive,
                tooltip: !isOnline
                    ? 'Phòng họp hiện chưa có cuộc gọi đang diễn ra'
                    : !canConsole
                      ? 'Cần quyền Vận hành (console)'
                      : undefined,
                onSelect: () =>
                    void runRoomOp(
                        () => opsApi.setConferenceLock(room.primaryAlias, !room.isLocked),
                        `${room.isLocked ? 'Đã mở khóa' : 'Đã khóa'} phòng ${room.name}`
                    ),
            },
            {
                id: 'send-banner',
                label: 'Gửi Tin nhắn / Banner Overlay...',
                icon: <MessageSquare size={13} />,
                disabled: !canMutateActive,
                tooltip: !isOnline ? 'Phòng họp chưa hoạt động' : undefined,
                onSelect: () => setBannerRoom(room),
            },
            room.isRecording
                ? {
                      id: 'rec-stop',
                      label: 'Dừng Ghi hình (Stop Recording)',
                      icon: <Square size={13} />,
                      disabled: !canMutateActive,
                      onSelect: () =>
                          void runRoomOp(
                              () => opsApi.stopRecording(room.primaryAlias),
                              `Đã gửi lệnh dừng ghi hình phòng ${room.name}`
                          ),
                  }
                : {
                      id: 'rec-start',
                      label: 'Bắt đầu Ghi hình (Start Recording)',
                      icon: <Disc size={13} />,
                      disabled: !canMutateActive || !recorderEnabled,
                      tooltip: !recorderEnabled
                          ? 'Chưa cấu hình máy chủ Recording trong server/.env'
                          : !isOnline
                            ? 'Phòng họp chưa hoạt động'
                            : undefined,
                      onSelect: () =>
                          void runRoomOp(
                              () => opsApi.startRecording(room.primaryAlias),
                              `Đã bật ghi hình phòng ${room.name}`
                          ),
                  },
            {
                id: 'rec-pause',
                label: 'Tạm dừng Ghi hình (Pause Recording)',
                icon: <Pause size={13} />,
                disabled: true,
                tooltip: 'Máy chủ Recorder hiện chỉ hỗ trợ Bắt đầu / Dừng ghi hình',
            },
            { kind: 'divider', id: 'div-meta' },
            {
                id: 'save-template',
                label: 'Lưu phòng thành Bản mẫu (Save as Template)',
                icon: <BookmarkPlus size={13} />,
                disabled: !backendOnline || !canAdmin,
                tooltip: !canAdmin ? 'Chỉ Quản trị hệ thống mới được lưu Bản mẫu dùng chung' : undefined,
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
                    void runRoomOp(
                        async () => {
                            await opsApi.saveTemplate({
                                name: `Mẫu ${room.name}`,
                                vmrAlias: room.primaryAlias,
                                layout: DEFAULT_LAYOUT,
                                bannerText: '',
                                participantIds: matchedIds,
                                record: Boolean(room.isRecording),
                            });
                            void queryClient.invalidateQueries({ queryKey: queryKeys.templates.all });
                        },
                        `Đã lưu phòng "${room.name}" vào Bản mẫu cuộc họp`
                    );
                },
            },
            {
                id: 'conf-props',
                label: 'Thông tin Phòng họp (Conference Properties)',
                icon: <Info size={13} />,
                onSelect: () => setPropsRoom(room),
            },
            { kind: 'divider', id: 'div-end' },
            {
                id: 'terminate',
                label: 'Kết thúc Cuộc họp (Terminate Conference)',
                icon: <PhoneOff size={13} />,
                danger: true,
                disabled: !canMutateActive,
                tooltip: !isOnline ? 'Phòng họp hiện chưa hoạt động' : undefined,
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
    ]);

    return (
        <aside className="cockpit-left" aria-label="MCUS và Danh sách Conferences">
            {/* TẦNG 1: Máy chủ Node */}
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

            {/* Standalone credentials form */}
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
                        placeholder="Tài khoản quản trị"
                    />
                    <input
                        className="ops-input ops-input--sm"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mật khẩu quản trị"
                    />
                    <button
                        type="button"
                        disabled={busy}
                        onClick={handleManualRefresh}
                        className="ops-btn ops-btn--xs ops-btn--primary"
                    >
                        Tải danh sách
                    </button>
                </div>
            )}

            <PaneRowResizer
                label="Kéo để đổi chiều cao MCUS"
                onPointerDown={startResizeMcu}
                onReset={resetMcuHeight}
            />

            {/* TẦNG 2 (FLEX: 1): Danh sách Conferences */}
            <section
                data-rmx-pane="conferences"
                data-rmx-active="true"
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
                aria-label="Conferences"
            >
                <div className="rmx-pane-header">
                    <span className="whitespace-nowrap">Conferences ({activeCount})</span>
                </div>
                <div className="rmx-pane-toolbar flex-nowrap gap-1 py-1 px-1.5">
                    <PaneSearchInput
                        value={searchText}
                        onChange={setSearchText}
                        placeholder="Tìm phòng, alias..."
                        clearLabel="Xóa tìm kiếm phòng họp"
                    />
                </div>
                {/* Lọc Đang họp / Tất cả */}
                <div className="rmx-pane-toolbar flex-col items-stretch gap-0.5 p-0.5">
                    <div className="ops-segmented w-full">
                        <button
                            type="button"
                            onClick={() => setFilterMode('active')}
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1 py-0.5 truncate${filterMode === 'active' ? ' ops-segmented__btn--active' : ''}`}
                            title={`Đang họp (${activeCount})`}
                        >
                            Đang họp ({activeCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilterMode('all')}
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1 py-0.5 truncate${filterMode === 'all' ? ' ops-segmented__btn--active' : ''}`}
                            title={`Tất cả (${rooms.length})`}
                        >
                            Tất cả ({rooms.length})
                        </button>
                    </div>
                </div>

                {/* Danh sách phòng họp */}
                <div
                    className="rmx-grid-wrap flex-1 min-h-0"
                    onContextMenu={(e) => openRoomMenu(e, null)}
                >
                    {!hasLoaded && busy ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            Đang tải danh sách VMR...
                        </div>
                    ) : visibleRooms.length === 0 ? (
                        <div className="px-2.5 py-3.5 text-center text-[11.5px] text-[var(--text-muted)]">
                            {statusMsg?.tone === 'error'
                                ? statusMsg.text
                                : searchText.trim()
                                    ? 'Không tìm thấy phòng họp khớp.'
                                    : filterMode === 'active'
                                        ? 'Chưa có phòng đang họp.'
                                        : rooms.length === 0 && statusMsg?.text
                                            ? statusMsg.text
                                            : 'Không tìm thấy VMR.'}
                        </div>
                    ) : (
                        <table className="rmx-grid">
                            <thead>
                                <tr>
                                    <th>Display Name</th>
                                    <th>Alias</th>
                                    <th>Users</th>
                                    <th>Start</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleRooms.map((room) => {
                                    const isSelected =
                                        Boolean(activeAlias) &&
                                        (room.primaryAlias.trim().toLowerCase() === activeAlias ||
                                            room.aliases.some((a) => a.trim().toLowerCase() === activeAlias));
                                    const startLabel = formatStartTime(room.startTime);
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
                                                isSelected
                                                    ? `Đang chọn ${room.name} (${room.primaryAlias}) — bấm lại để đóng`
                                                    : `Mở phòng ${room.name} (${room.primaryAlias})`
                                            }
                                        >
                                            <td>
                                                <div className="rmx-cell-inner">
                                                    <span
                                                        className={`shrink-0 ${
                                                            room.recordingStatus === 'error'
                                                                ? 'ops-dot ops-dot--error'
                                                                : room.recordingStatus === 'starting' ||
                                                                    room.recordingStatus === 'reconnecting'
                                                                    ? 'ops-dot ops-dot--connecting'
                                                                    : room.isActive
                                                                        ? 'ops-dot ops-dot--connected'
                                                                        : 'ops-dot ops-dot--disconnected'
                                                        }`}
                                                    />
                                                    <span className="rmx-cell-text">{room.name}</span>
                                                    {room.isLocked && (
                                                        <Lock size={10} className="text-[var(--status-warning)] shrink-0" />
                                                    )}
                                                    {room.isRecording && (
                                                        <span
                                                            className="w-1.5 h-1.5 rounded-full bg-[var(--status-danger)] shrink-0"
                                                            title="Đang ghi hình Dual-Stream"
                                                        />
                                                    )}
                                                </div>
                                            </td>
                                            <td className="ops-mono">{room.primaryAlias}</td>
                                            <td className="rmx-cell--num">{room.participantCount}</td>
                                            <td className="ops-tabular">{startLabel}</td>
                                        </tr>
                                    );
                                })}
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
                    ariaLabel="Menu ngữ cảnh phòng họp"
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
                    title="Kết thúc Cuộc họp (Terminate Conference)"
                    message={`Xác nhận ngắt toàn bộ điểm cầu và kết thúc cuộc họp "${terminateRoom.name}" (${terminateRoom.primaryAlias})?`}
                    confirmLabel="Kết thúc cuộc họp"
                    danger
                    onCancel={() => setTerminateRoom(null)}
                    onConfirm={() => {
                        const target = terminateRoom;
                        setTerminateRoom(null);
                        void runRoomOp(
                            () => opsApi.endConference(target.primaryAlias),
                            `Đã kết thúc cuộc họp ${target.name}`
                        );
                    }}
                />
            )}
        </aside>
    );
};

export const ClusterSidebar = memo(ClusterSidebarComponent);
