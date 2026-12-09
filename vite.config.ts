import type { IncomingMessage } from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

interface TcpProbeResult {
    host: string;
    port: number;
    reachable: boolean;
    latencyMs?: number;
    code?: string;
    message?: string;
}

function probeTcpPort(host: string, port = 443, timeoutMs = 2500): Promise<TcpProbeResult> {
    return new Promise((resolve) => {
        const startedAt = Date.now();
        let settled = false;
        const socket = net.createConnection({ host, port });

        const finish = (result: TcpProbeResult) => {
            if (settled) return;
            settled = true;
            socket.destroy();
            resolve(result);
        };

        socket.setTimeout(timeoutMs);
        socket.once('connect', () => {
            finish({
                host,
                port,
                reachable: true,
                latencyMs: Date.now() - startedAt,
            });
        });
        socket.once('timeout', () => {
            finish({
                host,
                port,
                reachable: false,
                code: 'ETIMEDOUT',
                message: `Timeout sau ${timeoutMs}ms`,
            });
        });
        socket.once('error', (err: Error) => {
            const errnoErr = err as NodeJS.ErrnoException;
            finish({
                host,
                port,
                reachable: false,
                code: errnoErr.code || 'ERROR',
                message: err.message,
            });
        });
    });
}

const FORWARDED_REQ_HEADERS = [
    'content-type',
    'accept',
    'pin',
    'token',
    'authorization',
    'last-event-id',
    'cache-control',
] as const;

const SKIPPED_RES_HEADERS = new Set([
    'content-encoding',
    'content-length',
    'transfer-encoding',
    'connection',
    'keep-alive',
]);

async function readRequestBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
    }
    return Buffer.concat(chunks);
}

