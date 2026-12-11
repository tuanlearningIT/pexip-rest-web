import type { ServerEvent } from '@contracts/cluster';

export interface OpsWsClientOptions {
    onOpen: () => void;
    onClose: () => void;
    onUnauthorized: () => void;
    onEvent: (event: ServerEvent) => void;
    reconnectDelayMs?: number;
}

export interface OpsWsConnection {
    close: () => void;
}

const HEARTBEAT_CHECK_INTERVAL_MS = 15_000;
const HEARTBEAT_TIMEOUT_MS = 65_000;

/** Kết nối WebSocket `/ws` của Backend kèm tự động kết nối lại, heartbeat phát hiện đứt ngầm & xử lý mã 4001 hết phiên. */
export function createOpsWsConnection({
    onOpen,
    onClose,
    onUnauthorized,
    onEvent,
    reconnectDelayMs = 2500,
}: OpsWsClientOptions): OpsWsConnection {
    let disposed = false;
    let retryTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let retryAttempt = 0;
    let lastActivityAt = Date.now();
    let ws: WebSocket | null = null;

    const clearHeartbeat = () => {
        if (heartbeatTimer !== null) {
            window.clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
    };

    const connect = () => {
        if (disposed) return;
        clearHeartbeat();
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
        ws = socket;

        socket.onopen = () => {
            retryAttempt = 0;
            lastActivityAt = Date.now();
            clearHeartbeat();
            heartbeatTimer = window.setInterval(() => {
                if (disposed || ws !== socket) {
                    clearHeartbeat();
                    return;
                }
                if (Date.now() - lastActivityAt > HEARTBEAT_TIMEOUT_MS) {
                    clearHeartbeat();
                    try {
                        socket.close();
                    } catch {
                        // ignore
                    }
                }
            }, HEARTBEAT_CHECK_INTERVAL_MS);
            if (!disposed) onOpen();
        };

        socket.onmessage = (ev) => {
            if (disposed) return;
            lastActivityAt = Date.now();
            let msg: ServerEvent;
            try {
                msg = JSON.parse(String(ev.data)) as ServerEvent;
            } catch {
                return;
            }
            if (msg.type === 'ping') {
                if (socket.readyState === WebSocket.OPEN) {
                    try {
                        socket.send(JSON.stringify({ type: 'pong', ts: msg.ts ?? Date.now() }));
                    } catch {
                        // ignore
                    }
                }
                return;
            }
            onEvent(msg);
        };

        socket.onclose = (ev) => {
            clearHeartbeat();
            if (disposed) return;
            onClose();
            if (ev.code === 4001) {
                onUnauthorized();
                return;
            }
            const baseDelay = Math.min(30_000, reconnectDelayMs * Math.pow(2, Math.min(retryAttempt, 4)));
            const jitter = Math.round(Math.random() * 500);
            retryAttempt += 1;
            retryTimer = window.setTimeout(connect, baseDelay + jitter);
        };
    };

    connect();

    return {
        close: () => {
            disposed = true;
            clearHeartbeat();
            if (retryTimer !== null) {
                window.clearTimeout(retryTimer);
                retryTimer = null;
            }
            ws?.close();
            ws = null;
        },
    };
}
