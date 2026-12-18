import { lazy, memo, Suspense, type ComponentProps, type FC } from 'react';
import { SlidersHorizontal, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DialTarget, OpsParticipant, Role } from '@contracts/cluster';
import type { MeetingOpsToolbar } from '@/features/ops-toolbar/MeetingOpsToolbar';
import { ParticipantGroupPanel } from '@/features/participants/ParticipantGroupPanel';
import type { PexipParticipant, RoomSlotsSnapshot } from '@/types/layout';
import type {
    ActivePresenterInfo,
    BatchParticipantAction,
    BatchProgressState,
    ClusterRoomOverview,
    MeetingPreset,
    ParticipantQosSummary,
    TransferringState,
} from '@/types/pexip';

type OpsToolbarProps = ComponentProps<typeof MeetingOpsToolbar>;

const LazyMeetingOpsToolbar = lazy(() =>
    import('@/features/ops-toolbar/MeetingOpsToolbar').then((m) => ({ default: m.MeetingOpsToolbar }))
);

export type WorkbenchTab = 'participants' | 'ops';

export interface RoomWorkbenchSectionProps {
    workbenchTab: WorkbenchTab;
    opsTabMounted: boolean;
    onSelectParticipantsTab: () => void;
    onSelectOpsTab: () => void;
    isActive: boolean;
    isConnected: boolean;
    backendOnline: boolean;
    canControlSlots: boolean;
    participantsBusy: boolean;
    participantsLoading?: boolean;
    opsToolbarBusy: boolean;
    visibleParticipants: PexipParticipant[];
    visibleOpsParticipants: OpsParticipant[];
    optimisticDialing: readonly DialTarget[];
    disconnectedCount: number;
    snapshot: RoomSlotsSnapshot | null;
    currentView: string;
    pinnedSlotMap: Record<number, string>;
    conferenceStatus: OpsToolbarProps['conferenceStatus'];
    presenter: ActivePresenterInfo | null;
    conferenceAlias: string;
    nodeAddress?: string;
    token?: string;
    availableRooms: ClusterRoomOverview[];
    batchProgress: BatchProgressState | null;
    transferringState?: TransferringState | null;
    recentlyArrivedUuids?: ReadonlySet<string>;
    qosEnabled: boolean;
    qosLoading: boolean;
    hasMgmtAuth: boolean;
    qosByUuid: Record<string, ParticipantQosSummary>;
    onToggleQos: () => void;
    onBatchAction: (uuids: string[], action: BatchParticipantAction) => void;
    onBatchTransfer: (uuids: string[], targetAlias: string, role: 'guest' | 'chair') => void;
    onToggleSpotlight: (uuid: string, enabled: boolean) => void;
    onQuickPinSlot?: (uuid: string, targetSlotIndex: number) => void;
    onCancelDialing?: (alias: string) => void;
    onReconnectParticipants?: (uuids: string[]) => void;
    onRemoveKeptParticipants?: (uuids: string[]) => void;
    onSetRoleParticipants?: (uuids: string[], role: Role) => void;
    onOpenInvite?: () => void;
    onGrantFloor?: (uuid: string) => void;
    onSetBanner: OpsToolbarProps['onSetBanner'];
    onSetClock: OpsToolbarProps['onSetClock'];
    onGetClock: OpsToolbarProps['onGetClock'];
    onDialOut: OpsToolbarProps['onDialOut'];
    onToggleLock: OpsToolbarProps['onToggleLock'];
    onToggleMuteGuests: OpsToolbarProps['onToggleMuteGuests'];
    onToggleGuestsCanPresent: OpsToolbarProps['onToggleGuestsCanPresent'];
    onStopPresentation: OpsToolbarProps['onStopPresentation'];
    onApplyPreset: (preset: MeetingPreset, dialContacts: boolean) => void;
}

