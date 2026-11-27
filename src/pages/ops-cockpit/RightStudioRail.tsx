import { lazy, memo, Suspense, type FC } from 'react';
import { BookUser, Tv, X } from 'lucide-react';
import type {
    AddressEntry,
    AddressGroup,
    ConferenceTemplate,
    DialTarget,
    Registration,
} from '@contracts/cluster';
import type { LiveMonitorStatus } from '@/hooks/usePexipLiveMonitor';
import type { ActivePresenterInfo } from '@/types/pexip';

const LazyLiveMonitorPanel = lazy(() =>
    import('@/features/monitor/LiveMonitorPanel').then((m) => ({ default: m.LiveMonitorPanel }))
);
const LazyAddressBookDrawer = lazy(() =>
    import('@/features/addressbook/AddressBookDrawer').then((m) => ({ default: m.AddressBookDrawer }))
);

export type RightStudioTab = 'monitor' | 'directory';

interface RightStudioRailProps {
    rightTab: RightStudioTab;
    onSelectTab: (tab: RightStudioTab) => void;
    onCloseRail: () => void;
    backendOnline: boolean;
    isConnected: boolean;
    isLiveMonitorActive: boolean;
    liveMonitorStatus: LiveMonitorStatus;
    liveMonitorError: string | null;
    remoteStream: MediaStream | null;
    presenter: ActivePresenterInfo | null;
    presentationImageUrl: string | null;
    onStartMonitor: () => void;
    onStopMonitor: () => void;
    addressGroups: AddressGroup[];
    addressEntries: AddressEntry[];
    templates: ConferenceTemplate[];
    registrations: Registration[];
    conferenceAlias: string;
    connectedAliases: readonly string[];
    dialingAliases: readonly string[];
    disconnectedAliases: readonly string[];
    busy: boolean;
    onCloseDirectory: () => void;
    onDialTarget: (target: DialTarget) => void;
    onStartTemplate: (templateId: string) => void;
}

const RightStudioRailComponent: FC<RightStudioRailProps> = ({
    rightTab,
    onSelectTab,
    onCloseRail,
    backendOnline,
    isConnected,
    isLiveMonitorActive,
    liveMonitorStatus,
    liveMonitorError,
    remoteStream,
    presenter,
    presentationImageUrl,
    onStartMonitor,
    onStopMonitor,
    addressGroups,
    addressEntries,
    templates,
    registrations,
    conferenceAlias,
    connectedAliases,
    dialingAliases,
    disconnectedAliases,
    busy,
    onCloseDirectory,
    onDialTarget,
    onStartTemplate,
}) => (
    <aside className="cockpit-right" aria-label="Màn hình giám sát và danh bạ">
        <div className="ops-workbench-tabs" style={{ paddingRight: 6 }}>
            <button
                type="button"
                onClick={() => onSelectTab('monitor')}
                className={`ops-workbench-tab${rightTab === 'monitor' ? ' ops-workbench-tab--active' : ''}`}
            >
                <Tv size={13} />
                <span>Giám sát</span>
                {isLiveMonitorActive && (
                    <span
                        className="ops-live-dot"
                        style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            backgroundColor: 'var(--status-success)',
                        }}
                    />
                )}
            </button>

            {backendOnline && (
                <button
                    type="button"
                    onClick={() => onSelectTab('directory')}
                    className={`ops-workbench-tab${rightTab === 'directory' ? ' ops-workbench-tab--active' : ''}`}
                >
                    <BookUser size={13} />
                    <span>Danh bạ &amp; Mẫu</span>
                </button>
            )}

            <button
                type="button"
                onClick={onCloseRail}
                className="ops-icon-btn"
                style={{ marginLeft: 'auto', width: 24, height: 24 }}
                title="Ẩn cột phải"
            >
                <X size={13} />
            </button>
        </div>

        <div className="cockpit-right-scroll">
            {rightTab === 'monitor' ? (
                <Suspense fallback={null}>
                    <LazyLiveMonitorPanel
                        embedded
                        connected={isConnected}
                        status={liveMonitorStatus}
                        error={liveMonitorError}
                        remoteStream={remoteStream}
                        presenter={presenter}
                        presentationImageUrl={presentationImageUrl}
                        onStart={onStartMonitor}
                        onStop={onStopMonitor}
                    />
                </Suspense>
            ) : (
                backendOnline && (
                    <Suspense fallback={null}>
                        <LazyAddressBookDrawer
                            embedded
                            addressGroups={addressGroups}
                            addressEntries={addressEntries}
                            templates={templates}
                            registrations={registrations}
                            activeConferenceAlias={conferenceAlias}
                            connectedAliases={connectedAliases}
                            dialingAliases={dialingAliases}
                            disconnectedAliases={disconnectedAliases}
                            busy={busy}
                            onClose={onCloseDirectory}
                            onDialTarget={onDialTarget}
                            onStartTemplate={onStartTemplate}
                        />
                    </Suspense>
                )
            )}
        </div>
    </aside>
);

export const RightStudioRail = memo(RightStudioRailComponent);
