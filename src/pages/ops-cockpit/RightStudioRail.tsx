import { lazy, memo, Suspense, useState, type FC } from 'react';
import { Captions, Monitor } from 'lucide-react';
import type { DialTarget } from '@contracts/cluster';
import { PaneRowResizer } from '@/components/PaneRowResizer';
import { StatusDot } from '@/components/StatusDot';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { AddressBookDrawer } from '@/features/addressbook/AddressBookDrawer';
import { LiveMonitorPanel } from '@/features/monitor/LiveMonitorPanel';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';

const LazyLiveTranscriptPanel = lazy(() =>
    import('@/features/monitor/LiveTranscriptPanel').then((m) => ({
        default: m.LiveTranscriptPanel,
    }))
);
import { useResizablePaneHeight } from '@/hooks/useResizablePaneHeight';
import type { PexipParticipant } from '@/types/layout';
import type { ActivePresenterInfo } from '@/types/pexip';

const MONITOR_PANE_HEIGHT_KEY = 'pexip_ops_right_monitor_pane_h_v1';

interface RightStudioRailProps {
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
            <section
                data-rmx-pane="monitor"
                className="flex flex-col shrink-0 min-h-0 overflow-hidden bg-[var(--surface-panel)]"
                aria-label="Giám sát trực tiếp"
            >
                <div className="rmx-pane-header">
                    <span className="whitespace-nowrap">
                        {backendOnline ? 'Giám sát & Transcript' : 'Giám sát trực tiếp'}
                    </span>
                </div>
                {backendOnline && (
                    <div className="ops-workbench-tabs px-1 overflow-hidden">
                        <button
                            type="button"
                            onClick={() => setTopTab('monitor')}
                            title="Giám sát"
                            className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                                topTab === 'monitor' ? ' ops-workbench-tab--active' : ''
                            }`}
                        >
                            <Monitor size={11} className="shrink-0" />
                            <span className="truncate min-w-0">Giám sát</span>
                            {liveMonitorStatus === 'live' && (
                                <StatusDot state="online" size={6} pulse title="Đang phát trực tiếp" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTopTab('transcript')}
                            title="Transcript"
                            className={`ops-workbench-tab flex-1 min-w-0 shrink justify-center h-[24px] px-1 text-[11px]${
                                topTab === 'transcript' ? ' ops-workbench-tab--active' : ''
                            }`}
                        >
                            <Captions size={11} className="shrink-0" />
                            <span className="truncate min-w-0">Transcript</span>
                        </button>
                    </div>
                )}

                {/* Giữ LiveMonitorPanel luôn mounted để không ngắt WebRTC khi chuyển tab */}
                <div
                    ref={showMonitor ? topPaneRef : undefined}
                    style={topPaneStyle}
                    className={`shrink-0 overflow-hidden bg-[var(--surface-panel)] ${showMonitor ? 'flex flex-col' : 'hidden'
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

                {backendOnline && showTranscript && (
                    <div
                        ref={topPaneRef}
                        style={topPaneStyle}
                        className="shrink-0 overflow-hidden bg-[var(--surface-panel)] flex flex-col"
                    >
                        <Suspense fallback={null}>
                            <LazyLiveTranscriptPanel
                                conferenceAlias={conferenceAlias}
                                participants={participants}
                                recorderEnabled={recorderEnabled}
                                canControl={canControl}
                                fillHeight={topPaneHeight !== null}
                            />
                        </Suspense>
                    </div>
                )}
            </section>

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
