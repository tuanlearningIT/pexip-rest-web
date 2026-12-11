// Lưu trữ & truy xuất file logo Branding (PNG/JPEG/WEBP/SVG <= 512KB) trong DATA_DIR/branding/.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from '../../config.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { BrandingLogoStore } from '../../domain/ports.ts';

const ALLOWED_FILENAME_RE = /^logo\.(?:png|jpg|webp|svg)$/;
const DATA_URI_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,(.+)$/;
const MAX_LOGO_BYTES = 512 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_FORBIDDEN_RE = /<script\b|<foreignobject\b|<iframe\b|<object\b|<embed\b|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

export function validateLogoBuffer(ext: 'png' | 'jpg' | 'webp' | 'svg', buf: Buffer): void {
  if (buf.length === 0) throw new BadRequestError('File logo trống');
  if (buf.length > MAX_LOGO_BYTES) throw new BadRequestError('Logo tối đa 512 KB');

  if (ext === 'png') {
    if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new BadRequestError('Nội dung file không khớp định dạng PNG hợp lệ');
    }
    return;
  }

  if (ext === 'jpg') {
    if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
      throw new BadRequestError('Nội dung file không khớp định dạng JPEG hợp lệ');
    }
    return;
  }

  if (ext === 'webp') {
    if (
      buf.length < 12 ||
      buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buf.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      throw new BadRequestError('Nội dung file không khớp định dạng WEBP hợp lệ');
    }
    return;
  }

  const text = buf.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!/^<(?:svg|\?xml|!--)/i.test(text) || !/<svg\b/i.test(text)) {
    throw new BadRequestError('Nội dung file không phải SVG hợp lệ');
  }
  if (SVG_FORBIDDEN_RE.test(text)) {
    throw new BadRequestError('SVG chứa mã kịch bản hoặc thuộc tính không an toàn');
  }
}

export class DiskBrandingLogoStore implements BrandingLogoStore {
  constructor(private readonly dataDir = config.dataDir) {}

  saveLogoDataUrl(dataUrl: string): string {
    const m = dataUrl.match(DATA_URI_RE);
    if (!m) throw new BadRequestError('Định dạng ảnh logo không hợp lệ (chỉ hỗ trợ PNG, JPEG, WEBP, SVG)');
    const ext: 'png' | 'jpg' | 'webp' | 'svg' = m[1] === 'svg+xml' ? 'svg' : m[1] === 'jpeg' ? 'jpg' : (m[1] as 'png' | 'webp');
    const buf = Buffer.from(m[2], 'base64');
    validateLogoBuffer(ext, buf);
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
