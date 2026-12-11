// Nhận RTP/RTCP từ Pexip, chuyển tiếp sang ffmpeg ở 127.0.0.1, gửi RTCP RR định kỳ & PLI/FIR.

import dgram from 'node:dgram';
import { randomInt } from 'node:crypto';
import { config } from '../config.ts';

class PortPool {
  private used = new Set<number>();
  private next: number;
  constructor(private min: number, private max: number) {
    this.next = min % 2 ? min + 1 : min;
  }
  alloc(): number {
    const span = this.max - this.min;
    for (let i = 0; i < span; i += 2) {
      let p = this.next;
      this.next += 2;
      if (this.next + 1 > this.max) this.next = this.min % 2 ? this.min + 1 : this.min;
      if (p + 1 > this.max) p = this.min % 2 ? this.min + 1 : this.min;
      if (!this.used.has(p)) {
        this.used.add(p);
        return p;
      }
    }
    throw new Error('Hết cổng RTP trong dải cấu hình');
  }
  free(p: number) { this.used.delete(p); }
}
export const ports = new PortPool(config.rtpPortMin, config.rtpPortMax);

const bindSocket = (port: number) =>
  new Promise<dgram.Socket>((resolve, reject) => {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: false });
    s.once('error', reject);
    s.bind(port, '0.0.0.0', () => {
      s.off('error', reject);
      s.on('error', () => {});
      resolve(s);
    });
  });

export function isAllowedRtpSource(
  rinfoIp: string,
  expectedRemoteIp: string,
  allowedSources: readonly string[] = config.allowedSipSources,
): boolean {
  const normalized = rinfoIp.replace(/^::ffff:/, '');
  const expected = expectedRemoteIp.replace(/^::ffff:/, '');
  if (expected && expected !== '0.0.0.0' && expected !== '::' && normalized === expected) {
    return true;
  }
  if (allowedSources.length > 0) {
    return allowedSources.includes(normalized);
  }
  // Khi chưa cấu hình allowlist: chỉ cho phép cập nhật khi chưa biết IP đích hoặc khớp IP SDP
  return !expected || expected === '0.0.0.0' || expected === '::' || normalized === expected;
}

export function h264HasKeyframe(payload: Buffer): boolean {
  if (payload.length < 2) return false;
  const t = payload[0] & 0x1f;
  if (t === 5 || t === 7) return true;
  if (t === 24) {
    let o = 1;
    while (o + 2 <= payload.length) {
      const size = payload.readUInt16BE(o);
      if (size === 0 || o + 2 + size > payload.length) break;
      const nt = payload[o + 2] & 0x1f;
      if (nt === 5 || nt === 7) return true;
      o += 2 + size;
    }
    return false;
  }
  if (t === 28) {
    return (payload[1] & 0x80) !== 0 && ((payload[1] & 0x1f) === 5 || (payload[1] & 0x1f) === 7);
  }
  return false;
}

const MAX_PENDING_PACKETS = 4500;

export async function openPortPairWithRetry(
  rtcpMux: boolean,
  preferredPort?: number,
  maxAttempts = 16,
): Promise<{ localPort: number; rtp: dgram.Socket; rtcp: dgram.Socket | null }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const port = attempt === 0 && preferredPort !== undefined ? preferredPort : ports.alloc();
    let rtp: dgram.Socket | null = null;
    try {
      rtp = await bindSocket(port);
      let rtcp: dgram.Socket | null = null;
      if (!rtcpMux) {
        rtcp = await bindSocket(port + 1);
      }
      return { localPort: port, rtp, rtcp };
    } catch (err) {
      lastErr = err;
      try { rtp?.close(); } catch { /* đã đóng */ }
      ports.free(port);
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EADDRINUSE' && code !== 'EACCES') throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Không bind được cặp cổng RTP');
}

export interface RelayOptions {
  localPort: number;
  remoteAddress: string;
  remoteRtpPort: number;
  remoteRtcpPort: number;
  rtcpMux: boolean;
  isVideo: boolean;
  clock: number;
}

