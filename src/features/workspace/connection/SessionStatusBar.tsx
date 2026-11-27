import { memo, type CSSProperties, type FC } from 'react';
import { Radio, ShieldCheck } from 'lucide-react';
import type { ParticipantSyncState } from '../../../types/pexip';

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
        <div style={styles.sessionBar}>
            <div style={styles.group}>
                <span className="ops-badge">
                    Node: <b style={{ color: 'var(--text-accent)' }}>{nodeLabel}</b>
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

            <div style={styles.group}>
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

const styles: Record<string, CSSProperties> = {
    sessionBar: {
        marginTop: 11,
        paddingTop: 10,
        borderTop: '1px solid var(--border-subtle)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
    },
    group: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
};
