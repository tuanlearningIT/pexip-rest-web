// SIP UAS cho recorder: nhận cuộc gọi từ Pexip qua UDP/TCP (5060).
// Giao tiếp với tầng nghiệp vụ thuần qua Hexagonal Ports (SessionCallPort & CallHangupPort).

import dgram from 'node:dgram';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { config } from '../config.ts';
import type {
  CallHangupPort,
  MediaCallHandle,
  RecorderEventEmitter,
  SessionCallPort,
} from '../domain/ports.ts';
import {
  header, headers, hostPortOf, makeResponse, param, parseMessage, serialize, StreamFramer, uriOf, userOf,
  type SipMessage,
} from './message.ts';

interface Peer { proto: 'udp' | 'tcp'; address: string; port: number; socket?: net.Socket }

interface Dialog {
  callId: string;
  localTag: string;
  remoteTag: string;
  localUri: string;
  remoteFrom: string;
  remoteTarget: string;
  routeSet: string[];
  localCSeq: number;
  peer: Peer;
  sessionId: string;
  segment: number;
  media: MediaCallHandle;
  confirmed: boolean;
  ended: boolean;
  retransmit?: ReturnType<typeof setTimeout>;
  lastResponse?: string;
}

const ALLOW = 'INVITE, ACK, BYE, CANCEL, OPTIONS, INFO, UPDATE';
const tag = () => randomBytes(6).toString('hex');
const branch = () => `z9hG4bK${randomBytes(8).toString('hex')}`;
const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

const MAX_TCP_SOCKETS = 64;
const TCP_IDLE_TIMEOUT_MS = 120_000;
const OUTBOUND_TCP_TIMEOUT_MS = 10_000;

export class SipUa implements CallHangupPort {
  private udp!: dgram.Socket;
  private tcp!: net.Server;
  private dialogs = new Map<string, Dialog>();
  private pendingInvites = new Map<string, { req: SipMessage; peer: Peer; cancelled: boolean }>();
  private tcpSockets = new Set<net.Socket>();

  constructor(
    private readonly sessions: SessionCallPort,
    private readonly emit: RecorderEventEmitter,
  ) { }

  async listen() {
    this.udp = dgram.createSocket('udp4');
    this.udp.on('message', (msg, r) => this.onRaw(msg.toString('utf8'), { proto: 'udp', address: r.address, port: r.port }));
    this.udp.on('error', (e) => log('SIP UDP lỗi:', e.message));
    await new Promise<void>((res) => this.udp.bind(config.sipPort, '0.0.0.0', () => res()));
    this.tcp = net.createServer((sock) => {
      if (this.tcpSockets.size >= MAX_TCP_SOCKETS) {
        log(`SIP TCP từ chối kết nối từ ${sock.remoteAddress ?? 'unknown'}: vượt giới hạn ${MAX_TCP_SOCKETS} socket`);
        sock.destroy();
        return;
      }
      this.tcpSockets.add(sock);
      sock.on('close', () => this.tcpSockets.delete(sock));
      sock.setKeepAlive(true, 30_000);
      sock.setTimeout(TCP_IDLE_TIMEOUT_MS, () => {
        sock.destroy();
      });
      const framer = new StreamFramer((raw) =>
        this.onRaw(raw, { proto: 'tcp', address: sock.remoteAddress?.replace(/^::ffff:/, '') ?? '', port: sock.remotePort ?? 0, socket: sock }),
      );
      sock.on('data', (d: Buffer) => framer.push(d));
      sock.on('error', () => { });
    });
    await new Promise<void>((res) => this.tcp.listen(config.sipPort, '0.0.0.0', () => res()));
    log(`SIP lắng nghe UDP/TCP ${config.sipPort}`);
  }

  private isAllowedOutboundPeer(address: string): boolean {
    const clean = address.replace(/^::ffff:/, '').trim();
    if (!clean || clean === '0.0.0.0' || clean === '::') return false;
    if (config.allowedSipSources.length > 0 && !config.allowedSipSources.includes(clean)) return false;
    return true;
  }

