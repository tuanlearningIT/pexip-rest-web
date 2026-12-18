import { memo, useState, type FC } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, LogOut, RefreshCw, Settings2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
    ParticipantSyncState,
    SessionDisconnectNotice,
} from '@/types/pexip';
import { ConnectionForm } from './ConnectionForm';
import { SessionStatusBar } from './SessionStatusBar';

interface ConnectionBarProps {
    nodeAddress: string;
    setNodeAddress: (val: string) => void;
    conferenceAlias: string;
    setConferenceAlias: (val: string) => void;
    displayName: string;
    setDisplayName: (val: string) => void;
    pin: string;
    setPin: (val: string) => void;
    token: string;
    connectedNode?: string;
    selfUuid: string;
    role: string;
    sseConnected: boolean;
    sseRetryCount?: number;
    reconnectingAttempt?: number;
    syncState?: ParticipantSyncState;
    loading: boolean;
    mgmtNode?: string;
    disconnectNotice?: SessionDisconnectNotice | null;
    onDismissDisconnectNotice?: () => void;
    onRequestToken: () => void;
    onToggleSSE: () => void;
    onResyncSSE?: () => void;
    onReleaseToken: () => void;
}

const ConnectionBarComponent: FC<ConnectionBarProps> = ({
    nodeAddress,
    setNodeAddress,
    conferenceAlias,
    setConferenceAlias,
    displayName,
    setDisplayName,
    pin,
    setPin,
    token,
    connectedNode,
    selfUuid,
    role,
    sseConnected,
    sseRetryCount = 0,
    reconnectingAttempt = 0,
    syncState,
    loading,
    disconnectNotice = null,
    onDismissDisconnectNotice,
    onRequestToken,
    onToggleSSE,
    onResyncSSE,
    onReleaseToken,
}) => {
    const { t } = useTranslation();
    const [showFormWhenConnected, setShowFormWhenConnected] = useState(false);
    const isConnected = Boolean(token);
    const showFullForm = !isConnected || showFormWhenConnected;

    return (
        <section
            className={`ops-panel mb-2.5 ${
                isConnected && !showFormWhenConnected ? 'px-3 py-2' : 'px-3.5 py-3'
            }`}
        >
            {showFullForm && (
                <ConnectionForm
                    nodeAddress={nodeAddress}
                    setNodeAddress={setNodeAddress}
                    conferenceAlias={conferenceAlias}
                    setConferenceAlias={setConferenceAlias}
                    displayName={displayName}
                    setDisplayName={setDisplayName}
                    pin={pin}
                    setPin={setPin}
                    token={token}
                    sseConnected={sseConnected}
                    loading={loading}
                    onRequestToken={onRequestToken}
                    onToggleSSE={onToggleSSE}
                    onResyncSSE={onResyncSSE}
                    onReleaseToken={onReleaseToken}
                />
            )}

            {disconnectNotice && !token && (
                <div className="mt-2.5 px-[11px] py-2 bg-[var(--badge-amber-bg)] border border-[var(--badge-amber-border)] text-[var(--badge-amber-text)] text-[12px] flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                        <AlertTriangle size={14} className="shrink-0" />
                        <span>
                            <b>
                                {reconnectingAttempt > 0
                                    ? t('room.connection.autoReconnectingAt', { at: disconnectNotice.at })
                                    : t('room.connection.autoDisconnectedAt', { at: disconnectNotice.at })}
                            </b>{' '}
                            {disconnectNotice.reason}
                        </span>
                    </div>
                    {onDismissDisconnectNotice && (
                        <button
                            type="button"
                            onClick={onDismissDisconnectNotice}
                            className="bg-transparent border-0 text-inherit cursor-pointer p-0.5 inline-flex shrink-0"
                            title={t('common.closeNotification')}
                        >
                            <X size={13} />
                        </button>
                    )}
                </div>
            )}

            {isConnected && (
                <div
                    className={
                        showFullForm
                            ? undefined
                            : 'flex items-center justify-between gap-2.5 flex-wrap'
                    }
                >
                    <div className="flex-1 min-w-0">
                        <SessionStatusBar
                            nodeLabel={connectedNode || nodeAddress}
                            role={role}
                            selfUuid={selfUuid}
                            token={token}
                            sseConnected={sseConnected}
                            sseRetryCount={sseRetryCount}
                            syncState={syncState}
                        />
                    </div>
                    {!showFormWhenConnected && (
                        <div className="flex items-center gap-1.5 shrink-0">
                            {onResyncSSE && (
                                <button
                                    type="button"
                                    onClick={onResyncSSE}
                                    className="ops-btn ops-btn--xs"
                                    title={t('room.connection.resyncTitle')}
                                >
                                    <RefreshCw size={11} /> {t('room.connection.resyncShort')}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={onReleaseToken}
                                className="ops-btn ops-btn--xs ops-btn--red-soft"
                                title={t('room.connection.disconnectTitle')}
                            >
                                <LogOut size={11} /> {t('room.connection.disconnectShort')}
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowFormWhenConnected(true)}
                                className="ops-btn ops-btn--xs"
                                title={t('room.connection.expandFormTitle')}
                            >
                                <Settings2 size={11} /> <ChevronDown size={11} />
                            </button>
                        </div>
                    )}
                    {showFormWhenConnected && (
                        <div className="flex justify-end mt-1.5">
                            <button
                                type="button"
                                onClick={() => setShowFormWhenConnected(false)}
                                className="ops-btn ops-btn--xs"
                            >
                                <ChevronUp size={11} /> {t('room.connection.collapseFormBtn')}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export const ConnectionBar = memo(ConnectionBarComponent);
