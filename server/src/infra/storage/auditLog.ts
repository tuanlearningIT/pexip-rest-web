// Nhật ký kiểm toán: mỗi dòng một JSON trong DATA_DIR/audit.log (chỉ ghi thêm, xoay vòng 50MB).

import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditEntry } from '../../../../shared/recording.ts';
import { config } from '../../config.ts';

const file = () => join(config.dataDir, 'audit.log');
const MAX_BYTES = 50 * 1024 * 1024;

export function audit(e: Omit<AuditEntry, 'time'>) {
  try {
    mkdirSync(config.dataDir, { recursive: true });
    if (existsSync(file()) && statSync(file()).size > MAX_BYTES) renameSync(file(), `${file()}.1`);
    appendFileSync(file(), JSON.stringify({ time: Date.now(), ...e }) + '\n', { mode: 0o600 });
  } catch (err) {
    console.error('Không ghi được nhật ký kiểm toán:', (err as Error).message);
  }
}

export interface AuditQuery {
  from?: number;
  to?: number;
  user?: string;
  q?: string;
  limit?: number;
}

export async function readAudit(query: AuditQuery): Promise<{ entries: AuditEntry[]; total: number }> {
  const lines: string[] = [];
  for (const f of [`${file()}.1`, file()]) {
    try {
      const content = await readFile(f, 'utf8');
      lines.push(...content.split('\n'));
    } catch {
      // File chưa tồn tại hoặc vừa xoay vòng
    }
  }
  const q = query.q?.toLowerCase();
  const out: AuditEntry[] = [];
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
  return { entries: out.slice(0, Math.min(query.limit ?? 500, 5000)), total: out.length };
}
