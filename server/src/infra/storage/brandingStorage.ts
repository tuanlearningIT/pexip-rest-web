// Lưu trữ & truy xuất file logo Branding (PNG/JPEG/WEBP/SVG <= 512KB) trong DATA_DIR/branding/.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../../config.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { BrandingLogoStore } from '../../domain/ports.ts';

const ALLOWED_FILENAME_RE = /^logo\.(?:png|jpg|webp|svg)$/;
const DATA_URI_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,(.+)$/;
const MAX_LOGO_BYTES = 512 * 1024;

export class DiskBrandingLogoStore implements BrandingLogoStore {
  constructor(private readonly dataDir = config.dataDir) {}

  saveLogoDataUrl(dataUrl: string): string {
    const m = dataUrl.match(DATA_URI_RE);
    if (!m) throw new BadRequestError('Định dạng ảnh logo không hợp lệ (chỉ hỗ trợ PNG, JPEG, WEBP, SVG)');
    const ext = m[1] === 'svg+xml' ? 'svg' : m[1] === 'jpeg' ? 'jpg' : m[1];
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > MAX_LOGO_BYTES) throw new BadRequestError('Logo tối đa 512 KB');
    const dir = join(this.dataDir, 'branding');
    mkdirSync(dir, { recursive: true });
    const filename = `logo.${ext}`;
    writeFileSync(join(dir, filename), buf);
    return `/api/branding/logo/${filename}?v=${Date.now()}`;
  }

  resolveLogoPath(filename: string): string | null {
    if (!ALLOWED_FILENAME_RE.test(filename)) return null;
    const f = join(this.dataDir, 'branding', filename);
    return existsSync(f) ? f : null;
  }
}
