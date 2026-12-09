import { memo, type FC } from 'react';
import { Activity, LogIn, LogOut, RefreshCw, Wifi, WifiOff } from 'lucide-react';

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
    checkingHealth: boolean;
    onCheckHealth?: () => void;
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
        checkingHealth,
        onCheckHealth,
        onRequestToken,
        onToggleSSE,
        onResyncSSE,
        onReleaseToken,
    }) => (
        <div className="flex items-end gap-2.5 flex-wrap">
            <div className={FIELD_GROUP_CLASS}>
                <label className={FIELD_LABEL_CLASS}>Node IP</label>
                <input
                    className="ops-input w-[135px]"
                    value={nodeAddress}
                    onChange={(e) => setNodeAddress(e.target.value)}
                    placeholder="VD: 10.9.30.12"
                    disabled={Boolean(token)}
                />
            </div>
            <div className={FIELD_GROUP_CLASS}>
                <label className={FIELD_LABEL_CLASS}>Room Alias</label>
                <input
                    className="ops-input w-[120px]"
                    value={conferenceAlias}
                    onChange={(e) => setConferenceAlias(e.target.value)}
                    placeholder="VMR Alias"
                    disabled={Boolean(token)}
                />
            </div>
            <div className={FIELD_GROUP_CLASS}>
                <label className={FIELD_LABEL_CLASS}>Tên vận hành</label>
                <input
                    className="ops-input w-[165px]"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: Meeting_Operator"
                    disabled={Boolean(token)}
                />
            </div>
            <div className={FIELD_GROUP_CLASS}>
                <label className={FIELD_LABEL_CLASS}>Host PIN</label>
                <input
                    className="ops-input w-[92px]"
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="PIN"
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
                        {loading ? 'Đang kết nối...' : '1. Kết nối (request_token)'}
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className={`ops-btn ${sseConnected ? 'ops-btn--amber' : 'ops-btn--primary'}`}
                            onClick={onToggleSSE}
                        >
                            {sseConnected ? <WifiOff size={13} /> : <Wifi size={13} />}
                            {sseConnected ? 'Đóng SSE' : '2. Mở SSE /events'}
                        </button>
                        {onResyncSSE && (
                            <button
                                type="button"
                                className="ops-btn ops-btn--teal"
                                onClick={onResyncSSE}
                                title="Mở lại EventSource để đồng bộ lại danh sách điểm cầu"
                            >
                                <RefreshCw size={12} /> Re-sync SSE
                            </button>
                        )}
                        <button
                            type="button"
                            className="ops-btn ops-btn--danger"
                            onClick={onReleaseToken}
                        >
                            <LogOut size={13} /> Ngắt phiên
                        </button>
                    </>
                )}

                {onCheckHealth && (
                    <button
                        type="button"
                        className="ops-btn"
                        onClick={onCheckHealth}
                        disabled={checkingHealth}
                        title="Kiểm tra kết nối TCP port 443 tới các node Pexip đã cấu hình"
                    >
                        <Activity size={12} />
                        {checkingHealth ? 'Đang kiểm tra 443...' : 'Kiểm tra mạng (443)'}
                    </button>
                )}
            </div>
        </div>
    )
);
