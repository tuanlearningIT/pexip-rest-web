// Client BFCP tối thiểu (RFC 4582 / RFC 8855) qua TCP để nhận luồng trình chiếu riêng.

import net from 'node:net';
import { randomInt } from 'node:crypto';

const P = {
  FloorRequestStatus: 4, FloorStatus: 8, Hello: 11, HelloAck: 12, Error: 13,
  FloorRequestStatusAck: 14, FloorStatusAck: 15, Goodbye: 16, GoodbyeAck: 17,
} as const;
const NAMES: Record<number, string> = Object.fromEntries(Object.entries(P).map(([k, v]) => [v, k]));

export class BfcpClient {
  private sock: net.Socket | null = null;
  private buf = Buffer.alloc(0);
  private version = 1;
  private closed = false;
  onEvent?: (primitive: string) => void;
  onLog?: (line: string) => void;

  constructor(private host: string, private port: number, private confId: number, private userId: number) {}

  connect() {
    if (this.closed) return;
    const s = net.connect({ host: this.host, port: this.port });
    this.sock = s;
    s.setNoDelay(true);
    s.on('connect', () => {
      this.onLog?.(`BFCP đã kết nối ${this.host}:${this.port}`);
      this.send(P.Hello, randomInt(1, 0xffff));
    });
    s.on('data', (d: Buffer) => this.onData(d));
    s.on('error', (e) => this.onLog?.(`BFCP lỗi: ${e.message}`));
    s.on('close', () => { this.sock = null; });
  }

  private send(primitive: number, tid: number) {
    if (!this.sock) return;
    const h = Buffer.alloc(12);
    h[0] = this.version << 5;
    h[1] = primitive;
    h.writeUInt16BE(0, 2);
    h.writeUInt32BE(this.confId >>> 0, 4);
    h.writeUInt16BE(tid & 0xffff, 8);
    h.writeUInt16BE(this.userId & 0xffff, 10);
    this.sock.write(h);
  }

  private onData(d: Buffer) {
    const MAX_BFCP_BUF_BYTES = 256 * 1024;
    if (this.buf.length + d.length > MAX_BFCP_BUF_BYTES) {
      this.buf = Buffer.alloc(0);
      this.sock?.destroy();
      return;
    }
    this.buf = Buffer.concat([this.buf, d]);
    while (this.buf.length >= 12) {
      const len = 12 + this.buf.readUInt16BE(2) * 4;
      if (this.buf.length < len) return;
      const msg = this.buf.subarray(0, len);
      this.buf = this.buf.subarray(len);
      const ver = msg[0] >> 5;
      const primitive = msg[1];
      const tid = msg.readUInt16BE(8);
      if (ver === 1 || ver === 2) this.version = ver;
      const name = NAMES[primitive] ?? `primitive ${primitive}`;
      this.onEvent?.(name);
      if (ver === 2 && tid !== 0) {
        if (primitive === P.FloorStatus) this.send(P.FloorStatusAck, tid);
        else if (primitive === P.FloorRequestStatus) this.send(P.FloorRequestStatusAck, tid);
      }
      if (primitive === P.Goodbye) {
        this.send(P.GoodbyeAck, tid);
        this.close();
      }
    }
  }

  close() {
    this.closed = true;
    this.buf = Buffer.alloc(0);
    this.sock?.destroy();
    this.sock = null;
  }
}