export class RtpRelay {
  private rtp!: dgram.Socket;
  private rtcp: dgram.Socket | null = null;
  private target: { rtp: number; rtcp: number } | null = null;
  private readonly ssrc = randomInt(1, 0xffffffff);
  private remoteSsrc = 0;
  private baseSeq = -1;
  private maxSeq = 0;
  private cycles = 0;
  private received = 0;
  private lastSr: { ntpMid: number; at: number } | null = null;
  private firSeq = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private keyTimer: ReturnType<typeof setTimeout> | undefined;
  private forwardStartedAt = 0;
  private keyframeAfterForward = false;
  private pending: Buffer[] = [];
  private pendingHasKeyframe = false;
  private closed = false;
  firstPacketAt: number | null = null;
  get gotKeyframe() { return this.keyframeAfterForward; }
  get remote() { return `${this.opts.remoteAddress}:${this.opts.rtcpMux ? this.opts.remoteRtpPort : this.opts.remoteRtcpPort}`; }
  packets = 0;
  onFirstPacket?: () => void;
  onKeyframe?: () => void;

  constructor(public opts: RelayOptions) {}

  async open(): Promise<number> {
    const bound = await openPortPairWithRetry(this.opts.rtcpMux, this.opts.localPort);
    this.opts.localPort = bound.localPort;
    this.rtp = bound.rtp;
    this.rtcp = bound.rtcp;
    this.rtp.on('message', (msg, rinfo) => this.onRtpSocket(msg, rinfo));
    this.rtcp?.on('message', (msg, rinfo) => {
      if (!isAllowedRtpSource(rinfo.address, this.opts.remoteAddress)) return;
      this.onRtcp(msg);
    });
    this.timer = setInterval(() => this.sendRtcp(false), 5000);
    return this.opts.localPort;
  }

  update(o: Partial<RelayOptions>) { this.opts = { ...this.opts, ...o }; }

  forwardTo(rtpPort: number) {
    if (this.closed) return;
    this.target = { rtp: rtpPort, rtcp: rtpPort + 1 };
    this.forwardStartedAt = Date.now();
    this.keyframeAfterForward = this.pendingHasKeyframe;
    for (const m of this.pending) this.rtp.send(m, rtpPort, '127.0.0.1');
    this.pending = [];
    if (this.keyframeAfterForward) this.onKeyframe?.();
    if (this.opts.isVideo && !this.keyframeAfterForward) {
      this.requestKeyframe();
      this.scheduleKeyframeRequests(0);
    }
  }

  private scheduleKeyframeRequests(attempt: number) {
    clearTimeout(this.keyTimer);
    const delays = [400, 1200, 2500, 4000];
    const d = delays[Math.min(attempt, delays.length - 1)];
    this.keyTimer = setTimeout(() => {
      if (this.closed || this.keyframeAfterForward || !this.target) return;
      this.requestKeyframe();
      this.scheduleKeyframeRequests(attempt + 1);
    }, d);
  }

  private onRtpSocket(msg: Buffer, rinfo: dgram.RemoteInfo) {
    if (msg.length < 12 || msg[0] >> 6 !== 2) return;
    if (!isAllowedRtpSource(rinfo.address, this.opts.remoteAddress)) return;
    const pt = msg[1] & 0x7f;
    if (this.opts.rtcpMux && pt >= 64 && pt <= 95) return this.onRtcp(msg);
    const sourceIp = rinfo.address.replace(/^::ffff:/, '');
    if (sourceIp !== this.opts.remoteAddress && this.packets === 0) {
      if (!this.opts.remoteAddress || this.opts.remoteAddress === '0.0.0.0' || config.allowedSipSources.includes(sourceIp)) {
        this.opts.remoteAddress = sourceIp;
      }
    }
    this.packets++;
    this.received++;
    const seq = msg.readUInt16BE(2);
    this.remoteSsrc = msg.readUInt32BE(8);
    if (this.baseSeq < 0) { this.baseSeq = seq; this.maxSeq = seq; }
    else if (((seq - this.maxSeq) & 0xffff) < 0x8000) {
      if (seq < this.maxSeq) this.cycles += 0x10000;
      this.maxSeq = seq;
    }
    if (this.firstPacketAt === null) {
      this.firstPacketAt = Date.now();
      this.onFirstPacket?.();
    }
    if (this.opts.isVideo) {
      const cc = msg[0] & 0x0f;
      const ext = (msg[0] & 0x10) !== 0;
      let off = 12 + cc * 4;
      if (ext && msg.length >= off + 4) off += 4 + msg.readUInt16BE(off + 2) * 4;
      if (off < msg.length && h264HasKeyframe(msg.subarray(off))) {
        if (!this.target && this.pending.length < MAX_PENDING_PACKETS) this.pendingHasKeyframe = true;
        if (this.target && !this.keyframeAfterForward && Date.now() >= this.forwardStartedAt) {
          this.keyframeAfterForward = true;
          this.onKeyframe?.();
        }
      }
    }
    if (this.target) this.rtp.send(msg, this.target.rtp, '127.0.0.1');
    else if (this.pending.length < MAX_PENDING_PACKETS) this.pending.push(Buffer.from(msg));
  }

