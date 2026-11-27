// Phân tích SDP offer của Pexip và dựng SDP answer chỉ nhận (recvonly): audio, main, slides, BFCP.

export type StreamRole = 'audio' | 'main' | 'slides' | 'bfcp' | 'rejected';

export interface MediaOffer {
  index: number;
  media: string;
  port: number;
  proto: string;
  fmts: string[];
  attrs: string[];
  address: string;
}

export interface Codec {
  pt: number;
  name: string;
  clock: number;
  channels: number;
  fmtp: string | null;
}

export interface NegotiatedStream {
  index: number;
  role: StreamRole;
  offer: MediaOffer;
  codec: Codec | null;
  remoteAddress: string;
  remoteRtpPort: number;
  remoteRtcpPort: number;
  rtcpMux: boolean;
  direction: 'recvonly' | 'inactive';
  rejectReason?: string;
  bfcp?: { setup: string; confId: number; userId: number; floorIds: string[] };
}

const STATIC: Record<number, [string, number, number]> = { 0: ['PCMU', 8000, 1], 8: ['PCMA', 8000, 1], 9: ['G722', 8000, 1] };
const AUDIO_OK = ['opus', 'G722', 'PCMU', 'PCMA'];

export function parseSdp(sdp: string): { sessionAddress: string; media: MediaOffer[] } {
  const lines = sdp.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let sessionAddress = '';
  const media: MediaOffer[] = [];
  let cur: MediaOffer | null = null;
  for (const l of lines) {
    const type = l[0];
    const val = l.slice(2);
    if (type === 'm') {
      const [m, port, proto, ...fmts] = val.split(/\s+/);
      cur = { index: media.length, media: m, port: Number(port), proto, fmts, attrs: [], address: '' };
      media.push(cur);
    } else if (type === 'c') {
      const addr = val.split(/\s+/)[2] ?? '';
      if (cur) cur.address = addr;
      else sessionAddress = addr;
    } else if (type === 'a' && cur) {
      cur.attrs.push(val);
    }
  }
  for (const m of media) if (!m.address) m.address = sessionAddress;
  return { sessionAddress, media };
}

const attr = (m: MediaOffer, name: string) => m.attrs.find((a) => a === name || a.startsWith(`${name}:`))?.slice(name.length + 1);
const attrsOf = (m: MediaOffer, name: string) => m.attrs.filter((a) => a.startsWith(`${name}:`)).map((a) => a.slice(name.length + 1));

function codecs(m: MediaOffer): Codec[] {
  return m.fmts.map((f) => {
    const pt = Number(f);
    const map = attrsOf(m, 'rtpmap').find((r) => r.startsWith(`${pt} `));
    const fmtp = attrsOf(m, 'fmtp').find((r) => r.startsWith(`${pt} `))?.slice(String(pt).length + 1) ?? null;
    if (map) {
      const [name, clock, ch] = map.slice(String(pt).length + 1).split('/');
      return { pt, name, clock: Number(clock), channels: Number(ch ?? 1), fmtp };
    }
    const s = STATIC[pt];
    return { pt, name: s?.[0] ?? `pt${pt}`, clock: s?.[1] ?? 0, channels: s?.[2] ?? 1, fmtp };
  });
}

function pickAudio(m: MediaOffer): Codec | null {
  return codecs(m).find((c) => AUDIO_OK.some((n) => n.toLowerCase() === c.name.toLowerCase())) ?? null;
}

function pickH264(m: MediaOffer): Codec | null {
  const h = codecs(m).filter((c) => c.name.toUpperCase() === 'H264');
  return h.find((c) => /packetization-mode=1/.test(c.fmtp ?? '')) ?? h[0] ?? null;
}

