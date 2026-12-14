// Tiện ích đọc biến môi trường thuần Node dùng chung giữa server/ và recorder/.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function resolveRepoRoot(fromMetaUrl: string): string {
  let dir = dirname(fileURLToPath(fromMetaUrl));
  for (let i = 0; i < 6; i++) {
    if (existsSync(resolve(dir, 'index.html')) && existsSync(resolve(dir, 'package.json'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

/** Nạp tệp .env nếu tồn tại mà KHÔNG ghi đè các biến môi trường đã đặt sẵn (như PORT). */
export function loadEnvFileIfExists(filePath: string): void {
  if (!existsSync(filePath)) return;
  try {
    const content = readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim().replace(/^export\s+/, '');
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (process.env[key] !== undefined && process.env[key] !== '') continue;
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      } else {
        val = val.replace(/\s+#.*$/, '').trim();
      }
      if (val !== '') process.env[key] = val;
    }
  } catch {
    // Bỏ qua lỗi đọc tệp .env cục bộ
  }
}

export function env(name: string, fallback?: string, hintFile = '.env.example'): string {
  const raw = process.env[name];
  const v = raw === undefined ? '' : raw.replace(/\r$/, '');
  if (v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Thiếu biến môi trường ${name} (xem ${hintFile})`);
  }
  return v;
}

export function envBool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  return /^(1|true|yes|on)$/i.test(v.replace(/\r$/, ''));
}