  private send(m: SipMessage, peer: Peer) {
    const raw = serialize(m);
    if (config.logSip) log(`SIP → ${peer.address}:${peer.port}/${peer.proto}\n${raw}`);
    if (peer.proto === 'udp') this.udp.send(raw, peer.port, peer.address);
    else if (peer.socket && !peer.socket.destroyed) peer.socket.write(raw);
    else {
      if (!this.isAllowedOutboundPeer(peer.address)) {
        log(`SIP TCP chặn kết nối ra tới đích không hợp lệ: ${peer.address}:${peer.port}`);
        return raw;
      }
      if (this.tcpSockets.size >= MAX_TCP_SOCKETS) {
        log(`SIP TCP bỏ qua kết nối ra tới ${peer.address}:${peer.port}: đã đầy giới hạn socket`);
        return raw;
      }
      const s = net.connect({ host: peer.address, port: peer.port }, () => {
        s.setTimeout(TCP_IDLE_TIMEOUT_MS, () => s.destroy());
        s.write(raw);
      });
      s.setTimeout(OUTBOUND_TCP_TIMEOUT_MS, () => s.destroy());
      this.tcpSockets.add(s);
      s.on('close', () => this.tcpSockets.delete(s));
      s.on('error', (e) => log('SIP TCP gửi lỗi:', e.message));
      const framer = new StreamFramer((r) => this.onRaw(r, { proto: 'tcp', address: peer.address, port: peer.port, socket: s }));
      s.on('data', (d: Buffer) => framer.push(d));
      peer.socket = s;
    }
    return raw;
  }

  private contact(peer: Peer, user: string) {
    return `<sip:${user}@${config.publicIp}:${config.sipPort}${peer.proto === 'tcp' ? ';transport=tcp' : ''}>`;
  }

  private onRaw(raw: string, peer: Peer) {
    let m: SipMessage;
    try { m = parseMessage(raw); } catch { return; }
    if (config.logSip) log(`SIP ← ${peer.address}:${peer.port}/${peer.proto}\n${raw}`);
    if (!m.isRequest) return;
    if (config.allowedSipSources.length && !config.allowedSipSources.includes(peer.address)) {
      if (m.method !== 'ACK') this.send(makeResponse(m, 403, 'Forbidden'), peer);
      return;
    }
    try {
      this.onRequest(m, peer);
    } catch (e) {
      log('SIP xử lý lỗi:', (e as Error).message);
      if (m.method !== 'ACK') this.send(makeResponse(m, 500, 'Server Internal Error'), peer);
    }
  }

  private onRequest(req: SipMessage, peer: Peer) {
    const callId = header(req, 'call-id') ?? '';
    const toTag = param(header(req, 'to'), 'tag');
    const dlg = this.dialogs.get(callId);

    switch (req.method) {
      case 'OPTIONS':
        this.send(makeResponse(req, 200, 'OK', [['allow', ALLOW], ['accept', 'application/sdp'], ['server', 'PexipOpsRecorder/1.0']], '', toTag ? undefined : tag()), peer);
        return;
      case 'INVITE':
        if (toTag && dlg) {
          void this.onReInvite(req, peer, dlg).catch((e) => {
            log('SIP re-INVITE lỗi:', (e as Error).message);
            this.send(makeResponse(req, 500, 'Server Internal Error'), peer);
          });
          return;
        }
        if (!toTag && dlg) return;
        void this.onInvite(req, peer).catch((e) => {
          log('SIP INVITE lỗi:', (e as Error).message);
          this.send(makeResponse(req, 500, 'Server Internal Error', [], '', tag()), peer);
        });
        return;
      case 'ACK':
        if (dlg) {
          dlg.confirmed = true;
          clearTimeout(dlg.retransmit);
          dlg.media.requestKeyframes();
        }
        return;
      case 'BYE':
        this.send(makeResponse(req, 200, 'OK'), peer);
        if (dlg) void this.endDialog(dlg, 'Pexip kết thúc cuộc gọi', true).catch((e) => log('SIP BYE endDialog lỗi:', (e as Error).message));
        return;
      case 'CANCEL': {
        this.send(makeResponse(req, 200, 'OK'), peer);
        const p = this.pendingInvites.get(callId);
        if (p) {
          p.cancelled = true;
          this.send(makeResponse(p.req, 487, 'Request Terminated', [], '', tag()), p.peer);
        }
        return;
      }
      case 'INFO':
      case 'UPDATE':
      case 'NOTIFY':
        this.send(makeResponse(req, dlg || !toTag ? 200 : 481, dlg || !toTag ? 'OK' : 'Call/Transaction Does Not Exist'), peer);
        return;
      default:
        this.send(makeResponse(req, 405, 'Method Not Allowed', [['allow', ALLOW]]), peer);
    }
  }

