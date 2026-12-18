// Tiện ích mạng thuần Node dùng chung giữa server/ và recorder/:
// - Tự nhận diện IPv4 LAN thật của máy hiện tại (loại trừ card ảo, ưu tiên cùng subnet với peer)
// - Kiểm tra kết nối TCP tới cổng mục tiêu (dùng cho health-check node Pexip)

import net from 'node:net';
import { networkInterfaces } from 'node:os';

const VIRTUAL_IFACE_RE = /(vethernet|wsl|hyper-v|docker|vmware|virtualbox|vbox|loopback|tailscale|zerotier|tun|tap)/i;
// Tiền tố MAC của card mạng ảo (VirtualBox Host-Only thường đặt tên "Ethernet 2" với IP 192.168.56.1)
const VIRTUAL_MAC_RE = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:15:5d|02:42:ac)/i;

/** Tự nhận diện IPv4 LAN thật của máy hiện tại (ưu tiên cùng subnet với các peer nếu có). */
export function detectLocalIpv4(preferredPeers: string | string[] = []): string {
  const rawList = Array.isArray(preferredPeers) ? preferredPeers : [preferredPeers];
  const peerIps = rawList
    .map((p) => (typeof p === 'string' ? p.trim() : '').split('.'))
    .filter((parts) => parts.length === 4 && parts.every((x) => /^\d+$/.test(x)));

  const candidates: Array<{ ip: string; score: number }> = [];
  for (const [ifaceName, addrs] of Object.entries(networkInterfaces())) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal || addr.address.startsWith('169.254.')) continue;
      const isVirtual = VIRTUAL_IFACE_RE.test(ifaceName) || VIRTUAL_MAC_RE.test(addr.mac ?? '');
      let score = 0;
      if (!isVirtual) score += 50;
      if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(addr.address)) score += 20;
      // IP kết thúc .1 (VD: 192.168.56.1, 192.168.137.1, 172.17.0.1) thường là card Host-Only/NAT/ICS
      if (addr.address.endsWith('.1')) score -= 25;
      const parts = addr.address.split('.');
      let peerBonus = 0;
      for (const peer of peerIps) {
        if (parts[0] === peer[0] && parts[1] === peer[1] && parts[2] === peer[2]) peerBonus = Math.max(peerBonus, 100);
        else if (parts[0] === peer[0] && parts[1] === peer[1]) peerBonus = Math.max(peerBonus, 60);
        else if (parts[0] === peer[0]) peerBonus = Math.max(peerBonus, 30);
      }
      score += peerBonus;
      candidates.push({ ip: addr.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.ip ?? '127.0.0.1';
}

export interface TcpProbeResult {
  host: string;
  port: number;
  reachable: boolean;
  latencyMs?: number;
  code?: string;
  message?: string;
}

export function probeTcpPort(host: string, port = 443, timeoutMs = 2500): Promise<TcpProbeResult> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    let settled = false;
    const socket = net.createConnection({ host, port });
    const finish = (r: TcpProbeResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(r);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish({ host, port, reachable: true, latencyMs: Date.now() - startedAt }));
    socket.once('timeout', () => finish({ host, port, reachable: false, code: 'ETIMEDOUT', message: `Timeout sau ${timeoutMs}ms` }));
    socket.once('error', (err: NodeJS.ErrnoException) =>
      finish({ host, port, reachable: false, code: err.code || 'ERROR', message: err.message }),
    );
  });
}
