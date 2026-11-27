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
    let ws: WebSocket | null = null;

    const connect = () => {
        if (disposed) return;
        const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
        const socket = new WebSocket(`${proto}://${window.location.host}/ws`);
        ws = socket;

        socket.onopen = () => {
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
            retryTimer = window.setTimeout(connect, reconnectDelayMs);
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
