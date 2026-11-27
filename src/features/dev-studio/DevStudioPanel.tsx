import { lazy, memo, Suspense, useState, useSyncExternalStore, type FC } from 'react';
import { ChevronDown, ChevronUp, Code2 } from 'lucide-react';
import { PEXIP_V42_ENDPOINTS } from '../../constants/endpoints';
import type { PexipParticipant } from '../../types/layout';
import type { ApiEndpointDef, HttpMethod, SseEventRecord } from '../../types/pexip';

const LazyEndpointList = lazy(() =>
    import('./EndpointList').then((m) => ({ default: m.EndpointList }))
);
const LazyRequestRunner = lazy(() =>
    import('./RequestRunner').then((m) => ({ default: m.RequestRunner }))
);
const LazySseEventViewer = lazy(() =>
    import('./SseEventViewer').then((m) => ({ default: m.SseEventViewer }))
);

interface DevStudioPanelProps {
    embedded?: boolean;
    participants: PexipParticipant[];
    selectedUuid: string;
    setSelectedUuid: (val: string) => void;
    breakoutUuid: string;
    setBreakoutUuid: (val: string) => void;
    selectedApi: ApiEndpointDef;
    onSelectEndpoint: (ep: ApiEndpointDef) => void;
    customMethod: HttpMethod;
    setCustomMethod: (val: HttpMethod) => void;
    customPath: string;
    setCustomPath: (val: string) => void;
    requestBody: string;
    setRequestBody: (val: string) => void;
    lastResponse: string;
    loading: boolean;
    mgmtNode: string;
    subscribeSseEvents: (listener: () => void) => () => void;
    getSseEventsSnapshot: () => SseEventRecord[];
    onExecuteEndpoint: () => void;
    onClearSseEvents: () => void;
}

const DevStudioPanelComponent: FC<DevStudioPanelProps> = ({
    embedded = false,
    participants,
    selectedUuid,
    setSelectedUuid,
    breakoutUuid,
    setBreakoutUuid,
    selectedApi,
    onSelectEndpoint,
    customMethod,
    setCustomMethod,
    customPath,
    setCustomPath,
    requestBody,
    setRequestBody,
    lastResponse,
    loading,
    mgmtNode,
    subscribeSseEvents,
    getSseEventsSnapshot,
    onExecuteEndpoint,
    onClearSseEvents,
}) => {
    const [open, setOpen] = useState(false);
    const sseEvents = useSyncExternalStore(
        subscribeSseEvents,
        getSseEventsSnapshot,
        getSseEventsSnapshot
    );

    const isOpen = embedded || open;

    const studioGrid = isOpen && (
        <Suspense
            fallback={
                <div
                    style={{
                        marginTop: embedded ? 0 : 12,
                        padding: 18,
                        textAlign: 'center',
                        color: 'var(--text-muted)',
                        fontSize: 12,
                    }}
                >
                    Đang tải API &amp; SSE Developer Studio...
                </div>
            }
        >
            <div className="ops-api-studio" style={{ marginTop: embedded ? 0 : 12 }}>
                <div className="ops-api-grid">
                    <LazyEndpointList
                        endpoints={PEXIP_V42_ENDPOINTS}
                        selectedApi={selectedApi}
                        onSelect={onSelectEndpoint}
                    />
                    <LazyRequestRunner
                        participants={participants}
                        selectedUuid={selectedUuid}
                        setSelectedUuid={setSelectedUuid}
                        breakoutUuid={breakoutUuid}
                        setBreakoutUuid={setBreakoutUuid}
                        method={customMethod}
                        setMethod={setCustomMethod}
                        path={customPath}
                        setPath={setCustomPath}
                        requestBody={requestBody}
                        setRequestBody={setRequestBody}
                        lastResponse={lastResponse}
                        loading={loading}
                        mgmtNode={mgmtNode}
                        onExecute={onExecuteEndpoint}
                    />
                    <LazySseEventViewer events={sseEvents} onClear={onClearSseEvents} />
                </div>
            </div>
                </Suspense>
    );

    if (embedded) return <>{studioGrid}</>;

    return (
        <section className="ops-panel" style={{ padding: '12px 14px', marginTop: 14 }}>
            <div className="ops-panel-header">
                <div className="ops-header-left">
                    <div className="ops-icon-box ops-icon-box--indigo">
                        <Code2 size={14} color="var(--badge-indigo-text)" />
                    </div>
                    <strong style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                        API &amp; SSE Developer Studio
                    </strong>
                    <span className="ops-badge ops-tabular">
                        {PEXIP_V42_ENDPOINTS.length} endpoints · {sseEvents.length} SSE events
                    </span>
                </div>
                <button type="button" onClick={() => setOpen((v) => !v)} className="ops-btn ops-btn--sm">
                    {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    {open ? 'Thu gọn API Studio' : 'Mở API Studio'}
                </button>
            </div>
            {studioGrid}
        </section>
    );
};

export const DevStudioPanel = memo(DevStudioPanelComponent);
