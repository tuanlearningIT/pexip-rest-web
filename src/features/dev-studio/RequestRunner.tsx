import { memo, type FC } from 'react';
import { Send, Terminal } from 'lucide-react';
import type { PexipParticipant } from '@/types/layout';
import type { HttpMethod } from '@/types/pexip';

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

const FIELD_CAPTION_CLASS =
    'text-[11px] font-semibold text-[var(--text-muted)] mb-[5px] uppercase tracking-[0.03em]';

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
        <div className="ops-subpanel p-3 min-w-0">
            <div className="flex justify-between items-center gap-2 mb-2.5 pb-2 border-b border-[var(--border-subtle)] flex-wrap">
                <div className="inline-flex items-center gap-[7px]">
                    <Terminal size={13} className="text-[var(--text-success)]" />
                    <h3 className="text-[13px] font-bold m-0 text-[var(--text-primary)]">
                        Gọi API trực tiếp
                    </h3>
                </div>
                {isAdminPath && (
                    <span className="ops-badge ops-badge--amber">
                        Management API ({mgmtNode || 'Chưa cấu hình Mgmt IP'} · Basic Auth)
                    </span>
                )}
            </div>

            <div className="flex gap-2 mb-[9px] flex-wrap">
                <select
                    className="ops-select flex-[1_1_180px] min-w-0"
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
                    className="ops-input flex-[0_1_155px] min-w-[120px]"
                    placeholder="{breakout_uuid}"
                    value={breakoutUuid}
                    onChange={(e) => setBreakoutUuid(e.target.value)}
                />
            </div>

            <div className="flex gap-2 mb-[11px] flex-wrap items-center">
                <select
                    className="ops-select w-[88px] font-bold shrink-0"
                    value={method}
                    onChange={(e) => setMethod(e.target.value as HttpMethod)}
                >
                    <option value="GET">GET</option>
                    <option value="POST">POST</option>
                    <option value="PATCH">PATCH</option>
                    <option value="DELETE">DELETE</option>
                </select>
                <input
                    className="ops-input ops-mono flex-[1_1_180px] min-w-0"
                    value={path}
                    onChange={(e) => setPath(e.target.value)}
                />
                <button
                    type="button"
                    className="ops-btn ops-btn--primary shrink-0"
                    onClick={onExecute}
                    disabled={loading}
                >
                    <Send size={12} />
                    {loading ? 'Đang gửi...' : 'Gửi'}
                </button>
            </div>

            {showBodyEditor && (
                <div className="mb-[11px]">
                    <div className={FIELD_CAPTION_CLASS}>Request JSON Payload</div>
                    <textarea
                        className="ops-mono w-full bg-[var(--surface-code)] text-[var(--text-code)] border border-[var(--border-default)] p-[9px] text-[12px] leading-[1.45]"
                        rows={7}
                        value={requestBody}
                        onChange={(e) => setRequestBody(e.target.value)}
                        placeholder="{}"
                    />
                </div>
            )}

            <div className={FIELD_CAPTION_CLASS}>Response JSON</div>
            <pre className="ops-mono bg-[var(--surface-code)] border border-[var(--border-subtle)] p-2.5 text-[11.5px] text-[var(--text-secondary)] max-h-[280px] overflow-y-auto whitespace-pre-wrap break-all m-0 leading-[1.45]">
                {lastResponse}
            </pre>
        </div>
    );
};

export const RequestRunner = memo(RequestRunnerComponent);
