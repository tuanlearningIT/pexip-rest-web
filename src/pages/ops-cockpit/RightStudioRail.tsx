import { memo, useState, type FC } from 'react';
import { BookUser, Captions, Monitor, X } from 'lucide-react';
import type { DialTarget } from '@contracts/cluster';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { AddressBookDrawer } from '@/features/addressbook/AddressBookDrawer';
import { LiveMonitorPanel } from '@/features/monitor/LiveMonitorPanel';
import { LiveTranscriptPanel } from '@/features/monitor/LiveTranscriptPanel';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';
import { useViewportTier } from '@/hooks/useViewportTier';
import type { PexipParticipant } from '@/types/layout';
import type { ActivePresenterInfo } from '@/types/pexip';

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
    const { isCompactViewport } = useViewportTier();
    const [topTab, setTopTab] = useState<'monitor' | 'transcript'>('monitor');

    const showMonitor = topTab === 'monitor' || !backendOnline;
    const showTranscript = backendOnline && topTab === 'transcript';

    return (
        <aside className="cockpit-right" aria-label="Giám sát trực tiếp và Danh bạ">
            {backendOnline ? (
                <div className="flex items-center gap-1 p-1.5 pb-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)] shrink-0">
                    <div className="ops-segmented flex-1">
                        <button
                            type="button"
                            onClick={() => setTopTab('monitor')}
                            className={`ops-segmented__btn flex-1 text-[length:var(--text-xs)] px-1.5 py-[3px] gap-1 inline-flex items-center justify-center${
                                topTab === 'monitor' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            <Monitor size={11} />
                            <span>Giám sát</span>
                            {liveMonitorStatus === 'live' && (
                                <span className="ops-dot ops-dot--sm ops-dot--connected" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTopTab('transcript')}
                            className={`ops-segmented__btn flex-1 text-[length:var(--text-xs)] px-1.5 py-[3px] gap-1 inline-flex items-center justify-center${
                                topTab === 'transcript' ? ' ops-segmented__btn--active' : ''
                            }`}
                        >
                            <Captions size={11} />
                            <span>Transcript</span>
                        </button>
                    </div>
                    {isCompactViewport && (
                        <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                            title="Đóng bảng Giám sát & Danh bạ"
                            aria-label="Đóng bảng Giám sát và Danh bạ"
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>
            ) : (
                <div className="rmx-pane-header">
                    <div className="flex items-center gap-1.5 min-w-0">
                        <Monitor size={12} />
                        <span>Giám sát trực tiếp</span>
                    </div>
                    {isCompactViewport && (
                        <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)] border-0"
                            title="Đóng bảng Giám sát"
                            aria-label="Đóng bảng Giám sát"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
            )}

            {/* Giữ LiveMonitorPanel luôn mounted để không ngắt WebRTC khi chuyển tab */}
            <div
                className={`border-b border-[var(--border-subtle)] shrink-0 bg-[var(--surface-panel)] ${
                    showMonitor ? 'block' : 'hidden'
                }`}
            >
                <LiveMonitorPanel
                    embedded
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
                    className={`border-b border-[var(--border-subtle)] shrink-0 bg-[var(--surface-panel)] ${
                        showTranscript ? 'block' : 'hidden'
                    }`}
                >
                    <LiveTranscriptPanel
                        conferenceAlias={conferenceAlias}
                        participants={participants}
                        recorderEnabled={recorderEnabled}
                        canControl={canControl}
                    />
                </div>
            )}

            {backendOnline && (
                <div className="flex-1 basis-0 min-h-[180px] flex flex-col overflow-hidden bg-[var(--surface-panel)]">
                    <div className="rmx-pane-header">
                        <div className="flex items-center gap-1.5 min-w-0">
                            <BookUser size={12} />
                            <span className="truncate">Danh bạ &amp; Mẫu họp</span>
                        </div>
                    </div>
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
