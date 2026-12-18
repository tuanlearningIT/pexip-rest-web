import type { IncomingMessage } from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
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

const ALLOWED_DEV_PROXY_PORTS = new Set(['80', '443', '8443']);

function configuredDevProxyNodes(): Set<string> {
    const out = new Set<string>();
    const addList = (raw: string | undefined) => {
        for (const item of String(raw ?? '').split(',')) {
            const trimmed = item.trim().toLowerCase();
            if (trimmed) out.add(trimmed);
        }
    };
    addList(process.env.PEXIP_HOST);
    addList(process.env.PEXIP_FALLBACK_NODES);
    addList(process.env.VITE_PEXIP_NODE_IP);
    addList(process.env.VITE_PEXIP_FALLBACK_NODES);
    addList(process.env.VITE_PEXIP_MGMT_IP);
    return out;
}

function isBlockedDevHost(rawHost: string): boolean {
    if (!rawHost || !/^[a-zA-Z0-9._:[\]-]+$/.test(rawHost) || rawHost.includes('..')) return true;
    let hostname = rawHost.toLowerCase();
    let port: string | undefined;
    if (hostname.startsWith('[')) {
        const m = hostname.match(/^\[([0-9a-f:]+)\](?::(\d+))?$/);
        if (!m) return true;
        hostname = m[1];
        port = m[2];
    } else {
        const parts = hostname.split(':');
        if (parts.length > 2) return true;
        if (parts.length === 2) {
            if (!/^\d{1,5}$/.test(parts[1])) return true;
            hostname = parts[0];
            port = parts[1];
        }
    }
    if (port && !ALLOWED_DEV_PROXY_PORTS.has(port)) return true;
    if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
    if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname)) return true;
    if (/^[0-9.]+$/.test(hostname)) {
        const octets = hostname.split('.');
        if (octets.length !== 4 || octets.some((o) => o === '' || (o.length > 1 && o.startsWith('0')))) return true;
        const nums = octets.map(Number);
        if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
        if (nums[0] === 127 || nums[0] === 0 || (nums[0] === 169 && nums[1] === 254)) return true;
        return false;
    }
    if (net.isIP(hostname) === 6) {
        const low = hostname.toLowerCase();
        if (low === '::' || low === '::1' || low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('::ffff:')) {
            return true;
        }
        return false;
    }
    return !/^[a-z0-9.-]+$/.test(hostname);
}

function isAllowedDevProxyHost(rawHost: string): boolean {
    if (isBlockedDevHost(rawHost)) return false;
    const configured = configuredDevProxyNodes();
    if (configured.size > 0) {
        const norm = rawHost.toLowerCase();
        const hostOnly = norm.includes(':') && !norm.startsWith('[') ? norm.split(':')[0] : norm;
        return configured.has(norm) || configured.has(hostOnly);
    }
    return true;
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

async function readRequestBody(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
        const buf = typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer);
        total += buf.length;
        if (total > maxBytes) {
            throw new Error('Request body quá giới hạn');
        }
        chunks.push(buf);
    }
    return Buffer.concat(chunks);
}

function isSafeDevOrigin(req: IncomingMessage): boolean {
    const method = (req.method || 'GET').toUpperCase();
    if (method === 'GET' || method === 'HEAD') return true;
    const hostHeader = (req.headers.host ?? '').toLowerCase();
    const fetchSite = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (fetchSite === 'cross-site') return false;
    const source = String(req.headers.origin ?? req.headers.referer ?? '').trim();
    if (!source) return true;
    if (source.toLowerCase() === 'null') return false;
    try {
        const parsed = new URL(source);
        return Boolean(hostHeader && parsed.host.toLowerCase() === hostHeader);
    } catch {
        return false;
    }
}

