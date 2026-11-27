// Phân tích và tạo bản tin SIP (RFC 3261) cho UAS ghi hình.

export interface SipMessage {
  isRequest: boolean;
  method: string;
  uri: string;
  status: number;
  reason: string;
  headers: [string, string][];
  body: string;
}

const COMPACT: Record<string, string> = {
  v: 'via', f: 'from', t: 'to', i: 'call-id', m: 'contact', l: 'content-length',
  c: 'content-type', k: 'supported', s: 'subject', e: 'content-encoding', o: 'event', r: 'refer-to',
};

const CANONICAL: Record<string, string> = {
  via: 'Via', from: 'From', to: 'To', 'call-id': 'Call-ID', cseq: 'CSeq', contact: 'Contact',
  'content-type': 'Content-Type', 'content-length': 'Content-Length', 'max-forwards': 'Max-Forwards',
  'user-agent': 'User-Agent', server: 'Server', allow: 'Allow', supported: 'Supported',
  'record-route': 'Record-Route', route: 'Route', 'session-expires': 'Session-Expires',
};

export function parseMessage(raw: string): SipMessage {
  const sep = raw.indexOf('\r\n\r\n');
  const head = sep >= 0 ? raw.slice(0, sep) : raw;
  const body = sep >= 0 ? raw.slice(sep + 4) : '';
  const lines = head.replace(/\r\n[ \t]+/g, ' ').split('\r\n');
  const start = lines.shift() ?? '';
  const headers: [string, string][] = [];
  for (const l of lines) {
    const i = l.indexOf(':');
    if (i <= 0) continue;
    let name = l.slice(0, i).trim().toLowerCase();
    name = COMPACT[name] ?? name;
    headers.push([name, l.slice(i + 1).trim()]);
  }
  if (start.startsWith('SIP/2.0')) {
    const m = start.match(/^SIP\/2\.0\s+(\d{3})\s*(.*)$/);
    const cseq = headers.find(([n]) => n === 'cseq')?.[1] ?? '';
    return { isRequest: false, method: cseq.split(/\s+/)[1] ?? '', uri: '', status: Number(m?.[1] ?? 0), reason: m?.[2] ?? '', headers, body };
  }
  const [method = '', uri = ''] = start.split(/\s+/);
  return { isRequest: true, method: method.toUpperCase(), uri, status: 0, reason: '', headers, body };
}

export const header = (m: SipMessage, name: string) => m.headers.find(([n]) => n === name)?.[1];
export const headers = (m: SipMessage, name: string) => m.headers.filter(([n]) => n === name).map(([, v]) => v);

export function serialize(m: SipMessage): string {
  const start = m.isRequest ? `${m.method} ${m.uri} SIP/2.0` : `SIP/2.0 ${m.status} ${m.reason}`;
  const hs = m.headers
    .filter(([n]) => n !== 'content-length')
    .map(([n, v]) => `${CANONICAL[n] ?? n.replace(/(^|-)([a-z])/g, (_, d: string, c: string) => d + c.toUpperCase())}: ${v}`);
  hs.push(`Content-Length: ${Buffer.byteLength(m.body)}`);
  return `${start}\r\n${hs.join('\r\n')}\r\n\r\n${m.body}`;
}

export function param(value: string | undefined, name: string): string | undefined {
  if (!value) return undefined;
  const m = value.match(new RegExp(`;\\s*${name}=([^;>,\\s]+)`, 'i'));
  return m?.[1];
}

export function uriOf(value: string | undefined): string {
  if (!value) return '';
  const m = value.match(/<([^>]+)>/);
  return (m ? m[1] : value.split(';')[0]).trim();
}

export function userOf(uri: string): string {
  const m = uri.match(/^sips?:([^@;>]+)@/i);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

export function hostPortOf(uri: string): { host: string; port: number; transport: string | undefined } {
  const m = uri.match(/^sips?:(?:[^@]*@)?(\[[^\]]+\]|[^:;>]+)(?::(\d+))?/i);
  return { host: (m?.[1] ?? '').replace(/^\[|\]$/g, ''), port: Number(m?.[2] ?? 5060), transport: param(uri, 'transport')?.toLowerCase() };
}

export function makeResponse(req: SipMessage, status: number, reason: string, extra: [string, string][] = [], body = '', toTag?: string): SipMessage {
  const hs: [string, string][] = [];
  for (const [n, v] of req.headers) {
    if (n === 'via' || n === 'from' || n === 'call-id' || n === 'cseq' || n === 'record-route') hs.push([n, v]);
    if (n === 'to') hs.push([n, toTag && !param(v, 'tag') ? `${v};tag=${toTag}` : v]);
  }
  return { isRequest: false, method: req.method, uri: '', status, reason, headers: [...hs, ...extra], body };
}

const MAX_SIP_BODY_BYTES = 256 * 1024;

export class StreamFramer {
  private buf = Buffer.alloc(0);
  constructor(private onMessage: (raw: string) => void) {}
  push(chunk: Buffer) {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      while (this.buf.length >= 2 && this.buf[0] === 0x0d && this.buf[1] === 0x0a) this.buf = this.buf.subarray(2);
      const end = this.buf.indexOf('\r\n\r\n');
      if (end < 0) {
        if (this.buf.length > 64 * 1024) this.buf = Buffer.alloc(0);
        return;
      }
      const head = this.buf.subarray(0, end).toString('utf8');
      const m = head.match(/^(?:content-length|l)\s*:\s*(\d+)/im);
      const len = m ? Number(m[1]) : 0;
      if (!Number.isFinite(len) || len < 0 || len > MAX_SIP_BODY_BYTES) {
        this.buf = Buffer.alloc(0);
        return;
      }
      const total = end + 4 + len;
      if (this.buf.length < total) return;
      const raw = this.buf.subarray(0, total).toString('utf8');
      this.buf = this.buf.subarray(total);
      this.onMessage(raw);
    }
  }
}
