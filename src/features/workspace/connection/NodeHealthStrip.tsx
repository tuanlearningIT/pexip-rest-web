import { memo, type FC } from 'react';
import type { NodeHealthResult } from '../../../types/pexip';

interface NodeHealthStripProps {
    results: NodeHealthResult[];
    token: string;
    mgmtNode?: string;
    onSelectNode: (host: string) => void;
}

export const NodeHealthStrip: FC<NodeHealthStripProps> = memo(
    ({ results, token, mgmtNode, onSelectNode }) => {
        if (results.length === 0) return null;
        const allUnreachable = results.every((item) => !item.reachable);

        return (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginTop: 10 }}>
                {results.map((item) => {
                    const isMgmt = Boolean(mgmtNode?.trim()) && item.host === mgmtNode?.trim();
                    const canSelectNode = !token && item.reachable && !isMgmt;
                    return (
                        <button
                            key={item.host}
                            type="button"
                            disabled={!canSelectNode}
                            onClick={() => {
                                if (canSelectNode) onSelectNode(item.host);
                            }}
                            title={
                                item.reachable
                                    ? canSelectNode
                                        ? `Port ${item.port} thông (${item.latencyMs ?? 0}ms) — bấm để chọn làm Node IP`
                                        : `Port ${item.port} thông (${item.latencyMs ?? 0}ms)`
                                    : `${item.code ?? 'ERROR'}: ${item.message ?? 'Không kết nối được'}`
                            }
                            className={`ops-btn ops-btn--xs ops-mono ${
                                item.reachable ? 'ops-btn--emerald-soft' : 'ops-btn--red-soft'
                            }`}
                            style={{ cursor: canSelectNode ? 'pointer' : 'default', opacity: canSelectNode ? 1 : 0.88 }}
                        >
                            {item.reachable ? '●' : '✕'} {item.host}
                            {isMgmt ? ' (Mgmt)' : ''} ·{' '}
                            {item.reachable ? `${item.latencyMs ?? 0}ms` : item.code || 'UNREACHABLE'}
                        </button>
                    );
                })}
                {allUnreachable && (
                    <span style={{ fontSize: 11.5, color: 'var(--badge-amber-text)' }}>
                        Không mở được TCP 443 tới các node đã cấu hình — kiểm tra VPN / tuyến mạng hoặc trạng thái node.
                    </span>
                )}
            </div>
        );
    }
);