export function negotiate(offerSdp: string): NegotiatedStream[] {
  const { media } = parseSdp(offerSdp);
  let haveMain = false;
  return media.map((m) => {
    const base = {
      index: m.index,
      offer: m,
      codec: null,
      remoteAddress: m.address,
      remoteRtpPort: m.port,
      remoteRtcpPort: Number(attr(m, 'rtcp')?.split(/\s+/)[0] ?? m.port + 1),
      rtcpMux: m.attrs.includes('rtcp-mux'),
      direction: (m.attrs.includes('inactive') || m.attrs.includes('recvonly') || m.port === 0 ? 'inactive' : 'recvonly') as 'recvonly' | 'inactive',
    };
    const reject = (why: string): NegotiatedStream => ({ ...base, role: 'rejected', rejectReason: why });
    if (m.port === 0) return reject('m-line đã bị tắt trong offer');
    if (m.media === 'application' && /BFCP/i.test(m.proto)) {
      if (m.proto.toUpperCase() !== 'TCP/BFCP') return reject(`BFCP qua ${m.proto} chưa hỗ trợ`);
      return {
        ...base,
        role: 'bfcp',
        bfcp: {
          setup: attr(m, 'setup') ?? 'actpass',
          confId: Number(attr(m, 'confid') ?? 0),
          userId: Number(attr(m, 'userid') ?? 0),
          floorIds: attrsOf(m, 'floorid'),
        },
      };
    }
    if (m.media !== 'audio' && m.media !== 'video') return reject(`không nhận ${m.media}`);
    if (/SAVP|DTLS|TLS/i.test(m.proto)) return reject(`${m.proto} (SRTP bắt buộc) chưa hỗ trợ — đặt mã hóa VMR là "best effort"`);
    if (m.media === 'audio') {
      const c = pickAudio(m);
      return c ? { ...base, role: 'audio', codec: c } : reject('không có codec âm thanh hỗ trợ');
    }
    const c = pickH264(m);
    if (!c) return reject('không có H.264');
    const content = attr(m, 'content');
    if (content === 'slides') return { ...base, role: 'slides', codec: c };
    if (haveMain) return reject('video phụ không cần ghi');
    haveMain = true;
    return { ...base, role: 'main', codec: c };
  });
}

export function buildAnswer(streams: NegotiatedStream[], localPorts: Map<number, number>, ip: string, sessId: number, version: number): string {
  const out = ['v=0', `o=pexops-rec ${sessId} ${version} IN IP4 ${ip}`, 's=Pexip Ops Recorder', `c=IN IP4 ${ip}`, 't=0 0'];
  for (const s of streams) {
    const m = s.offer;
    if (s.role === 'rejected') {
      out.push(`m=${m.media} 0 ${m.proto} ${m.fmts[0] ?? '0'}`);
      continue;
    }
    if (s.role === 'bfcp' && s.bfcp) {
      out.push(`m=application 9 TCP/BFCP *`, 'a=setup:active', 'a=connection:new', 'a=floorctrl:c-only');
      out.push(`a=confid:${s.bfcp.confId}`, `a=userid:${s.bfcp.userId}`);
      for (const f of s.bfcp.floorIds) out.push(`a=floorid:${f}`);
      continue;
    }
    const c = s.codec!;
    const port = localPorts.get(s.index)!;
    out.push(`m=${m.media} ${port} ${m.proto} ${c.pt}`);
    out.push(`a=rtpmap:${c.pt} ${c.name}/${c.clock}${c.channels > 1 ? `/${c.channels}` : ''}`);
    if (c.fmtp) out.push(`a=fmtp:${c.pt} ${c.fmtp}`);
    if (m.media === 'video') {
      out.push(`a=rtcp-fb:${c.pt} ccm fir`, `a=rtcp-fb:${c.pt} nack pli`);
      const content = attr(m, 'content');
      const label = attr(m, 'label');
      if (content) out.push(`a=content:${content}`);
      if (label) out.push(`a=label:${label}`);
    }
    if (s.rtcpMux) out.push('a=rtcp-mux');
    else out.push(`a=rtcp:${port + 1}`);
    out.push(`a=${s.direction}`);
  }
  return `${out.join('\r\n')}\r\n`;
}

export function ffmpegSdp(items: { media: 'audio' | 'video'; port: number; codec: Codec }[]): string {
  const out = ['v=0', 'o=- 0 0 IN IP4 127.0.0.1', 's=capture', 'c=IN IP4 127.0.0.1', 't=0 0'];
  for (const it of items) {
    const c = it.codec;
    out.push(`m=${it.media} ${it.port} RTP/AVP ${c.pt}`);
    out.push(`a=rtpmap:${c.pt} ${c.name}/${c.clock}${c.channels > 1 ? `/${c.channels}` : ''}`);
    if (c.fmtp) out.push(`a=fmtp:${c.pt} ${c.fmtp}`);
    out.push('a=recvonly');
  }
  return `${out.join('\r\n')}\r\n`;
}
