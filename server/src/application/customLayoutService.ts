// Dịch vụ đọc và quản lý các file `custom_layout_*.json` (hoặc gói `.zip` theme của Pexip)
// từ thư mục `DATA_DIR/custom-layouts/` (và thư mục gốc repo nếu có file `custom_layout_*.json`).
// Lý do: Pexip Infinity REST API `/api/admin/configuration/v1/ivr_theme/` đặt trường `package` là write-only
// (GET luôn trả `package: null`), nên không thể tải ngược file ZIP từ Management Node qua API.

import { mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { CustomLayoutsSyncResponse, PexipCustomLayoutDefinition } from '../../../shared/cluster.ts';
import { config } from '../config.ts';
import { BadRequestError } from '../domain/errors.ts';
import {
  extractCustomLayoutsFromZip,
  isZipBuffer,
  parseCustomLayoutJson,
} from '../infra/zip/extractCustomLayouts.ts';

const CACHE_TTL_MS = 30_000;

export class CustomLayoutService {
  private cache: { layouts: PexipCustomLayoutDefinition[]; syncedAt: number; fileCount: number } | null = null;

  private get layoutsDir(): string {
    return path.resolve(config.dataDir, 'custom-layouts');
  }

  private get candidateRootDirs(): string[] {
    return Array.from(
      new Set([
        process.cwd(),
        path.resolve(process.cwd(), '..'),
        path.resolve(config.dataDir, '..'),
        path.resolve(config.dataDir, '..', '..'),
      ]),
    );
  }

  async getCustomLayouts(options?: { forceRefresh?: boolean }): Promise<CustomLayoutsSyncResponse> {
    const forceRefresh = Boolean(options?.forceRefresh);
    if (!forceRefresh && this.cache && Date.now() - this.cache.syncedAt < CACHE_TTL_MS) {
      return {
        layouts: this.cache.layouts,
        syncedAt: this.cache.syncedAt,
        source: 'cache',
        themeCount: this.cache.fileCount,
      };
    }

    const layoutMap = new Map<string, PexipCustomLayoutDefinition>();
    let fileCount = 0;

    // 1. Quét các file `custom_layout_*.json` ở thư mục dự án (dù chạy từ root hay server/)
    for (const rootDir of this.candidateRootDirs) {
      fileCount += this.scanDirectory(rootDir, layoutMap, true);
    }
    // 2. Quét thư mục `DATA_DIR/custom-layouts/` (hỗ trợ cả `.json` và `.zip` theme, ưu tiên ghi đè)
    fileCount += this.scanDirectory(this.layoutsDir, layoutMap, false);

    const layouts = Array.from(layoutMap.values());
    const syncedAt = Date.now();
    this.cache = { layouts, syncedAt, fileCount };

    return {
      layouts,
      syncedAt,
      source: 'disk',
      themeCount: fileCount,
    };
  }

  saveCustomLayout(rawPayload: unknown): PexipCustomLayoutDefinition {
    const def = parseCustomLayoutJson(JSON.stringify(rawPayload));
    if (!def) {
      throw new BadRequestError('File custom layout JSON không hợp lệ (thiếu name hoặc modes/slots)');
    }
    const safeName = def.name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (!safeName) throw new BadRequestError('Tên layout không hợp lệ');

    mkdirSync(this.layoutsDir, { recursive: true });
    const targetPath = path.join(this.layoutsDir, `custom_layout_${safeName}.json`);
    writeFileSync(targetPath, JSON.stringify(rawPayload, null, 2), 'utf8');
    this.cache = null;
    return def;
  }

  deleteCustomLayout(rawName: string): { ok: boolean } {
    const safeName = rawName.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (!safeName) throw new BadRequestError('Tên layout không hợp lệ');
    const targetPath = path.join(this.layoutsDir, `custom_layout_${safeName}.json`);
    try {
      unlinkSync(targetPath);
    } catch {
      // Bỏ qua nếu file không tồn tại
    }
    this.cache = null;
    return { ok: true };
  }

  private scanDirectory(
    dirPath: string,
    targetMap: Map<string, PexipCustomLayoutDefinition>,
    onlyPrefixedJson: boolean,
  ): number {
    let entries: string[];
    try {
      entries = readdirSync(dirPath);
    } catch {
      return 0;
    }

    let matchedFiles = 0;
    for (const fileName of entries) {
      const lower = fileName.toLowerCase();
      const isJson = onlyPrefixedJson
        ? lower.startsWith('custom_layout_') && lower.endsWith('.json')
        : lower.endsWith('.json');
      const isZip = !onlyPrefixedJson && lower.endsWith('.zip');
      if (!isJson && !isZip) continue;

      const fullPath = path.join(dirPath, fileName);
      try {
        const buf = readFileSync(fullPath);
        if (isZip && isZipBuffer(buf)) {
          const extracted = extractCustomLayoutsFromZip(buf, fileName);
          if (extracted.length > 0) matchedFiles += 1;
          for (const def of extracted) {
            targetMap.set(def.name.trim().toLowerCase(), def);
          }
        } else if (isJson) {
          const def = parseCustomLayoutJson(buf.toString('utf8'));
          if (def) {
            matchedFiles += 1;
            targetMap.set(def.name.trim().toLowerCase(), def);
          }
        }
      } catch {
        // Bỏ qua file lỗi đọc
      }
    }
    return matchedFiles;
  }
}