  private async onInvite(req: SipMessage, peer: Peer) {
    const callId = header(req, 'call-id') ?? '';
    const user = userOf(req.uri);
    const sessionId = user.replace(/^rec-/, '');
    const eligibility = user.startsWith('rec-') ? this.sessions.checkInvite(sessionId) : 'not_found';
    if (eligibility === 'not_found') {
      log(`Từ chối INVITE tới ${req.uri}: không có phiên ghi đang chờ`);
      this.send(makeResponse(req, 404, 'Not Found', [], '', tag()), peer);
      return;
    }
    if (eligibility === 'busy') {
      this.send(makeResponse(req, 486, 'Busy Here', [], '', tag()), peer);
      return;
    }
    if (!/application\/sdp/i.test(header(req, 'content-type') ?? '') || !req.body.trim()) {
      this.send(makeResponse(req, 488, 'Not Acceptable Here', [], '', tag()), peer);
      return;
    }
    const acquired = this.sessions.beginCall(sessionId);
    if (!acquired.ok) {
      this.send(makeResponse(req, acquired.reason === 'busy' ? 486 : 404, acquired.reason === 'busy' ? 'Busy Here' : 'Not Found', [], '', tag()), peer);
      return;
    }
    const media = acquired.handle;

    this.pendingInvites.set(callId, { req, peer, cancelled: false });
    this.send(makeResponse(req, 100, 'Trying'), peer);

    let answer: string;
    try {
      answer = await media.applyOffer(req.body);
    } catch (e) {
      this.pendingInvites.delete(callId);
      log(`[${sessionId}] lỗi media: ${(e as Error).message}`);
      this.send(makeResponse(req, 500, 'Server Internal Error', [], '', tag()), peer);
      await this.sessions.endCall(sessionId, media, `lỗi media: ${(e as Error).message}`);
      return;
    }
    const pending = this.pendingInvites.get(callId);
    this.pendingInvites.delete(callId);
    if (pending?.cancelled || !this.sessions.isSessionActive(sessionId)) {
      if (!pending?.cancelled) {
        this.send(makeResponse(req, 480, 'Temporarily Unavailable', [], '', tag()), peer);
      }
      await this.sessions.endCall(sessionId, media, pending?.cancelled ? 'Pexip hủy cuộc gọi' : 'phiên ghi đã dừng');
      return;
    }

    const localTag = tag();
    const dlg: Dialog = {
      callId,
      localTag,
      remoteTag: param(header(req, 'from'), 'tag') ?? '',
      localUri: uriOf(header(req, 'to')),
      remoteFrom: header(req, 'from') ?? '',
      remoteTarget: uriOf(header(req, 'contact')) || uriOf(header(req, 'from')),
      routeSet: headers(req, 'record-route'),
      localCSeq: 1,
      peer,
      sessionId,
      segment: media.segmentIndex,
      media,
      confirmed: false,
      ended: false,
    };
    this.dialogs.set(callId, dlg);
    const ok = makeResponse(req, 200, 'OK', [
      ['contact', this.contact(peer, user)],
      ['allow', ALLOW],
      ['supported', 'replaces'],
      ['server', 'PexipOpsRecorder/1.0'],
      ['content-type', 'application/sdp'],
    ], answer, localTag);
    dlg.lastResponse = this.send(ok, peer);
    if (peer.proto === 'udp') this.retransmit200(dlg, ok, 500);
    log(`[${sessionId}] cuộc gọi từ ${peer.address} (${peer.proto}) → đoạn ${media.segmentIndex}`);
    this.emit({ type: 'call_connected', sessionId, segment: media.segmentIndex, remote: `${peer.address}:${peer.port}` });
  }

  private retransmit200(dlg: Dialog, ok: SipMessage, delay: number, elapsed = 0) {
    dlg.retransmit = setTimeout(() => {
      if (dlg.confirmed || dlg.ended) return;
      if (elapsed + delay >= 32_000) {
        log(`[${dlg.sessionId}] không nhận được ACK — kết thúc cuộc gọi`);
        void this.endDialog(dlg, 'không nhận được ACK', false, true);
        return;
      }
      this.send(ok, dlg.peer);
      this.retransmit200(dlg, ok, Math.min(delay * 2, 4000), elapsed + delay);
    }, delay);
  }

