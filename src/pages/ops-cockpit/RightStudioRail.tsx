import { memo, type CSSProperties, type FC } from 'react';
import { BookUser, X } from 'lucide-react';
import type { DialTarget } from '@contracts/cluster';
import { useOpsDirectory } from '@/context/OpsBackendContext';
import { AddressBookDrawer } from '@/features/addressbook/AddressBookDrawer';
import { LiveMonitorPanel } from '@/features/monitor/LiveMonitorPanel';
import type {
    LiveMonitorStatus,
    PresentationStreamStatus,
} from '@/hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '@/types/pexip';

interface RightStudioRailProps {
    onCloseRail: () => void;
    backendOnline: boolean;
    isConnected: boolean;
    canControl: boolean;
    liveMonitorStatus: LiveMonitorStatus;
    liveMonitorError: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationStream: MediaStream | null;
    presentationStatus: PresentationStreamStatus;
    presentationError: string | null;
    onStartMonitor: () => void;
    onStopMonitor: () => void;
    onStartPresentationStream: () => void;
    onStopPresentationStream: () => void;
    conferenceAlias: string;
    connectedAliases: readonly string[];
    dialingAliases: readonly string[];
    disconnectedAliases: readonly string[];
    busy: boolean;
    onDialTarget: (target: DialTarget) => void;
    onStartTemplate: (templateId: string) => void;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
    onCloseRail,
    backendOnline,
    isConnected,
    canControl,
    liveMonitorStatus,
    liveMonitorError,
    remoteStream,
    presenter,
    presentationStream,
    presentationStatus,
    presentationError,
    onStartMonitor,
    onStopMonitor,
    onStartPresentationStream,
    onStopPresentationStream,
    conferenceAlias,
    connectedAliases,
    dialingAliases,
    disconnectedAliases,
    busy,
    onDialTarget,
    onStartTemplate,
}) => {
    const { addressGroups, addressEntries, templates, registrations } = useOpsDirectory();

    return (
        <aside className="cockpit-right" aria-label="Giám sát trực tiếp và Danh bạ">
            {/* NỬA TRÊN (GỌN): Giám sát trực tiếp */}
            <div style={styles.monitorSection}>
                <LiveMonitorPanel
                    embedded
                    connected={isConnected}
                    status={liveMonitorStatus}
                    error={liveMonitorError}
                    remoteStream={remoteStream}
                    presenter={presenter}
                    presentationStream={presentationStream}
                    presentationStatus={presentationStatus}
                    presentationError={presentationError}
                    onStart={onStartMonitor}
                    onStop={onStopMonitor}
                    onStartPresentationStream={onStartPresentationStream}
                    onStopPresentationStream={onStopPresentationStream}
                />
            </div>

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
};
