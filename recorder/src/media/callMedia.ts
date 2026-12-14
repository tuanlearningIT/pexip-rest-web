// Điều phối luồng media của một cuộc gọi SIP: SDP negotiation + RtpRelay + BfcpClient + FFmpeg Capture.

import { createReadStream, createWriteStream, existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { RecordingSegment } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { MediaCallHandle, RecorderEventEmitter } from '../domain/ports.ts';
import { buildAnswer, ffmpegSdp, negotiate, type NegotiatedStream } from '../sip/sdp.ts';
import { BfcpClient } from './bfcp.ts';
import { Capture } from './ffmpeg.ts';
import { ports, RtpRelay } from './rtp.ts';

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

function streamSig(s: NegotiatedStream | undefined): string {
  if (!s || !s.codec) return 'none';
  return `${s.index}:${s.codec.name}:${s.codec.pt}:${s.codec.clock}`;
}

export class CallMedia implements MediaCallHandle {
  private streams: NegotiatedStream[] = [];
  private localPorts = new Map<number, number>();
  private relays = new Map<number, RtpRelay>();
  private captures: Capture[] = [];
  private mainCapture: Capture | null = null;
  private mainPartPaths: string[] = [];
  private mainRestartCount = 0;
  private bfcp: BfcpClient | null = null;
  private ffmpegPorts: number[] = [];
  private version = 1;
  private readonly sessId = Date.now() % 1_000_000_000;
  private slidesStarted = false;
  private mediaCheck: ReturnType<typeof setTimeout> | undefined;
  private bfcpTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private stopPromise: Promise<string | null> | null = null;

  constructor(
    private readonly sessionId: string,
    private readonly sessionDir: string,
    private readonly seg: RecordingSegment,
    private readonly emit: RecorderEventEmitter,
    /** Nhận tiếng PCM cho transcript trực tiếp (null = tắt). */
    private readonly audioSink: ((pcm: Buffer) => void) | null = null,
  ) {}

  get segmentIndex(): number {
    return this.seg.index;
  }

  private file(kind: 'main' | 'slides', ext: string) {
    return join(this.sessionDir, `seg-${String(this.seg.index).padStart(3, '0')}-${kind}.${ext}`);
  }

  async applyOffer(offer: string): Promise<string> {
    const prevMainSig = streamSig(this.stream('main'));
    const prevAudioSig = streamSig(this.stream('audio'));
    const next = negotiate(offer);
    for (const s of next) {
      if (s.role === 'rejected') {
        if (s.rejectReason) log(`[${this.sessionId}] bỏ m-line ${s.index} (${s.offer.media}): ${s.rejectReason}`);
        const old = this.relays.get(s.index);
        if (old) { old.close(); this.relays.delete(s.index); }
        continue;
      }
      if (s.role === 'bfcp') {
        if (!this.bfcp && s.bfcp && s.remoteRtpPort > 0 && s.bfcp.setup !== 'active') {
          this.bfcp = new BfcpClient(s.remoteAddress, s.remoteRtpPort, s.bfcp.confId, s.bfcp.userId);
          this.bfcp.onLog = (l) => log(`[${this.sessionId}] ${l}`);
          this.bfcp.onEvent = (p) => log(`[${this.sessionId}] BFCP ← ${p}`);
          clearTimeout(this.bfcpTimer);
          this.bfcpTimer = setTimeout(() => {
            this.bfcpTimer = undefined;
            if (!this.stopped) this.bfcp?.connect();
          }, 200);
        }
        continue;
      }
      let port = this.localPorts.get(s.index);
      if (port === undefined) {
        port = ports.alloc();
        this.localPorts.set(s.index, port);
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
        const boundPort = await relay.open();
        this.localPorts.set(s.index, boundPort);
        this.relays.set(s.index, relay);
      }
    }
    const first = this.streams.length === 0;
    this.streams = next;
    const nextMainSig = streamSig(this.stream('main'));
    const nextAudioSig = streamSig(this.stream('audio'));
    if (first) {
      this.startMainCapture();
    } else if (nextMainSig !== prevMainSig || nextAudioSig !== prevAudioSig) {
      log(`[${this.sessionId}] re-INVITE thay đổi codec/luồng (${prevMainSig}/${prevAudioSig} → ${nextMainSig}/${nextAudioSig}), khởi động lại ffmpeg`);
      await this.restartMainCapture();
    }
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

  private async restartMainCapture() {
    if (this.mainCapture) {
      await this.mainCapture.stop();
      this.mainCapture = null;
    }
    if (!this.stopped) this.startMainCapture();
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
      const relay = this.relays.get(s.index);
      if (!relay) continue;
      const fport = ports.alloc();
      this.ffmpegPorts.push(fport);
      items.push({ media: s.role === 'audio' ? 'audio' : 'video', port: fport, codec: s.codec! });
      forwards.push([relay, fport]);
    }
    if (!items.length) return;
    const sdpPath = this.file('main', 'sdp');
    writeFileSync(sdpPath, ffmpegSdp(items));
    const baseOutPath = this.file('main', 'ts');
    const outPath = this.mainRestartCount === 0
      ? baseOutPath
      : join(this.sessionDir, `seg-${String(this.seg.index).padStart(3, '0')}-main.part${this.mainRestartCount}.ts`);
    this.mainRestartCount++;
    this.mainPartPaths.push(outPath);

    const cap = new Capture('main', sdpPath, outPath, !!audio, audio && this.audioSink ? this.audioSink : undefined);
    cap.start();
    this.mainCapture = cap;
    this.captures.push(cap);
    void cap.waitReady(350).then((ready) => {
      if (!ready || this.stopped || this.mainCapture !== cap) return;
      forwards.forEach(([r, p]) => r.forwardTo(p));
    });
    if (main) {
      const relay = this.relays.get(main.index);
      if (relay && !relay.onFirstPacket) {
        relay.onFirstPacket = () => {
          this.seg.mainStartedAt = Date.now();
          this.emit({ type: 'media_started', sessionId: this.sessionId, segment: this.seg.index, stream: 'main' });
        };
      }
    }
  }

  private prepareSlides() {
    const s = this.stream('slides');
    if (!s || this.slidesStarted) return;
    const relay = this.relays.get(s.index);
    if (!relay || relay.onFirstPacket) return;
    relay.onFirstPacket = () => {
      if (this.slidesStarted || this.stopped) return;
      this.slidesStarted = true;
      this.seg.slidesStartedAt = Date.now();
      const fport = ports.alloc();
      this.ffmpegPorts.push(fport);
      const sdpPath = this.file('slides', 'sdp');
      writeFileSync(sdpPath, ffmpegSdp([{ media: 'video', port: fport, codec: s.codec! }]));
      const cap = new Capture('slides', sdpPath, this.file('slides', 'ts'), false);
      cap.start();
      this.captures.push(cap);
      void cap.waitReady(350).then((ready) => {
        if (ready && !this.stopped) relay.forwardTo(fport);
      });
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

  private async mergeMainParts() {
    if (this.mainPartPaths.length <= 1) return;
    const baseOut = this.file('main', 'ts');
    for (const part of this.mainPartPaths.slice(1)) {
      if (!existsSync(part)) continue;
      try {
        const size = statSync(part).size;
        if (size > 0) {
          await pipeline(createReadStream(part), createWriteStream(baseOut, { flags: 'a' }));
        }
      } catch (e) {
        log(`[${this.sessionId}] lỗi ghép đoạn re-INVITE ${part}: ${(e as Error).message}`);
      } finally {
        try { rmSync(part); } catch { /* ignore */ }
      }
    }
  }

  private async doStop(): Promise<string | null> {
    clearTimeout(this.mediaCheck);
    clearTimeout(this.bfcpTimer);
    this.bfcpTimer = undefined;

    const report = this.mediaReport();
    const problem = this.mediaProblem();
    log(`[${this.sessionId}] đoạn ${this.seg.index} kết thúc, media nhận được: ${JSON.stringify(report)}`);
    this.bfcp?.close();
    this.bfcp = null;
    for (const r of this.relays.values()) r.close();
    this.relays.clear();
    await Promise.all(this.captures.map((c) => c.stop()));
    await this.mergeMainParts();
    for (const p of this.localPorts.values()) ports.free(p);
    this.localPorts.clear();
    for (const p of this.ffmpegPorts) ports.free(p);
    this.ffmpegPorts = [];
    for (const kind of ['main', 'slides'] as const) {
      const sdp = this.file(kind, 'sdp');
      if (existsSync(sdp)) rmSync(sdp);
    }
    const mainPath = this.file('main', 'ts');
    const mainCap = this.captures.find((c) => c.label === 'main');
    const empty = (f: string) => !existsSync(f) || statSync(f).size < 1000;
    if (problem && (!mainCap || empty(mainPath))) return problem;
    if (mainCap && empty(mainPath)) return mainCap.lastError() || 'không nhận được hình';
    return null;
  }
}
