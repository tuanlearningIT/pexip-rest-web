import { memo, type FC } from 'react';
import { Radio, ShieldCheck } from 'lucide-react';
import type { ParticipantSyncState } from '@/types/pexip';

interface SessionStatusBarProps {
    nodeLabel: string;
    role: string;
    selfUuid: string;
    token: string;
    sseConnected: boolean;
    sseRetryCount?: number;
    syncState?: ParticipantSyncState;
}

export const SessionStatusBar: FC<SessionStatusBarProps> = memo(
    ({ nodeLabel, role, selfUuid, token, sseConnected, sseRetryCount = 0, syncState }) => (
        <div className="mt-[11px] pt-2.5 border-t border-[var(--border-subtle)] flex justify-between items-center flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
                <span className="ops-badge">
                    Node: <b className="text-[var(--text-accent)]">{nodeLabel}</b>
                </span>
                <span className="ops-badge ops-badge--amber">
                    <ShieldCheck size={11} /> {role || 'SESSION'}
                </span>
                <span className="ops-badge ops-mono" title={`Self UUID: ${selfUuid}`}>
                    UUID: {selfUuid.slice(0, 12)}…
                </span>
                <span className="ops-badge ops-mono" title="Session Token">
                    Token: {token.slice(0, 16)}…
                </span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
                <span
                    className={`ops-badge ${
                        sseConnected ? 'ops-badge--emerald' : 'ops-badge--amber'
                    }`}
                >
                    <Radio size={11} className={sseConnected ? 'ops-live-dot' : undefined} />
                    {sseConnected
                        ? 'SSE Realtime Live'
                        : sseRetryCount > 0
                            ? `SSE đang nối lại (lần #${sseRetryCount})...`
                            : 'SSE đang nối lại...'}
                </span>

                {syncState && syncState.status !== 'idle' && (
                    <span
                        className={`ops-badge ops-tabular ${
                            syncState.status === 'syncing' ? 'ops-badge--indigo' : 'ops-badge--sky'
                        }`}
                    >
                        {syncState.status === 'syncing'
                            ? `⟳ Đồng bộ (${syncState.inFlightCount} điểm cầu)...`
                            : `✓ Sync #${syncState.syncCount}: ${syncState.lastSummary?.total ?? 0} điểm cầu` +
                              (syncState.lastSummary &&
                              (syncState.lastSummary.added > 0 ||
                                  syncState.lastSummary.removed > 0 ||
                                  syncState.lastSummary.updated > 0)
                                  ? ` (+${syncState.lastSummary.added}/-${syncState.lastSummary.removed}/~${syncState.lastSummary.updated})`
                                  : '') +
                              (syncState.lastSyncAt ? ` · ${syncState.lastSyncAt}` : '')}
                    </span>
                )}
            </div>
        </div>
    )
);