  private onRtcp(msg: Buffer) {
    let o = 0;
    while (o + 4 <= msg.length) {
      const pt = msg[o + 1];
      const len = (msg.readUInt16BE(o + 2) + 1) * 4;
      if (len <= 0 || o + len > msg.length) break;
      if (pt === 200 && o + 16 <= msg.length) {
        const ntpMid = msg.readUInt32BE(o + 10);
        this.lastSr = { ntpMid, at: Date.now() };
      }
      o += len;
    }
    if (this.target) (this.rtcp ?? this.rtp).send(msg, this.target.rtcp, '127.0.0.1');
  }

  private rr(): Buffer {
    const hasBlock = this.remoteSsrc !== 0;
    const rr = Buffer.alloc(hasBlock ? 32 : 8);
    rr[0] = 0x80 | (hasBlock ? 1 : 0);
    rr[1] = 201;
    rr.writeUInt16BE(rr.length / 4 - 1, 2);
    rr.writeUInt32BE(this.ssrc, 4);
    if (hasBlock) {
      rr.writeUInt32BE(this.remoteSsrc, 8);
      const expected = this.cycles + this.maxSeq - this.baseSeq + 1;
      const lost = Math.max(0, Math.min(0x7fffff, expected - this.received));
      rr.writeUInt32BE(lost & 0xffffff, 12);
      rr.writeUInt32BE((this.cycles + this.maxSeq) >>> 0, 16);
      rr.writeUInt32BE(0, 20);
      rr.writeUInt32BE(this.lastSr?.ntpMid ?? 0, 24);
      const dlsr = this.lastSr ? Math.round(((Date.now() - this.lastSr.at) / 1000) * 65536) : 0;
      rr.writeUInt32BE(dlsr >>> 0, 28);
    }
    const cname = Buffer.from('pexops-recorder');
    const sdesLen = Math.ceil((4 + 2 + cname.length + 1) / 4) * 4;
    const sdes = Buffer.alloc(4 + sdesLen);
    sdes[0] = 0x81;
    sdes[1] = 202;
    sdes.writeUInt16BE(sdes.length / 4 - 1, 2);
    sdes.writeUInt32BE(this.ssrc, 4);
    sdes[8] = 1;
    sdes[9] = cname.length;
    cname.copy(sdes, 10);
    return Buffer.concat([rr, sdes]);
  }

  private sendRtcp(withKeyframe: boolean) {
    if (this.closed) return;
    const parts = [this.rr()];
    if (withKeyframe && this.remoteSsrc) {
      const pli = Buffer.alloc(12);
      pli[0] = 0x81;
      pli[1] = 206;
      pli.writeUInt16BE(2, 2);
      pli.writeUInt32BE(this.ssrc, 4);
      pli.writeUInt32BE(this.remoteSsrc, 8);
      const fir = Buffer.alloc(20);
      fir[0] = 0x84;
      fir[1] = 206;
      fir.writeUInt16BE(4, 2);
      fir.writeUInt32BE(this.ssrc, 4);
      fir.writeUInt32BE(0, 8);
      fir.writeUInt32BE(this.remoteSsrc, 12);
      fir[16] = this.firSeq++ & 0xff;
      parts.push(pli, fir);
    }
    const sock = this.opts.rtcpMux || !this.rtcp ? this.rtp : this.rtcp;
    const port = this.opts.rtcpMux || !this.rtcp ? this.opts.remoteRtpPort : this.opts.remoteRtcpPort;
    if (!this.opts.remoteAddress || !port) return;
    sock.send(Buffer.concat(parts), port, this.opts.remoteAddress);
  }

  requestKeyframe() { if (!this.closed && this.opts.isVideo) this.sendRtcp(true); }

  close() {
    this.closed = true;
    this.pending = [];
    clearInterval(this.timer);
    clearTimeout(this.keyTimer);
    try { this.rtp.close(); } catch { /* đã đóng */ }
    try { this.rtcp?.close(); } catch { /* đã đóng */ }
  }
}
