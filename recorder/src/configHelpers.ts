// Các hàm phân giải cấu hình thuần (không phụ thuộc side-effect nạp .env) cho Recorder.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export function resolveRecorderAssetPath(
  raw: string,
  rootDir: string,
  fileExists: (path: string) => boolean = existsSync,
): string {
  const trimmed = raw.trim();
  if (!trimmed || fileExists(trimmed)) return trimmed;
  const underRoot = resolve(rootDir, trimmed);
  if (fileExists(underRoot)) return underRoot;
  const underRecorder = resolve(rootDir, 'recorder', trimmed);
  if (fileExists(underRecorder)) return underRecorder;
  return trimmed;
}

export function resolveBackendPort(
  rawBackendPort: string,
  rawServerPort: string,
  defaultPort = 3000,
): number {
  const cleanBackend = rawBackendPort.trim();
  if (cleanBackend && cleanBackend.toLowerCase() !== 'auto') {
    const parsed = Number(cleanBackend);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
  }
  const cleanServer = rawServerPort.trim();
  if (cleanServer) {
    const parsed = Number(cleanServer);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) return parsed;
  }
  return defaultPort;
}

export function resolveTranscribeEngine(
  rawEngine: string,
  resolvedModelPath: string,
  fileExists: (path: string) => boolean = existsSync,
): 'none' | 'whisper-cpp' | 'openai' {
  const normalized = rawEngine.trim().toLowerCase();
  if (normalized === 'auto') {
    return resolvedModelPath && fileExists(resolvedModelPath) ? 'whisper-cpp' : 'none';
  }
  if (normalized === 'whisper-cpp' || normalized === 'openai' || normalized === 'none') {
    return normalized;
  }
  return 'none';
}
