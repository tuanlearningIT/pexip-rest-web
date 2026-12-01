import { lazy, memo, Suspense, useEffect, type CSSProperties, type FC } from 'react';
import { Code2, X } from 'lucide-react';
import type { PexipParticipant } from '@/types/layout';
import type { ApiEndpointDef, HttpMethod, SseEventRecord } from '@/types/pexip';

const LazyDevStudioPanel = lazy(() =>
    import('@/features/dev-studio/DevStudioPanel').then((m) => ({ default: m.DevStudioPanel }))
);

export interface DevStudioModalProps {
    roomTitle: string;
    participants: PexipParticipant[];
    selectedUuid: string;
    setSelectedUuid: (uuid: string) => void;
    breakoutUuid: string;
    setBreakoutUuid: (uuid: string) => void;
    selectedApi: ApiEndpointDef;
    onSelectEndpoint: (ep: ApiEndpointDef) => void;
    customMethod: HttpMethod;
    setCustomMethod: (m: HttpMethod) => void;
    customPath: string;
    setCustomPath: (p: string) => void;
    requestBody: string;
    setRequestBody: (b: string) => void;
    lastResponse: string;
    loading: boolean;
    mgmtNode: string;
    subscribeSseEvents: (listener: () => void) => () => void;
    getSseEventsSnapshot: () => SseEventRecord[];
    onExecuteEndpoint: () => void;
    onClearSseEvents: () => void;
    onClose: () => void;
}

const DevStudioModalComponent: FC<DevStudioModalProps> = ({
    roomTitle,
    onClose,
    ...panelProps
}) => {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div
            className="ops-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-label={`Dev Studio — ${roomTitle}`}
            onClick={onClose}
        >
            <div className="ops-panel" style={styles.modal} onClick={(e) => e.stopPropagation()}>
                <div style={styles.header}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Code2 size={14} color="var(--text-accent)" />
                        <strong style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                            Dev Studio (API &amp; SSE) — {roomTitle}
                        </strong>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="ops-btn ops-btn--xs"
                        aria-label="Đóng Dev Studio"
                    >
                        <X size={13} /> Esc
                    </button>
                </div>
                <div style={styles.body}>
                    <Suspense fallback={null}>
                        <LazyDevStudioPanel embedded {...panelProps} />
                    </Suspense>
                </div>
            </div>
        </div>
    );
};

export const DevStudioModal = memo(DevStudioModalComponent);

const styles: Record<string, CSSProperties> = {
    modal: {
        width: '100%',
        maxWidth: 1280,
        height: 'calc(86vh / var(--ui-zoom, 1))',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 'var(--shadow-popover)',
    },
    header: {
        height: 'var(--modal-header-h)',
        padding: '0 14px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--border-subtle)',
        backgroundColor: 'var(--surface-sub)',
        flexShrink: 0,
    },
    body: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        padding: 14,
    },
};
