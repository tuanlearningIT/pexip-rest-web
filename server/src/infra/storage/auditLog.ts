// Nhật ký kiểm toán: mỗi dòng một JSON trong DATA_DIR/audit.log (chỉ ghi thêm, xoay vòng 50MB).

import { appendFile, mkdir, open, rename, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditEntry } from '../../../../shared/recording.ts';
import { config } from '../../config.ts';

const file = () => join(config.dataDir, 'audit.log');
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_READ_BYTES_PER_FILE = 16 * 1024 * 1024;

let dirEnsured = false;
let writeQueue: Promise<void> = Promise.resolve();
let writesSinceSizeCheck = 0;

async function readTailLines(filePath: string): Promise<{ lines: string[]; truncated: boolean; scannedBytes: number }> {
  let fh;
  try {
    fh = await open(filePath, 'r');
    const st = await fh.stat();
    if (st.size === 0) return { lines: [], truncated: false, scannedBytes: 0 };
    const readSize = Math.min(st.size, MAX_READ_BYTES_PER_FILE);
    const offset = st.size - readSize;
    const buf = Buffer.allocUnsafe(readSize);
    const { bytesRead } = await fh.read(buf, 0, readSize, offset);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const lines = text.split('\n');
    // Nếu đọc cắt giữa dòng đầu tiên do giới hạn tail thì bỏ dòng vỡ đó
    if (offset > 0 && lines.length > 0) lines.shift();
    return { lines, truncated: offset > 0, scannedBytes: bytesRead };
  } catch {
    return { lines: [], truncated: false, scannedBytes: 0 };
  } finally {
    await fh?.close().catch(() => {});
  }
}

export function audit(e: Omit<AuditEntry, 'time'>) {
  const line = JSON.stringify({ time: Date.now(), ...e }) + '\n';
  writeQueue = writeQueue
    .then(async () => {
      const target = file();
      if (!dirEnsured) {
        await mkdir(config.dataDir, { recursive: true });
        dirEnsured = true;
      }
      if (++writesSinceSizeCheck >= 20) {
        writesSinceSizeCheck = 0;
        const st = await stat(target).catch(() => null);
        if (st && st.size > MAX_BYTES) {
          await rename(target, `${target}.1`).catch(() => {});
        }
      }
      await appendFile(target, line, { mode: 0o600 });
    })
    .catch((err: unknown) => {
      console.error('Không ghi được nhật ký kiểm toán:', (err as Error).message);
    });
}

export function flushAudit(): Promise<void> {
  return writeQueue;
}

export interface AuditQuery {
  from?: number;
  to?: number;
  user?: string;
  q?: string;
  limit?: number;
}

export interface AuditQueryResult {
  entries: AuditEntry[];
  total: number;
  truncated: boolean;
  scannedBytes: number;
}

export async function readAudit(query: AuditQuery): Promise<AuditQueryResult> {
  const rawLimit = Number(query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 5000) : 500;
  const q = query.q?.toLowerCase();
  const out: AuditEntry[] = [];
  let truncated = false;
  let scannedBytes = 0;
  for (const f of [file(), `${file()}.1`]) {
    const res = await readTailLines(f);
    if (res.truncated) truncated = true;
    scannedBytes += res.scannedBytes;
    const { lines } = res;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i]) continue;
      let e: AuditEntry;
      try { e = JSON.parse(lines[i]) as AuditEntry; } catch { continue; }
      if (query.from && e.time < query.from) continue;
      if (query.to && e.time > query.to) continue;
      if (query.user && e.user !== query.user) continue;
      if (q && !`${e.action} ${e.target} ${e.detail ?? ''}`.toLowerCase().includes(q)) continue;
      out.push(e);
    }
  }
  return { entries: out.slice(0, limit), total: out.length, truncated, scannedBytes };
}
