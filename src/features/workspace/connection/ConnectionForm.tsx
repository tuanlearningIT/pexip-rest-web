import { memo, type FC } from 'react';
import { LogIn, LogOut, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ConnectionFormProps {
    nodeAddress: string;
    setNodeAddress: (val: string) => void;
    conferenceAlias: string;
    setConferenceAlias: (val: string) => void;
    displayName: string;
    setDisplayName: (val: string) => void;
    pin: string;
    setPin: (val: string) => void;
    token: string;
    sseConnected: boolean;
    loading: boolean;
    onRequestToken: () => void;
    onToggleSSE: () => void;
    onResyncSSE?: () => void;
    onReleaseToken: () => void;
}

const FIELD_GROUP_CLASS = 'flex flex-col gap-1';
const FIELD_LABEL_CLASS = 'text-[11px] font-semibold text-[var(--text-muted)]';

export const ConnectionForm: FC<ConnectionFormProps> = memo(
    ({
        nodeAddress,
        setNodeAddress,
        conferenceAlias,
        setConferenceAlias,
        displayName,
        setDisplayName,
        pin,
        setPin,
        token,
        sseConnected,
        loading,
        onRequestToken,
        onToggleSSE,
        onResyncSSE,
        onReleaseToken,
    }) => {
        const { t } = useTranslation();

        return (
            <div className="flex items-end gap-2.5 flex-wrap">
                <div className={FIELD_GROUP_CLASS}>
                    <label className={FIELD_LABEL_CLASS}>{t('room.nodeIpLabel')}</label>
                    <input
                        className="ops-input w-[135px]"
                        value={nodeAddress}
                        onChange={(e) => setNodeAddress(e.target.value)}
                        placeholder={t('room.connection.nodeIpPlaceholder')}
                        disabled={Boolean(token)}
                    />
                </div>
                <div className={FIELD_GROUP_CLASS}>
                    <label className={FIELD_LABEL_CLASS}>{t('room.roomAliasLabel')}</label>
                    <input
                        className="ops-input w-[120px]"
                        value={conferenceAlias}
                        onChange={(e) => setConferenceAlias(e.target.value)}
                        placeholder={t('room.connection.roomAliasPlaceholder')}
                        disabled={Boolean(token)}
                    />
                </div>
                <div className={FIELD_GROUP_CLASS}>
                    <label className={FIELD_LABEL_CLASS}>{t('room.displayNameLabel')}</label>
                    <input
                        className="ops-input w-[165px]"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={t('room.connection.displayNamePlaceholder')}
                        disabled={Boolean(token)}
                    />
                </div>
                <div className={FIELD_GROUP_CLASS}>
                    <label className={FIELD_LABEL_CLASS}>{t('room.hostPinLabel')}</label>
                    <input
                        className="ops-input w-[92px]"
                        type="password"
                        value={pin}
                        onChange={(e) => setPin(e.target.value)}
                        placeholder={t('room.connection.pinPlaceholder')}
                        disabled={Boolean(token)}
                    />
                </div>

                <div className="flex items-center gap-[7px] flex-wrap">
                    {!token ? (
                        <button
                            type="button"
                            className="ops-btn ops-btn--success"
                            onClick={onRequestToken}
                            disabled={loading}
                        >
                            <LogIn size={13} />
                            {loading ? t('common.connecting') : t('room.connectBtn')}
                        </button>
                    ) : (
                        <>
                            <button
                                type="button"
                                className={`ops-btn ${sseConnected ? 'ops-btn--amber' : 'ops-btn--primary'}`}
                                onClick={onToggleSSE}
                            >
                                {sseConnected ? <WifiOff size={13} /> : <Wifi size={13} />}
                                {sseConnected ? t('room.connection.closeSse') : t('room.connection.openSse')}
                            </button>
                            {onResyncSSE && (
                                <button
                                    type="button"
                                    className="ops-btn ops-btn--teal"
                                    onClick={onResyncSSE}
                                    title={t('room.connection.resyncSseTitle')}
                                >
                                    <RefreshCw size={12} /> {t('room.connection.resyncSseBtn')}
                                </button>
                            )}
                            <button
                                type="button"
                                className="ops-btn ops-btn--danger"
                                onClick={onReleaseToken}
                            >
                                <LogOut size={13} /> {t('room.disconnectBtn')}
                            </button>
                        </>
                    )}
                </div>
            </div>
        );
    }
);
