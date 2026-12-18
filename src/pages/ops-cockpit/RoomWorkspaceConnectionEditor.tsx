import type { FC } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ConnectionBar } from '@/features/workspace/connection/ConnectionBar';
import type {
    ParticipantSyncState,
    SessionDisconnectNotice,
} from '@/types/pexip';

interface SharedConnectionEditorProps {
    draftNode: string;
    setDraftNode: (v: string) => void;
    draftAlias: string;
    setDraftAlias: (v: string) => void;
    draftDisplayName: string;
    setDraftDisplayName: (v: string) => void;
    draftPin: string;
    setDraftPin: (v: string) => void;
    connectedNode: string;
    selfUuid: string;
    role: string;
    sseConnected: boolean;
    loading: boolean;
    mgmtNode: string;
    onRequestToken: () => void;
    onToggleSSE: () => void;
    onResyncSSE: () => void;
    onReleaseToken: () => void;
}

export const RoomConnectionEditorBanner: FC<
    SharedConnectionEditorProps & { onClose: () => void }
> = ({
    draftNode,
    setDraftNode,
    draftAlias,
    setDraftAlias,
    draftDisplayName,
    setDraftDisplayName,
    draftPin,
    setDraftPin,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    loading,
    mgmtNode,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
    onClose,
}) => {
    const { t } = useTranslation();

    return (
        <div className="flex flex-col gap-1.5 pt-1.5 px-3 pb-1 bg-[var(--surface-sub)] border-b border-[var(--border-subtle)]">
            <div className="flex items-center justify-between gap-2">
                <span className="text-[length:var(--text-xs)] font-bold text-[var(--text-secondary)]">
                    {t('room.connectionFormHeader')}
                </span>
                <button
                    type="button"
                    onClick={onClose}
                    className="ops-icon-btn w-[var(--ctrl-xs)] h-[var(--ctrl-xs)]"
                    title={t('room.closeConnEditor')}
                    aria-label={t('room.closeConnEditor')}
                >
                    <X size={13} />
                </button>
            </div>
        <ConnectionBar
            nodeAddress={draftNode}
            setNodeAddress={setDraftNode}
            conferenceAlias={draftAlias}
            setConferenceAlias={setDraftAlias}
            displayName={draftDisplayName}
            setDisplayName={setDraftDisplayName}
            pin={draftPin}
            setPin={setDraftPin}
            token=""
            connectedNode={connectedNode}
            selfUuid={selfUuid}
            role={role}
            sseConnected={sseConnected}
            loading={loading}
            mgmtNode={mgmtNode}
            onRequestToken={onRequestToken}
            onToggleSSE={onToggleSSE}
            onResyncSSE={onResyncSSE}
            onReleaseToken={onReleaseToken}
        />
        </div>
    );
};

export const RoomDisconnectedConnectView: FC<
    SharedConnectionEditorProps & {
        token: string;
        sseRetryCount: number;
        reconnectingAttempt: number;
        syncState: ParticipantSyncState;
        connectError: string | null;
        onDismissConnectError: () => void;
        disconnectNotice: SessionDisconnectNotice | null;
        onDismissDisconnectNotice: () => void;
    }
> = ({
    draftNode,
    setDraftNode,
    draftAlias,
    setDraftAlias,
    draftDisplayName,
    setDraftDisplayName,
    draftPin,
    setDraftPin,
    token,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    sseRetryCount,
    reconnectingAttempt,
    syncState,
    loading,
    mgmtNode,
    connectError,
    onDismissConnectError,
    disconnectNotice,
    onDismissDisconnectNotice,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
}) => {
    const { t } = useTranslation();

    return (
        <div className="flex-1 flex items-center justify-center p-5 overflow-y-auto">
            <div className="w-full max-w-[880px] flex flex-col gap-2.5">
                <div className="flex flex-col gap-[3px] pl-0.5">
                    <strong className="text-[15px] text-[var(--text-primary)]">
                        {t('room.disconnectedTitle')}
                    </strong>
                    <span className="text-[12px] text-[var(--text-muted)]">
                        {t('room.disconnectedSubtitle')}
                    </span>
                </div>
                {connectError && (
                    <div className="flex items-center gap-2 px-2.5 py-[7px] bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] text-[11.5px] font-medium shrink-0">
                        <AlertCircle size={14} className="shrink-0" />
                        <span className="flex-1 min-w-0">
                            {t('room.connectErrorPrefix', { error: connectError })}
                        </span>
                        <button
                            type="button"
                            onClick={onDismissConnectError}
                            className="ops-icon-btn w-5 h-5 border-0"
                            title={t('common.closeNotification')}
                        >
                            <X size={12} />
                        </button>
                    </div>
                )}
            <ConnectionBar
                nodeAddress={draftNode}
                setNodeAddress={setDraftNode}
                conferenceAlias={draftAlias}
                setConferenceAlias={setDraftAlias}
                displayName={draftDisplayName}
                setDisplayName={setDraftDisplayName}
                pin={draftPin}
                setPin={setDraftPin}
                token={token}
                connectedNode={connectedNode}
                selfUuid={selfUuid}
                role={role}
                sseConnected={sseConnected}
                sseRetryCount={sseRetryCount}
                reconnectingAttempt={reconnectingAttempt}
                syncState={syncState}
                loading={loading}
                mgmtNode={mgmtNode}
                disconnectNotice={disconnectNotice}
                onDismissDisconnectNotice={onDismissDisconnectNotice}
                onRequestToken={onRequestToken}
                onToggleSSE={onToggleSSE}
                onResyncSSE={onResyncSSE}
                onReleaseToken={onReleaseToken}
            />
            </div>
        </div>
    );
};
