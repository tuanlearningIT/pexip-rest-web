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
        if (retryTimer !== null) {
            window.clearTimeout(retryTimer);
            retryTimer = null;
        }
        clearHeartbeat();
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
        ws = socket;

        socket.onopen = () => {
            if (disposed || ws !== socket) {
                try {
                    socket.close();
                } catch {
                    // ignore
                }
                return;
            }
            retryAttempt = 0;
            lastActivityAt = Date.now();
            clearHeartbeat();
            heartbeatTimer = window.setInterval(() => {
                if (disposed || ws !== socket) {
                    clearHeartbeat();
                    return;
                }
                if (document.visibilityState === 'hidden') return;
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
            if (disposed || ws !== socket) return;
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

        socket.onerror = () => {
            // Lỗi socket sẽ luôn kéo theo sự kiện onclose để kích hoạt backoff reconnect.
        };

        socket.onclose = (ev) => {
            if (disposed || ws !== socket) return;
            clearHeartbeat();
            onClose();
            if (ev.code === 4001) {
                onUnauthorized();
                return;
            }
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                return;
            }
            const baseDelay = Math.min(30_000, reconnectDelayMs * Math.pow(2, Math.min(retryAttempt, 4)));
            const jitter = Math.round(Math.random() * 500);
            retryAttempt += 1;
            retryTimer = window.setTimeout(connect, baseDelay + jitter);
        };
    };

    const reconnectImmediately = () => {
        if (disposed) return;
        lastActivityAt = Date.now();
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
            if (retryTimer !== null) {
                window.clearTimeout(retryTimer);
                retryTimer = null;
            }
            retryAttempt = 0;
            connect();
        }
    };

    const onVisibilityChange = () => {
        if (document.visibilityState !== 'visible') return;
        reconnectImmediately();
    };
    const onOnline = () => {
        reconnectImmediately();
    };
    const onOffline = () => {
        if (retryTimer !== null) {
            window.clearTimeout(retryTimer);
            retryTimer = null;
        }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    connect();

    return {
        close: () => {
            disposed = true;
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('offline', onOffline);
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