function pexipDevProxyPlugin(): Plugin {
    return {
        name: 'pexip-dev-proxy',
        configureServer(server) {
            // Bỏ qua kiểm tra cert self-signed của Pexip nội bộ trong môi trường dev
            process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

            // Endpoint kiểm tra nhanh TCP port 443 tới cụm node Pexip (timeout 2.5s song song)
            server.middlewares.use('/pexip-health', (req, res) => {
                const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
                const hostsParam = parsedUrl.searchParams.get('hosts') ?? '';
                const portParam = parseInt(parsedUrl.searchParams.get('port') ?? '443', 10);
                const port = Number.isFinite(portParam) && portParam > 0 && portParam <= 65535 ? portParam : 443;
                const hosts = Array.from(
                    new Set(
                        hostsParam
                            .split(',')
                            .map((h) => h.trim())
                            .filter((h) => /^[a-zA-Z0-9._-]+$/.test(h))
                    )
                );

                void (async () => {
                    const results = await Promise.all(hosts.map((host) => probeTcpPort(host, port, 2500)));
                    res.statusCode = 200;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(
                        JSON.stringify({
                            checkedAt: new Date().toISOString(),
                            port,
                            results,
                        })
                    );
                })();
            });

            server.middlewares.use('/pexip-proxy', (req, res, next) => {
                const match = (req.url ?? '').match(/^\/([^/]+)(\/.*)$/);
                if (!match) {
                    next();
                    return;
                }

                const decodedHost = decodeURIComponent(match[1]);
                const targetPath = match[2];
                const targetUrl = `https://${decodedHost}${targetPath}`;
                const method = (req.method || 'GET').toUpperCase();
                const isSseRequest =
                    method === 'GET' &&
                    (/(?:^|\/)events(?:$|\?)/.test(targetPath) ||
                        String(req.headers.accept ?? '').includes('text/event-stream'));

                void (async () => {
                    const controller = new AbortController();
                    res.on('close', () => {
                        if (!res.writableEnded) {
                            controller.abort();
                        }
                    });

                    try {
                        const headers: Record<string, string> = {};
                        for (const key of FORWARDED_REQ_HEADERS) {
                            const val = req.headers[key];
                            if (typeof val === 'string' && val.length > 0) {
                                headers[key] = val;
                            } else if (Array.isArray(val) && val.length > 0) {
                                headers[key] = val.join(', ');
                            }
                        }

                        // Tắt nén gzip để SSE không bị giữ trong buffer
                        headers['accept-encoding'] = 'identity';
                        if (isSseRequest) {
                            headers['accept'] = 'text/event-stream';
                            headers['cache-control'] = 'no-cache';
                        }

                        const bodyBuffer =
                            method === 'GET' || method === 'HEAD'
                                ? undefined
                                : await readRequestBody(req);

                        const upstream = await fetch(targetUrl, {
                            method,
                            headers,
                            body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
                            signal: controller.signal,
                        });

                        const outHeaders: Record<string, string> = {};
                        upstream.headers.forEach((value, key) => {
                            if (!SKIPPED_RES_HEADERS.has(key.toLowerCase())) {
                                outHeaders[key] = value;
                            }
                        });

                        const contentType = upstream.headers.get('content-type') ?? '';
                        const isSseResponse = isSseRequest || contentType.includes('text/event-stream');

                        if (isSseResponse && upstream.ok && upstream.body) {
                            outHeaders['content-type'] = outHeaders['content-type'] || 'text/event-stream; charset=utf-8';
                            outHeaders['cache-control'] = 'no-cache, no-transform';
                            outHeaders['connection'] = 'keep-alive';
                            outHeaders['x-accel-buffering'] = 'no';

                            res.socket?.setNoDelay(true);
                            res.socket?.setTimeout(0);
                            res.writeHead(upstream.status, outHeaders);
                            res.flushHeaders();

                            const reader = upstream.body.getReader();
                            while (true) {
                                const { done, value } = await reader.read();
                                if (done || res.writableEnded) break;
                                if (value && value.byteLength > 0) {
                                    res.write(Buffer.from(value));
                                }
                            }
                            if (!res.writableEnded) {
                                res.end();
                            }
                            return;
                        }

                        if (upstream.status === 204 || upstream.status === 304) {
                            res.writeHead(upstream.status, outHeaders);
                            res.end();
                            return;
                        }

                        const responseBuf = Buffer.from(await upstream.arrayBuffer());
                        outHeaders['content-length'] = String(responseBuf.length);
                        res.writeHead(upstream.status, outHeaders);
                        res.end(responseBuf);
                    } catch (err: unknown) {
                        if (controller.signal.aborted) return;

                        const errorObj = err as Error & { cause?: { code?: string; message?: string } };
                        const causeCode = errorObj?.cause?.code ?? '';
                        const causeMsg = causeCode
                            ? `${causeCode}: ${errorObj?.cause?.message ?? ''}`
                            : errorObj?.cause?.message ?? '';
                        const fullMessage = causeMsg
                            ? `${errorObj.message} (${causeMsg})`
                            : errorObj?.message || String(err);

                        const networkHint =
                            causeCode === 'UND_ERR_CONNECT_TIMEOUT' ||
                            causeCode === 'EHOSTUNREACH' ||
                            causeCode === 'ENETUNREACH'
                                ? `Không kết nối được tới ${decodedHost}:443 (kiểm tra VPN / route mạng hoặc thử ping ${decodedHost}).`
                                : undefined;

                        console.error(`[pexip-dev-proxy] ${method} ${targetUrl} ->`, fullMessage);

                        if (!res.headersSent) {
                            res.statusCode = 502;
                            res.setHeader('Content-Type', 'application/json');
                            res.end(
                                JSON.stringify({
                                    status: 'error',
                                    target: targetUrl,
                                    code: causeCode || undefined,
                                    hint: networkHint,
                                    message: `Proxy lỗi: ${fullMessage}`,
                                })
                            );
                        } else if (!res.writableEnded) {
                            res.end();
                        }
                    }
                })();
            });
        },
    };
}

const BACKEND_TARGET = process.env.VITE_BACKEND_URL || 'http://127.0.0.1:4000';

// https://vite.dev/config/
export default defineConfig({
    plugins: [tailwindcss(), react(), pexipDevProxyPlugin()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
            '@contracts': fileURLToPath(new URL('./shared', import.meta.url)),
        },
    },
    server: {
        proxy: {
            '/api': {
                target: BACKEND_TARGET,
                changeOrigin: false,
            },
            '/ws': {
                target: BACKEND_TARGET.replace(/^http/, 'ws'),
                ws: true,
            },
            '/pexip': {
                target: BACKEND_TARGET,
                changeOrigin: false,
            },
        },
    },
    build: {
        rolldownOptions: {
            output: {
                codeSplitting: {
                    groups: [
                        {
                            name: 'vendor-react',
                            test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                            priority: 20,
                        },
                        {
                            name: 'vendor-icons',
                            test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
                            priority: 15,
                        },
                    ],
                },
            },
        },
    },
});
