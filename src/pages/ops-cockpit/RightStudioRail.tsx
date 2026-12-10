import { memo, useState, type FC } from 'react';
import { Captions, Monitor, X } from 'lucide-react';
import type { DialTarget } from '@contracts/cluster';
import { PaneRowResizer } from '@/components/PaneRowResizer';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { AddressBookDrawer } from '@/features/addressbook/AddressBookDrawer';
import { LiveMonitorPanel } from '@/features/monitor/LiveMonitorPanel';
import { LiveTranscriptPanel } from '@/features/monitor/LiveTranscriptPanel';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';
import { useResizablePaneHeight } from '@/hooks/useResizablePaneHeight';
import type { PexipParticipant } from '@/types/layout';
import type { ActivePresenterInfo } from '@/types/pexip';

const MONITOR_PANE_HEIGHT_KEY = 'pexip_ops_right_monitor_pane_h_v1';

interface RightStudioRailProps {
    onCloseRail: () => void;
    backendOnline: boolean;
    recorderEnabled: boolean;
    isConnected: boolean;
    canControl: boolean;
    participants: readonly PexipParticipant[];
    liveMonitorStatus: LiveMonitorStatus;
    liveMonitorError: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationStream: MediaStream | null;
    onStartMonitor: () => void;
    onStopMonitor: () => void;
    conferenceAlias: string;
    isRoomActiveOnCluster?: boolean;
    connectedAliases: readonly string[];
    dialingAliases: readonly string[];
    disconnectedAliases: readonly string[];
    busy: boolean;
    onDialTarget: (target: DialTarget) => void;
    onCancelDialing?: (alias: string) => void;
    onStartTemplate: (templateId: string) => void;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
    onCloseRail,
    backendOnline,
    recorderEnabled,
    isConnected,
    canControl,
    participants,
    liveMonitorStatus,
    liveMonitorError,
    remoteStream,
    presenter,
    presentationStream,
    onStartMonitor,
    onStopMonitor,
    conferenceAlias,
    isRoomActiveOnCluster = false,
    connectedAliases,
    dialingAliases,
    disconnectedAliases,
    busy,
    onDialTarget,
    onCancelDialing,
    onStartTemplate,
}) => {
    const { addressGroups, addressEntries, templates, registrations } = useOpsDirectory();
    const [topTab, setTopTab] = useState<'monitor' | 'transcript'>('monitor');
    const {
        paneRef: topPaneRef,
        height: topPaneHeight,
        startResize: startResizeTopPane,
        resetHeight: resetTopPaneHeight,
    } = useResizablePaneHeight<HTMLDivElement>({ storageKey: MONITOR_PANE_HEIGHT_KEY });
    const topPaneStyle = topPaneHeight !== null ? { height: topPaneHeight } : undefined;

    const showMonitor = topTab === 'monitor' || !backendOnline;
    const showTranscript = backendOnline && topTab === 'transcript';

    return (
        <aside className="cockpit-right" aria-label="Giám sát trực tiếp và Danh bạ">
            {backendOnline ? (
                <div className="flex items-center gap-1 p-0.5 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] shrink-0 min-w-0">
                    <div className="ops-segmented flex-1 min-w-0">
                        <button
                            type="button"
                            onClick={() => setTopTab('monitor')}
                            title="Giám sát"
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1.5 py-[2px] gap-1 inline-flex items-center justify-center overflow-hidden${
                                topTab === 'monitor' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            <Monitor size={11} className="shrink-0" />
                            <span className="truncate">Giám sát</span>
                            {liveMonitorStatus === 'live' && (
                                <span className="ops-dot ops-dot--sm ops-dot--connected shrink-0" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTopTab('transcript')}
                            title="Transcript"
                            className={`ops-segmented__btn flex-1 min-w-0 text-[10.5px] px-1.5 py-[2px] gap-1 inline-flex items-center justify-center overflow-hidden${
                                topTab === 'transcript' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            <Captions size={11} className="shrink-0" />
                            <span className="truncate">Transcript</span>
                        </button>
                    </div>
                    <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0 shrink-0"
                            title="Đóng bảng Giám sát & Danh bạ"
                            aria-label="Đóng bảng Giám sát và Danh bạ"
                        >
                            <X size={13} />
                        </button>
                </div>
            ) : (
                <div className="rmx-pane-header">
                    <span className="whitespace-nowrap">Giám sát trực tiếp</span>
                    <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0 shrink-0"
                            title="Đóng bảng Giám sát"
                            aria-label="Đóng bảng Giám sát"
                        >
                            <X size={13} />
                        </button>
                </div>
            )}

            {/* Giữ LiveMonitorPanel luôn mounted để không ngắt WebRTC khi chuyển tab */}
            <div
                ref={showMonitor ? topPaneRef : undefined}
                style={topPaneStyle}
                className={`shrink-0 overflow-hidden bg-[var(--surface-panel)] ${
                    showMonitor ? 'flex flex-col' : 'hidden'
                }`}
            >
                <LiveMonitorPanel
                    embedded
                    fillHeight={topPaneHeight !== null}
                    connected={isConnected}
                    conferenceAlias={conferenceAlias}
                    isRoomActiveOnCluster={isRoomActiveOnCluster}
                    status={liveMonitorStatus}
                    error={liveMonitorError}
                    remoteStream={remoteStream}
                    presenter={presenter}
                    presentationStream={presentationStream}
                    onStart={onStartMonitor}
                    onStop={onStopMonitor}
                />
            </div>

            {backendOnline && (
                <div
                    ref={showTranscript ? topPaneRef : undefined}
                    style={topPaneStyle}
                    className={`shrink-0 overflow-hidden bg-[var(--surface-panel)] ${
                        showTranscript ? 'flex flex-col' : 'hidden'
                    }`}
                >
                    <LiveTranscriptPanel
                        conferenceAlias={conferenceAlias}
                        participants={participants}
                        recorderEnabled={recorderEnabled}
                        canControl={canControl}
                        fillHeight={topPaneHeight !== null}
                    />
                </div>
            )}

            <PaneRowResizer
                label="Kéo để đổi chiều cao khung Giám sát"
                onPointerDown={startResizeTopPane}
                onReset={resetTopPaneHeight}
            />

            {backendOnline && (
                <div className="flex-1 basis-0 min-h-[60px] flex flex-col overflow-hidden bg-[var(--surface-panel)]">
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                        <AddressBookDrawer
                            embedded
                            canControl={canControl}
                            addressGroups={addressGroups}
                            addressEntries={addressEntries}
                            templates={templates}
                            registrations={registrations}
                            activeConferenceAlias={conferenceAlias}
                            connectedAliases={connectedAliases}
                            dialingAliases={dialingAliases}
                            disconnectedAliases={disconnectedAliases}
                            busy={busy}
                            onClose={onCloseRail}
                            onDialTarget={onDialTarget}
                            onCancelDialing={onCancelDialing}
                            onStartTemplate={onStartTemplate}
                        />
                    </div>
                </div>
            )}
        </aside>
    );
};

export const RightStudioRail = memo(RightStudioRailComponent);
