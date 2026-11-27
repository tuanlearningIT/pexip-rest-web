import { memo, type CSSProperties, type FC } from 'react';
import { Send, Terminal } from 'lucide-react';
import type { PexipParticipant } from '../../types/layout';
import type { HttpMethod } from '../../types/pexip';

interface RequestRunnerProps {
    participants: PexipParticipant[];
    selectedUuid: string;
    setSelectedUuid: (val: string) => void;
    breakoutUuid: string;
    setBreakoutUuid: (val: string) => void;
    method: HttpMethod;
    setMethod: (val: HttpMethod) => void;
    path: string;
    setPath: (val: string) => void;
    requestBody: string;
    setRequestBody: (val: string) => void;
    lastResponse: string;
    loading: boolean;
    mgmtNode?: string;
    onExecute: () => void;
}

const RequestRunnerComponent: FC<RequestRunnerProps> = ({
    participants,
    selectedUuid,
    setSelectedUuid,
    breakoutUuid,
    setBreakoutUuid,
    method,
    setMethod,
    path,
    setPath,
    requestBody,
    setRequestBody,
    lastResponse,
    loading,
    mgmtNode,
    onExecute,
}) => {
    const isAdminPath = path.trim().startsWith('/api/admin/');
    const showBodyEditor = method === 'POST' || method === 'PATCH';

    return (
        <div className="ops-subpanel" style={{ padding: 12, minWidth: 0 }}>
            <div style={styles.headerRow}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Terminal size={13} color="var(--text-success)" />
                    <h3 style={styles.panelTitle}>Gọi API trực tiếp</h3>
                </div>
                {isAdminPath && (
                    <span className="ops-badge ops-badge--amber">
                        Management API ({mgmtNode || 'Chưa cấu hình Mgmt IP'} · Basic Auth)
                    </span>
                )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 9, flexWrap: 'wrap' }}>
                <select
                    className="ops-select"
                    style={{ flex: '1 1 180px', minWidth: 0 }}
                    value={selectedUuid}
                    onChange={(e) => setSelectedUuid(e.target.value)}
                >
                    <option value="">-- Chọn {`{uuid}`} từ phòng ({participants.length}) --</option>
                    {participants.map((p) => (
                        <option key={p.uuid} value={p.uuid}>
                            {p.display_name} ({p.role}) - {p.uuid.slice(0, 8)}
                        </option>
                    ))}
                </select>
                <input
                    className="ops-input"
                    style={{ flex: '0 1 155px', minWidth: 120 }}
                    placeholder="{breakout_uuid}"
                    value={breakoutUuid}
                    onChange={(e) => setBreakoutUuid(e.target.value)}
                />
            </div>

            <div style={{ display: 'flex', gap: 8, marginBottom: 11, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                    className="ops-select"
                    style={{ width: 88, fontWeight: 700, flexShrink: 0 }}
                    value={method}
                    onChange={(e) => setMethod(e.target.value as HttpMethod)}
                >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PATCH">PATCH</option>
                    <option value="DELETE">DELETE</option>
                </select>
                <input
                    className="ops-input ops-mono"
                    style={{ flex: '1 1 180px', minWidth: 0 }}
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                />
                <button
                    type="button"
                    className="ops-btn ops-btn--primary"
                    style={{ flexShrink: 0 }}
                    onClick={onExecute}
                    disabled={loading}
                >
                    <Send size={12} />
                    {loading ? 'Đang gửi...' : 'Gửi'}
                </button>
            </div>

            {showBodyEditor && (
                <div style={{ marginBottom: 11 }}>
                    <div style={styles.fieldCaption}>Request JSON Payload</div>
                    <textarea
                        className="ops-mono"
                        style={styles.textarea}
                        rows={7}
                        value={requestBody}
                        onChange={(e) => setRequestBody(e.target.value)}
                        placeholder="{}"
                    />
                </div>
            )}

            <div style={styles.fieldCaption}>Response JSON</div>
            <pre className="ops-mono" style={styles.preBox}>
                {lastResponse}
            </pre>
        </div>
    );
};

export const RequestRunner = memo(RequestRunnerComponent);

const styles: Record<string, CSSProperties> = {
    headerRow: {
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        marginBottom: 10,
        paddingBottom: 8,
        borderBottom: '1px solid var(--border-subtle)',
        flexWrap: 'wrap',
    },
    panelTitle: { fontSize: 13, fontWeight: 700, margin: 0, color: 'var(--text-primary)' },
    fieldCaption: {
        fontSize: 11,
        fontWeight: 600,
        color: 'var(--text-muted)',
        marginBottom: 5,
        textTransform: 'uppercase',
        letterSpacing: '0.03em',
    },
    textarea: {
        width: '100%',
        backgroundColor: 'var(--surface-code)',
        color: 'var(--text-code)',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-md)',
        padding: 9,
        fontSize: 12,
        lineHeight: 1.45,
    },
    preBox: {
        backgroundColor: 'var(--surface-code)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-md)',
        padding: 10,
        fontSize: 11.5,
        color: 'var(--text-secondary)',
        maxHeight: 280,
        overflowY: 'auto',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-all',
        margin: 0,
        lineHeight: 1.45,
    },
};
