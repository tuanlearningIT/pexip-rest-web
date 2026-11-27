import { memo, type CSSProperties, type FC } from 'react';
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
        <div style={styles.row}>
            <div style={styles.fieldGroup}>
                <label style={styles.fieldLabel}>Node IP</label>
                <input
                    className="ops-input"
                    style={{ width: 135 }}
                    value={nodeAddress}
                    onChange={(e) => setNodeAddress(e.target.value)}
                    placeholder="VD: 10.9.30.12"
                    disabled={Boolean(token)}
                />
            </div>
            <div style={styles.fieldGroup}>
                <label style={styles.fieldLabel}>Room Alias</label>
                <input
                    className="ops-input"
                    style={{ width: 120 }}
                    value={conferenceAlias}
                    onChange={(e) => setConferenceAlias(e.target.value)}
                    placeholder="VMR Alias"
                    disabled={Boolean(token)}
                />
            </div>
            <div style={styles.fieldGroup}>
                <label style={styles.fieldLabel}>Tên vận hành</label>
                <input
                    className="ops-input"
                    style={{ width: 165 }}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: Meeting_Operator"
                    disabled={Boolean(token)}
                />
            </div>
            <div style={styles.fieldGroup}>
                <label style={styles.fieldLabel}>Host PIN</label>
                <input
                    className="ops-input"
                    style={{ width: 92 }}
                    type="password"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="PIN"
                    disabled={Boolean(token)}
                />
            </div>

            <div style={styles.actionRow}>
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
                                title="Mở lại EventSource để Pexip gửi participant_sync_begin -> participant_create -> participant_sync_end"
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
                        title="Kiểm tra nhanh kết nối TCP port 443 tới các node Pexip đã cấu hình"
                    >
                        <Activity size={12} />
                        {checkingHealth ? 'Đang kiểm tra 443...' : 'Kiểm tra mạng (443)'}
                    </button>
                )}
            </div>
        </div>
    )
);

const styles: Record<string, CSSProperties> = {
    row: { display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' },
    fieldGroup: { display: 'flex', flexDirection: 'column', gap: 4 },
    fieldLabel: { fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' },
    actionRow: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
};
