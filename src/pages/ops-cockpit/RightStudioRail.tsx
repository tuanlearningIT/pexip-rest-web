import { memo, useState, type CSSProperties, type FC } from 'react';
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
            {/* Segmented Tabs gộp Giám sát & Transcript ở nửa trên để nhường nửa dưới cho Danh bạ */}
            {backendOnline ? (
                <div style={styles.desktopSegmentedBar}>
                    <div className="ops-segmented" style={{ flex: 1 }}>
                        <button
                            type="button"
                            onClick={() => setTopTab('monitor')}
                            className={`ops-segmented__btn${topTab === 'monitor' ? ' ops-segmented__btn--active' : ''}`}
                            style={styles.segBtn}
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
                            className={`ops-segmented__btn${topTab === 'transcript' ? ' ops-segmented__btn--active' : ''}`}
                            style={styles.segBtn}
                        >
                            <Captions size={11} />
                            <span>Transcript</span>
                        </button>
                    </div>
                    {isCompactViewport && (
                        <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn"
                            style={styles.closeBtn}
                            title="Đóng bảng Giám sát & Danh bạ"
                            aria-label="Đóng bảng Giám sát và Danh bạ"
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>
            ) : (
                <div className="rmx-pane-header">
                    <div style={styles.paneTitle}>
                        <Monitor size={12} />
                        <span>Giám sát trực tiếp</span>
                    </div>
                    {isCompactViewport && (
                        <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn"
                            style={styles.closeBtn}
                            title="Đóng bảng Giám sát"
                            aria-label="Đóng bảng Giám sát"
                        >
                            <X size={12} />
                        </button>
                    )}
                </div>
            )}

            {/* Giữ LiveMonitorPanel luôn mounted (chỉ ẩn bằng display:none) để không ngắt WebRTC khi chuyển tab */}
            <div style={{ ...styles.monitorSection, display: showMonitor ? 'block' : 'none' }}>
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
                <div style={{ ...styles.monitorSection, display: showTranscript ? 'block' : 'none' }}>
                    <LiveTranscriptPanel
                        conferenceAlias={conferenceAlias}
                        participants={participants}
                        recorderEnabled={recorderEnabled}
                        canControl={canControl}
                    />
                </div>
            )}

            {backendOnline && (
                <div style={styles.addressSection}>
                    <div className="rmx-pane-header">
                        <div style={styles.paneTitle}>
                            <BookUser size={12} />
                            <span style={styles.paneTitleText}>Danh bạ &amp; Mẫu họp</span>
                        </div>
                    </div>
                    <div style={styles.addressBody}>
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

const styles: Record<string, CSSProperties> = {
    monitorSection: {
        padding: 0,
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
        backgroundColor: 'var(--surface-panel)',
    },
    desktopSegmentedBar: {
        display: 'flex',
        alignItems: 'center',
        gap: 4,
        padding: '6px 6px 5px',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
    },
    segBtn: {
        flex: 1,
        fontSize: 'var(--text-xs)',
        padding: '3px 6px',
        gap: 4,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
    },
    addressSection: {
        flex: '1 1 0',
        minHeight: 180,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        backgroundColor: 'var(--surface-panel)',
    },
    addressBody: {
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    },
    paneTitle: {
        display: 'flex',
        alignItems: 'center',
        gap: 6,
        minWidth: 0,
    },
    paneTitleText: {
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    closeBtn: {
        width: 'var(--ctrl-xs)',
        height: 'var(--ctrl-xs)',
        border: 'none',
    },
};