function pexipDevProxyPlugin(): Plugin {
    // Scoped agent chỉ áp dụng cho proxy Pexip nội bộ (không tắt TLS toàn tiến trình Node)
    const pexipDevAgent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

    return {
        name: 'pexip-dev-proxy',
        configureServer(server) {
            // Endpoint kiểm tra nhanh TCP port 443/8443/80 tới cụm node Pexip (timeout 2.5s song song)
            server.middlewares.use('/pexip-health', (req, res) => {
                const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
                const hostsParam = parsedUrl.searchParams.get('hosts') ?? '';
                const portParam = parseInt(parsedUrl.searchParams.get('port') ?? '443', 10);
                const port = ALLOWED_DEV_PROXY_PORTS.has(String(portParam)) ? portParam : 443;
                const hosts = Array.from(
                    new Set(
                        hostsParam
                            .split(',')
                            .map((h) => h.trim())
                            .filter((h) => /^[a-zA-Z0-9._-]+$/.test(h) && isAllowedDevProxyHost(h))
                    )
                ).slice(0, 32);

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
                if (!isSafeDevOrigin(req)) {
                    res.statusCode = 403;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({ status: 'error', message: 'Origin không được phép' }));
                    return;
                }
                const match = (req.url ?? '').match(/^\/([^/]+)(\/.*)$/);
                if (!match) {
                    next();
                    return;
                }

                let decodedHost: string;
                try {
                    decodedHost = decodeURIComponent(match[1]);
                } catch {
                    res.statusCode = 400;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({ status: 'error', message: 'Tên node không hợp lệ' }));
                    return;
                }

                if (!isAllowedDevProxyHost(decodedHost)) {
                    res.statusCode = 403;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({ status: 'error', message: `Node ${decodedHost} không nằm trong danh sách cho phép` }));
                    return;
                }

                const rawTarget = match[2];
                const qIdx = rawTarget.indexOf('?');
                const rawPath = qIdx >= 0 ? rawTarget.slice(0, qIdx) : rawTarget;
                const queryPart = qIdx >= 0 ? rawTarget.slice(qIdx) : '';
                if (rawPath.includes('\\') || /%2e|%2f|%5c/i.test(rawPath) || rawPath.split('/').includes('..')) {
                    res.statusCode = 400;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({ status: 'error', message: 'Đường dẫn proxy không hợp lệ' }));
                    return;
                }
                const normalizedPath = path.posix.normalize(rawPath);
                if (!normalizedPath.startsWith('/api/client/v2/') && !normalizedPath.startsWith('/api/admin/')) {
                    res.statusCode = 403;
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify({ status: 'error', message: 'Chỉ cho phép chuyển tiếp Pexip Client API v2 hoặc Admin API' }));
                    return;
                }

                const targetPath = `${normalizedPath}${queryPart}`;
                const targetUrl = `https://${decodedHost}${targetPath}`;
                const method = (req.method || 'GET').toUpperCase();
                const isSseRequest =
                    method === 'GET' &&
                    (/(?:^|\/)events(?:$|\?)/.test(targetPath) ||
                        String(req.headers.accept ?? '').includes('text/event-stream'));

                void (async () => {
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
                        if (bodyBuffer && bodyBuffer.length > 0) {
                            headers['content-length'] = String(bodyBuffer.length);
                        }

                        const parsedTarget = new URL(targetUrl);
                        const upstreamReq = https.request(
                            {
                                protocol: parsedTarget.protocol,
                                hostname: parsedTarget.hostname,
                                port: parsedTarget.port || 443,
                                path: `${parsedTarget.pathname}${parsedTarget.search}`,
                                method,
                                headers,
                                agent: pexipDevAgent,
                            },
                            (upstreamRes) => {
                                const statusCode = upstreamRes.statusCode ?? 502;
                                const outHeaders: Record<string, string> = {};
                                for (const [key, value] of Object.entries(upstreamRes.headers)) {
                                    if (!SKIPPED_RES_HEADERS.has(key.toLowerCase()) && value !== undefined) {
                                        outHeaders[key] = Array.isArray(value) ? value.join(', ') : value;
                                    }
                                }

                                const contentType = String(upstreamRes.headers['content-type'] ?? '');
                                const isSseResponse = isSseRequest || contentType.includes('text/event-stream');

                                if (isSseResponse && statusCode >= 200 && statusCode < 300) {
                                    outHeaders['content-type'] = outHeaders['content-type'] || 'text/event-stream; charset=utf-8';
                                    outHeaders['cache-control'] = 'no-cache, no-transform';
                                    outHeaders['connection'] = 'keep-alive';
                                    outHeaders['x-accel-buffering'] = 'no';

                                    res.socket?.setNoDelay(true);
                                    res.socket?.setTimeout(0);
                                    res.writeHead(statusCode, outHeaders);
                                    res.flushHeaders();
                                    upstreamRes.pipe(res);
                                    return;
                                }

                                if (statusCode === 204 || statusCode === 304) {
                                    res.writeHead(statusCode, outHeaders);
                                    res.end();
                                    upstreamRes.resume();
                                    return;
                                }

                                const chunks: Buffer[] = [];
                                upstreamRes.on('data', (chunk: Buffer) => chunks.push(chunk));
                                upstreamRes.on('end', () => {
                                    if (res.writableEnded) return;
                                    const responseBuf = Buffer.concat(chunks);
                                    outHeaders['content-length'] = String(responseBuf.length);
                                    res.writeHead(statusCode, outHeaders);
                                    res.end(responseBuf);
                                });
                                upstreamRes.on('error', () => {
                                    if (!res.writableEnded) res.end();
                                });
                            }
                        );

                        if (!isSseRequest) {
                            upstreamReq.setTimeout(15_000, () => {
                                upstreamReq.destroy(new Error('Upstream timeout'));
                            });
                        }

                        res.on('close', () => {
                            if (!res.writableEnded) upstreamReq.destroy();
                        });

                        upstreamReq.on('error', (err: NodeJS.ErrnoException) => {
                            if (res.writableEnded) return;
                            const causeCode = err.code ?? '';
                            const fullMessage = err.message || String(err);
                            const networkHint =
                                causeCode === 'ETIMEDOUT' ||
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
                            } else {
                                res.end();
                            }
                        });

                        if (bodyBuffer && bodyBuffer.length > 0) {
                            upstreamReq.write(bodyBuffer);
                        }
                        upstreamReq.end();
                    } catch (err: unknown) {
                        const fullMessage = err instanceof Error ? err.message : String(err);
                        if (!res.headersSent) {
                            res.statusCode = 502;
                            res.setHeader('Content-Type', 'application/json');
                            res.end(JSON.stringify({ status: 'error', target: targetUrl, message: `Proxy lỗi: ${fullMessage}` }));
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
const IS_UNIFIED_BACKEND = process.env.PEXIP_UNIFIED_BACKEND === '1';

// https://vite.dev/config/
export default defineConfig({
    plugins: IS_UNIFIED_BACKEND ? [tailwindcss(), react()] : [tailwindcss(), react(), pexipDevProxyPlugin()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
            '@contracts': fileURLToPath(new URL('./shared', import.meta.url)),
        },
    },
    server: {
        host: '0.0.0.0',
        port: 3000,
        allowedHosts: true,
        ...(process.env.VITE_BACKEND_URL
            ? {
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
              }
            : {}),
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
                            name: 'vendor-state',
                            test: /[\\/]node_modules[\\/](@tanstack|zustand)[\\/]/,
                            priority: 18,
                        },
                        {
                            name: 'vendor-i18n',
                            test: /[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/,
                            priority: 17,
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
