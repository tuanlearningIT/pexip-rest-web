// Ghi file JSON nguyên tử (.tmp + rename) có retry cho lỗi khóa tạm thời trên Windows (EPERM/EBUSY/EACCES).

import { renameSync, writeFileSync } from 'node:fs';

export interface AtomicWriteOptions {
  mode?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

export function atomicWriteJsonSync(filePath: string, data: unknown, opts: AtomicWriteOptions = {}): void {
  const tmp = `${filePath}.tmp`;
  const payload = JSON.stringify(data, null, 2);
  if (opts.mode !== undefined) {
    writeFileSync(tmp, payload, { mode: opts.mode });
  } else {
    writeFileSync(tmp, payload);
  }
  const maxRetries = opts.maxRetries ?? 10;
  const retryDelayMs = opts.retryDelayMs ?? 50;
  for (let i = 0; ; i++) {
    try {
      renameSync(tmp, filePath);
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (i >= maxRetries || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
        throw e;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, retryDelayMs);
    }
  }
}