  private async onReInvite(req: SipMessage, peer: Peer, dlg: Dialog) {
    if (!req.body.trim()) {
      this.send(makeResponse(req, 488, 'Not Acceptable Here'), peer);
      return;
    }
    const answer = await dlg.media.applyOffer(req.body);
    const contact = uriOf(header(req, 'contact'));
    if (contact) dlg.remoteTarget = contact;
    const ok = makeResponse(req, 200, 'OK', [
      ['contact', this.contact(peer, userOf(dlg.localUri))],
      ['allow', ALLOW],
      ['content-type', 'application/sdp'],
    ], answer);
    dlg.confirmed = false;
    clearTimeout(dlg.retransmit);
    dlg.lastResponse = this.send(ok, peer);
    if (peer.proto === 'udp') this.retransmit200(dlg, ok, 500);
    log(`[${dlg.sessionId}] re-INVITE đã xử lý`);
  }

  private async endDialog(dlg: Dialog, reason: string, byRemote: boolean, sendBye = false) {
    if (dlg.ended) return;
    dlg.ended = true;
    clearTimeout(dlg.retransmit);
    if (sendBye) this.sendBye(dlg);
    this.dialogs.delete(dlg.callId);
    if (this.sessions.isSessionActive(dlg.sessionId)) {
      this.emit({ type: 'call_ended', sessionId: dlg.sessionId, segment: dlg.segment, reason, byRemote });
    }
    await this.sessions.endCall(dlg.sessionId, dlg.media, reason);
    log(`[${dlg.sessionId}] kết thúc đoạn ${dlg.segment}: ${reason}`);
  }

  private sendBye(dlg: Dialog) {
    const target = hostPortOf(dlg.remoteTarget);
    const candidateAddress = target.host || dlg.peer.address;
    const useContactTarget = this.isAllowedOutboundPeer(candidateAddress);
    const peer: Peer = dlg.peer.socket && !dlg.peer.socket.destroyed
      ? dlg.peer
      : {
          proto: target.transport === 'tcp' ? 'tcp' : dlg.peer.proto,
          address: useContactTarget ? candidateAddress : dlg.peer.address,
          port: useContactTarget ? target.port : dlg.peer.port,
        };
    if (!this.isAllowedOutboundPeer(peer.address)) {
      log(`[${dlg.sessionId}] bỏ qua gửi BYE tới địa chỉ không được phép: ${peer.address}`);
      return;
    }
    const via = `SIP/2.0/${peer.proto.toUpperCase()} ${config.publicIp}:${config.sipPort};branch=${branch()};rport`;
    const hs: [string, string][] = [
      ['via', via],
      ['max-forwards', '70'],
      ['from', `<${dlg.localUri}>;tag=${dlg.localTag}`],
      ['to', dlg.remoteFrom],
      ['call-id', dlg.callId],
      ['cseq', `${++dlg.localCSeq} BYE`],
      ...dlg.routeSet.map((r): [string, string] => ['route', r]),
      ['user-agent', 'PexipOpsRecorder/1.0'],
    ];
    this.send({ isRequest: true, method: 'BYE', uri: dlg.remoteTarget, status: 0, reason: '', headers: hs, body: '' }, peer);
  }

  async hangupSession(sessionId: string) {
    const targets = [...this.dialogs.values()].filter((d) => d.sessionId === sessionId);
    for (const d of targets) {
      await this.endDialog(d, 'recorder gác máy (phiên dừng)', false, true);
    }
  }

  close() {
    for (const dlg of this.dialogs.values()) {
      if (dlg.retransmit) clearTimeout(dlg.retransmit);
    }
    this.dialogs.clear();
    this.pendingInvites.clear();
    for (const sock of this.tcpSockets) {
      try { sock.destroy(); } catch { /* đã đóng */ }
    }
    this.tcpSockets.clear();
    try { this.udp?.close(); } catch { /* đã đóng */ }
    try { this.tcp?.close(); } catch { /* đã đóng */ }
  }
}