const RoomWorkbenchSectionComponent: FC<RoomWorkbenchSectionProps> = ({
    workbenchTab,
    opsTabMounted,
    onSelectParticipantsTab,
    onSelectOpsTab,
    isActive,
    isConnected,
    backendOnline,
    canControlSlots,
    participantsBusy,
    participantsLoading = false,
    opsToolbarBusy,
    visibleParticipants,
    visibleOpsParticipants,
    optimisticDialing,
    disconnectedCount,
    snapshot,
    currentView,
    pinnedSlotMap,
    conferenceStatus,
    presenter,
    conferenceAlias,
    nodeAddress,
    token,
    availableRooms,
    batchProgress,
    transferringState = null,
    recentlyArrivedUuids,
    qosEnabled,
    qosLoading,
    hasMgmtAuth,
    qosByUuid,
    onToggleQos,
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
    onSetBanner,
    onSetClock,
    onGetClock,
    onDialOut,
    onToggleLock,
    onToggleMuteGuests,
    onToggleGuestsCanPresent,
    onStopPresentation,
    onApplyPreset,
}) => {
    const { t } = useTranslation();

    return (
        <section
            className="bg-[var(--surface-panel)] min-w-0 flex flex-col shrink-0 flex-1 min-h-[180px] overflow-hidden"
        >
            <div className="ops-workbench-tabs" role="tablist">
                <button
                    type="button"
                    role="tab"
                    aria-selected={workbenchTab === 'participants'}
                    onClick={onSelectParticipantsTab}
                    className={`ops-workbench-tab${workbenchTab === 'participants' ? ' ops-workbench-tab--active' : ''}`}
                >
                    <Users size={13} aria-hidden="true" />
                    <span>{t('room.workbenchTabParticipants')}</span>
                    <span className="ops-badge ops-badge--sky ops-tabular">{visibleParticipants.length}</span>
                    {disconnectedCount > 0 && (
                        <span className="ops-badge ops-badge--red ops-tabular">
                            {t('room.disconnectedBadge', { count: disconnectedCount })}
                        </span>
                    )}
                </button>

                {canControlSlots && (
                    <button
                        type="button"
                        role="tab"
                        aria-selected={workbenchTab === 'ops'}
                        onClick={onSelectOpsTab}
                        className={`ops-workbench-tab${workbenchTab === 'ops' ? ' ops-workbench-tab--active' : ''}`}
                    >
                        <SlidersHorizontal size={13} aria-hidden="true" />
                        <span>{t('room.workbenchTabOps')}</span>
                        {qosEnabled && <span className="ops-badge ops-badge--emerald">QoS</span>}
                    </button>
                )}
            </div>

        <div
            className={`flex-1 min-h-0 flex flex-col ${
                workbenchTab === 'participants' ? 'overflow-hidden' : 'px-2.5 py-2 overflow-y-auto'
            }`}
        >
            {workbenchTab === 'participants' && (
                <ParticipantGroupPanel
                    embedded
                    participants={visibleParticipants}
                    opsParticipants={visibleOpsParticipants}
                    optimisticDialing={optimisticDialing}
                    snapshot={snapshot}
                    isTabActive={isActive}
                    canControl={canControlSlots}
                    busy={participantsBusy}
                    loading={participantsLoading}
                    batchProgress={batchProgress}
                    transferringState={transferringState}
                    recentlyArrivedUuids={recentlyArrivedUuids}
                    qosByUuid={qosByUuid}
                    availableRooms={availableRooms}
                    currentAlias={conferenceAlias}
                    nodeAddress={nodeAddress}
                    token={token}
                    onBatchAction={onBatchAction}
                    onBatchTransfer={onBatchTransfer}
                    onToggleSpotlight={onToggleSpotlight}
                    onQuickPinSlot={isConnected ? onQuickPinSlot : undefined}
                    onCancelDialing={canControlSlots ? onCancelDialing : undefined}
                    onReconnectParticipants={backendOnline && canControlSlots ? onReconnectParticipants : undefined}
                    onRemoveKeptParticipants={backendOnline && canControlSlots ? onRemoveKeptParticipants : undefined}
                    onSetRoleParticipants={backendOnline ? onSetRoleParticipants : undefined}
                    onOpenInvite={canControlSlots ? onOpenInvite : undefined}
                    onGrantFloor={canControlSlots ? onGrantFloor : undefined}
                />
            )}

            {opsTabMounted && canControlSlots && (
                <div className={workbenchTab === 'ops' ? 'block' : 'hidden'}>
                    <Suspense fallback={null}>
                        <LazyMeetingOpsToolbar
                            embedded
                            canControl={canControlSlots}
                            busy={opsToolbarBusy}
                            currentLayout={snapshot?.layout || currentView}
                            pinnedSlotMap={pinnedSlotMap}
                            conferenceStatus={conferenceStatus}
                            presenter={presenter}
                            qosEnabled={qosEnabled}
                            qosLoading={qosLoading}
                            hasMgmtAuth={hasMgmtAuth}
                            onToggleQos={onToggleQos}
                            onSetBanner={onSetBanner}
                            onSetClock={onSetClock}
                            onGetClock={onGetClock}
                            onDialOut={onDialOut}
                            onToggleLock={onToggleLock}
                            onToggleMuteGuests={onToggleMuteGuests}
                            onToggleGuestsCanPresent={onToggleGuestsCanPresent}
                            onStopPresentation={onStopPresentation}
                            onApplyPreset={onApplyPreset}
                        />
                    </Suspense>
                </div>
            )}
        </div>
        </section>
    );
};

export const RoomWorkbenchSection = memo(RoomWorkbenchSectionComponent);
