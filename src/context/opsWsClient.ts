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

/** Kết nối WebSocket `/ws` của Backend kèm tự động kết nối lại & xử lý mã 4001 hết phiên. */
export function createOpsWsConnection({
    onOpen,
    onClose,
    onUnauthorized,
    onEvent,
    reconnectDelayMs = 2500,
}: OpsWsClientOptions): OpsWsConnection {
    let disposed = false;
    let retryTimer: number | null = null;
    let retryAttempt = 0;
    let ws: WebSocket | null = null;

    const connect = () => {
        if (disposed) return;
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
        ws = socket;

        socket.onopen = () => {
            retryAttempt = 0;
            if (!disposed) onOpen();
        };

        socket.onmessage = (ev) => {
            if (disposed) return;
            let msg: ServerEvent;
            try {
                msg = JSON.parse(String(ev.data)) as ServerEvent;
            } catch {
                return;
            }
            onEvent(msg);
        };

        socket.onclose = (ev) => {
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
            if (retryTimer !== null) {
                window.clearTimeout(retryTimer);
                retryTimer = null;
            }
            ws?.close();
            ws = null;
        },
    };
}
