// Điều phối luồng media của một cuộc gọi SIP: SDP negotiation + RtpRelay + BfcpClient + FFmpeg Capture.

import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RecordingSegment } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { MediaCallHandle, RecorderEventEmitter } from '../domain/ports.ts';
import { buildAnswer, ffmpegSdp, negotiate, type NegotiatedStream } from '../sip/sdp.ts';
import { BfcpClient } from './bfcp.ts';
import { Capture } from './ffmpeg.ts';
import { ports, RtpRelay } from './rtp.ts';

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

export class CallMedia implements MediaCallHandle {
  private streams: NegotiatedStream[] = [];
  private localPorts = new Map<number, number>();
  private relays = new Map<number, RtpRelay>();
  private captures: Capture[] = [];
  private bfcp: BfcpClient | null = null;
  private ffmpegPorts: number[] = [];
  private version = 1;
  private readonly sessId = Date.now() % 1_000_000_000;
  private slidesStarted = false;
  private mediaCheck: ReturnType<typeof setTimeout> | undefined;
  private bfcpTimer: ReturnType<typeof setTimeout> | undefined;
  private forwardTimers = new Set<ReturnType<typeof setTimeout>>();
  private stopped = false;
  private stopPromise: Promise<string | null> | null = null;

  constructor(
    private readonly sessionId: string,
    private readonly sessionDir: string,
    private readonly seg: RecordingSegment,
    private readonly emit: RecorderEventEmitter,
  ) {}

  get segmentIndex(): number {
    return this.seg.index;
  }

  private file(kind: 'main' | 'slides', ext: string) {
    return join(this.sessionDir, `seg-${String(this.seg.index).padStart(3, '0')}-${kind}.${ext}`);
  }

  async applyOffer(offer: string): Promise<string> {
    if (this.stopped) throw new Error('Phiên ghi đã dừng');
    const next = negotiate(offer);
    let pendingBfcp: { address: string; port: number; confId: number; userId: number } | null = null;
    for (const s of next) {
      if (this.stopped) throw new Error('Phiên ghi đã dừng');
      if (s.role === 'rejected') {
        if (s.rejectReason) log(`[${this.sessionId}] bỏ m-line ${s.index} (${s.offer.media}): ${s.rejectReason}`);
        const old = this.relays.get(s.index);
        if (old) { old.close(); this.relays.delete(s.index); }
        continue;
      }
      if (s.role === 'bfcp') {
        if (!this.stopped && !this.bfcp && s.bfcp && s.remoteRtpPort > 0 && s.bfcp.setup !== 'active') {
          pendingBfcp = {
            address: s.remoteAddress,
            port: s.remoteRtpPort,
            confId: s.bfcp.confId,
            userId: s.bfcp.userId,
          };
        }
        continue;
      }
      let port = this.localPorts.get(s.index);
      let newlyAllocated = false;
      if (port === undefined) {
        port = ports.alloc();
        this.localPorts.set(s.index, port);
        newlyAllocated = true;
      }
      const existing = this.relays.get(s.index);
      if (existing) {
        existing.update({
          remoteAddress: s.remoteAddress,
          remoteRtpPort: s.remoteRtpPort,
          remoteRtcpPort: s.remoteRtcpPort,
          rtcpMux: s.rtcpMux,
        });
      } else {
        const relay = new RtpRelay({
          localPort: port,
          remoteAddress: s.remoteAddress,
          remoteRtpPort: s.remoteRtpPort,
          remoteRtcpPort: s.remoteRtcpPort,
          rtcpMux: s.rtcpMux,
          isVideo: s.role !== 'audio',
          clock: s.codec!.clock,
        });
        try {
          await relay.open();
        } catch (err) {
          relay.close();
          if (newlyAllocated && this.localPorts.delete(s.index)) ports.free(port);
          throw err;
        }
        if (this.stopped) {
          relay.close();
          if (this.localPorts.delete(s.index)) ports.free(port);
          throw new Error('Phiên ghi đã dừng trong lúc mở cổng RTP');
        }
        this.relays.set(s.index, relay);
      }
    }
    if (this.stopped) throw new Error('Phiên ghi đã dừng');
    if (pendingBfcp && !this.bfcp) {
      this.bfcp = new BfcpClient(pendingBfcp.address, pendingBfcp.port, pendingBfcp.confId, pendingBfcp.userId);
      this.bfcp.onLog = (l) => log(`[${this.sessionId}] ${l}`);
      this.bfcp.onEvent = (p) => log(`[${this.sessionId}] BFCP ← ${p}`);
      clearTimeout(this.bfcpTimer);
      this.bfcpTimer = setTimeout(() => {
        this.bfcpTimer = undefined;
        if (!this.stopped) this.bfcp?.connect();
      }, 200);
    }
    const first = this.streams.length === 0;
    this.streams = next;
    if (first) this.startMainCapture();
    this.prepareSlides();
    return buildAnswer(this.streams, this.localPorts, config.publicIp, this.sessId, this.version++);
  }

  private stream(role: 'audio' | 'main' | 'slides') {
    return this.streams.find((s) => s.role === role);
  }

  private mediaReport() {
    return this.streams
      .filter((s) => s.role === 'audio' || s.role === 'main' || s.role === 'slides')
      .map((s) => {
        const r = this.relays.get(s.index);
        const port = this.localPorts.get(s.index);
        return { role: s.role, port, packets: r?.packets ?? 0, keyframe: s.role === 'audio' ? true : !!r?.gotKeyframe, codec: s.codec?.name };
      });
  }

