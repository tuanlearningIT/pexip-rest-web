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

type DockTab = 'addressbook' | 'monitor' | 'transcript';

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
    const { isNarrowViewport } = useViewportTier();
    const [dockTab, setDockTab] = useState<DockTab>('addressbook');

    if (isNarrowViewport) {
        const activeTab: DockTab = !backendOnline ? 'monitor' : dockTab;
        return (
            <aside className="cockpit-right" aria-label="Giám sát trực tiếp và Danh bạ">
                <div style={styles.dockTabBar}>
                    <div style={styles.dockTabGroup} role="tablist" aria-label="Công cụ điều hành">
                        {backendOnline && (
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'addressbook'}
                                onClick={() => setDockTab('addressbook')}
                                className={`ops-workbench-tab${activeTab === 'addressbook' ? ' ops-workbench-tab--active' : ''}`}
                                style={styles.dockTabBtn}
                            >
                                <BookUser size={12} />
                                <span>Danh bạ</span>
                            </button>
                        )}
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'monitor'}
                            onClick={() => setDockTab('monitor')}
                            className={`ops-workbench-tab${activeTab === 'monitor' ? ' ops-workbench-tab--active' : ''}`}
                            style={styles.dockTabBtn}
                        >
                            <Monitor size={12} />
                            <span>Giám sát</span>
                            {liveMonitorStatus === 'live' && <span className="ops-dot ops-dot--sm ops-dot--connected" />}
                        </button>
                        {backendOnline && (
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'transcript'}
                                onClick={() => setDockTab('transcript')}
                                className={`ops-workbench-tab${activeTab === 'transcript' ? ' ops-workbench-tab--active' : ''}`}
                                style={styles.dockTabBtn}
                            >
                                <Captions size={12} />
                                <span>Transcript</span>
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onCloseRail}
                        className="ops-icon-btn"
                        style={{ width: 24, height: 24, border: 'none' }}
                        title="Thu gọn thanh Giám sát & Danh bạ"
                    >
                        <X size={13} />
                    </button>
                </div>

                {/* Giữ LiveMonitorPanel mounted để không ngắt luồng WebRTC khi chuyển sang tab Danh bạ */}
                <div style={{ ...styles.dockPane, display: activeTab === 'monitor' ? 'flex' : 'none' }}>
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
                    <div style={{ ...styles.dockPane, display: activeTab === 'transcript' ? 'flex' : 'none' }}>
                        <LiveTranscriptPanel
                            conferenceAlias={conferenceAlias}
                            participants={participants}
                            recorderEnabled={recorderEnabled}
                            canControl={canControl}
                        />
                    </div>
                )}

                {backendOnline && (
                    <div style={{ ...styles.dockPane, display: activeTab === 'addressbook' ? 'flex' : 'none' }}>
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
                )}
            </aside>
        );
    }

    return (
        <aside className="cockpit-right" aria-label="Giám sát trực tiếp và Danh bạ">
            {/* NỬA TRÊN (GỌN): Giám sát trực tiếp */}
            <div style={styles.monitorSection}>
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

            {/* TRANSCRIPT TRỰC TIẾP (chỉ hoạt động khi phòng đang ghi hình REC) */}
            {backendOnline && (
                <div style={styles.monitorSection}>
                    <LiveTranscriptPanel
                        conferenceAlias={conferenceAlias}
                        participants={participants}
                        recorderEnabled={recorderEnabled}
                        canControl={canControl}
                    />
                </div>
            )}

            {/* NỬA DƯỚI (FLEX: 1, CUỘN ĐỘC LẬP): Danh bạ & Mẫu họp */}
            {backendOnline && (
                <div style={styles.addressSection}>
                    <div className="rmx-pane-header">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                            <BookUser size={11} />
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                Danh bạ &amp; Mẫu họp
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={onCloseRail}
                            className="ops-icon-btn"
                            style={{ width: 20, height: 20, border: 'none' }}
                            title="Ẩn cột Giám sát & Danh bạ"
                        >
                            <X size={12} />
                        </button>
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
        borderBottom: '1px solid var(--border-default)',
        flexShrink: 0,
        backgroundColor: 'var(--surface-panel)',
    },
    addressSection: {
        flex: '1 0 240px',
        minHeight: 240,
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
    dockTabBar: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 4,
        padding: '0 6px',
        backgroundColor: 'var(--surface-sub)',
        borderBottom: '1px solid var(--border-subtle)',
        flexShrink: 0,
    },
    dockTabGroup: {
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        overflowX: 'auto',
        minWidth: 0,
    },
    dockTabBtn: {
        height: 30,
        padding: '0 8px',
        fontSize: 11.5,
    },
    dockPane: {
        flex: 1,
        minHeight: 0,
        flexDirection: 'column',
        overflowY: 'auto',
        backgroundColor: 'var(--surface-panel)',
    },
};
