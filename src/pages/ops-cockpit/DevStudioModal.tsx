import { lazy, memo, Suspense, useEffect, type FC } from 'react';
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
            <div
                className="ops-panel w-full max-w-[1280px] flex flex-col overflow-hidden shadow-[var(--shadow-popover)]"
                style={{ height: 'calc(86vh / var(--ui-zoom, 1))' }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="h-[var(--modal-header-h)] px-3.5 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-sub)] shrink-0">
                    <div className="flex items-center gap-2">
                        <Code2 size={14} className="text-[var(--text-accent)]" />
                        <strong className="text-[13.5px] text-[var(--text-primary)]">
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
                <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
                    <Suspense fallback={null}>
                        <LazyDevStudioPanel embedded {...panelProps} />
                    </Suspense>
                </div>
            </div>
        </div>
    );
};

export const DevStudioModal = memo(DevStudioModalComponent);