  private mediaProblem(): string | null {
    const rep = this.mediaReport();
    const main = rep.find((x) => x.role === 'main');
    const audio = rep.find((x) => x.role === 'audio');
    if (!main && !audio) return 'Pexip không đề nghị luồng hình/tiếng nào recorder nhận được';
    if ((main?.packets ?? 0) === 0 && (audio?.packets ?? 0) === 0) {
      return `không nhận được gói RTP nào từ Pexip (cổng ${rep.map((x) => x.port).join(', ')}): kiểm tra tường lửa UDP ${config.rtpPortMin}–${config.rtpPortMax} và RECORDER_PUBLIC_IP=${config.publicIp}`;
    }
    if (main && main.packets === 0) return 'chỉ nhận được tiếng, không có gói hình chính';
    if (main && !main.keyframe) return `nhận ${main.packets} gói hình nhưng chưa có khung hình khóa (IDR)`;
    return null;
  }

  private startMainCapture() {
    clearTimeout(this.mediaCheck);
    this.mediaCheck = setTimeout(() => {
      const p = this.mediaProblem();
      if (p) log(`[${this.sessionId}] CẢNH BÁO đoạn ${this.seg.index}: ${p}`);
      else log(`[${this.sessionId}] media OK đoạn ${this.seg.index}: ${JSON.stringify(this.mediaReport())}`);
    }, 10_000);
    const audio = this.stream('audio');
    const main = this.stream('main');
    if (!main && !audio) return;
    const items: Parameters<typeof ffmpegSdp>[0] = [];
    const forwards: [RtpRelay, number][] = [];
    for (const s of [main, audio]) {
      if (!s) continue;
      const fport = ports.alloc();
      this.ffmpegPorts.push(fport);
      items.push({ media: s.role === 'audio' ? 'audio' : 'video', port: fport, codec: s.codec! });
      forwards.push([this.relays.get(s.index)!, fport]);
    }
    const sdpPath = this.file('main', 'sdp');
    writeFileSync(sdpPath, ffmpegSdp(items));
    const cap = new Capture('main', sdpPath, this.file('main', 'ts'), !!audio);
    cap.start();
    this.captures.push(cap);
    const t = setTimeout(() => {
      this.forwardTimers.delete(t);
      if (this.stopped) return;
      forwards.forEach(([r, p]) => r.forwardTo(p));
    }, 300);
    this.forwardTimers.add(t);
    if (main) {
      const relay = this.relays.get(main.index)!;
      relay.onFirstPacket = () => {
        this.seg.mainStartedAt = Date.now();
        this.emit({ type: 'media_started', sessionId: this.sessionId, segment: this.seg.index, stream: 'main' });
      };
    }
  }

  private prepareSlides() {
    const s = this.stream('slides');
    if (!s || this.slidesStarted) return;
    const relay = this.relays.get(s.index);
    if (!relay || relay.onFirstPacket) return;
    relay.onFirstPacket = () => {
      if (this.slidesStarted) return;
      this.slidesStarted = true;
      this.seg.slidesStartedAt = Date.now();
      const fport = ports.alloc();
      this.ffmpegPorts.push(fport);
      const sdpPath = this.file('slides', 'sdp');
      writeFileSync(sdpPath, ffmpegSdp([{ media: 'video', port: fport, codec: s.codec! }]));
      const cap = new Capture('slides', sdpPath, this.file('slides', 'ts'), false);
      cap.start();
      this.captures.push(cap);
      const t = setTimeout(() => {
        this.forwardTimers.delete(t);
        if (!this.stopped) relay.forwardTo(fport);
      }, 300);
      this.forwardTimers.add(t);
      this.emit({ type: 'media_started', sessionId: this.sessionId, segment: this.seg.index, stream: 'slides' });
    };
  }

  requestKeyframes() {
    for (const s of this.streams) {
      if (s.role === 'main' || s.role === 'slides') this.relays.get(s.index)?.requestKeyframe();
    }
  }

  stop(): Promise<string | null> {
    if (this.stopPromise) return this.stopPromise;
    this.stopped = true;
    this.stopPromise = this.doStop();
    return this.stopPromise;
  }

  private async doStop(): Promise<string | null> {
    clearTimeout(this.mediaCheck);
    clearTimeout(this.bfcpTimer);
    this.bfcpTimer = undefined;
    for (const t of this.forwardTimers) clearTimeout(t);
    this.forwardTimers.clear();

    const report = this.mediaReport();
    const problem = this.mediaProblem();
    log(`[${this.sessionId}] đoạn ${this.seg.index} kết thúc, media nhận được: ${JSON.stringify(report)}`);
    this.bfcp?.close();
    this.bfcp = null;
    for (const r of this.relays.values()) r.close();
    this.relays.clear();
    await Promise.all(this.captures.map((c) => c.stop()));
    for (const p of this.localPorts.values()) ports.free(p);
    this.localPorts.clear();
    for (const p of this.ffmpegPorts) ports.free(p);
    this.ffmpegPorts = [];
    for (const kind of ['main', 'slides'] as const) {
      const sdp = this.file(kind, 'sdp');
      if (existsSync(sdp)) rmSync(sdp);
    }
    const mainCap = this.captures.find((c) => c.label === 'main');
    const empty = (f: string) => !existsSync(f) || statSync(f).size < 1000;
    if (problem && (!mainCap || empty(mainCap.outPath))) return problem;
    if (mainCap && empty(mainCap.outPath)) return mainCap.lastError() || 'không nhận được hình';
    return null;
  }
}
