// Lưu trữ & truy xuất file logo Branding (PNG/JPEG/WEBP/SVG <= 512KB) trong DATA_DIR/branding/.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveConfinedPath } from '../../../../shared/node/security.ts';
import { config } from '../../config.ts';
import { BadRequestError } from '../../domain/errors.ts';
import type { BrandingLogoStore } from '../../domain/ports.ts';

const ALLOWED_FILENAME_RE = /^(?:logo|background)\.(?:png|jpg|webp|svg)$/;
const DATA_URI_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,(.+)$/;
const MAX_LOGO_BYTES = 512 * 1024;
const MAX_BACKGROUND_BYTES = 2 * 1024 * 1024;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_FORBIDDEN_RE = /<!doctype\b|<!entity\b|<script\b|<foreignobject\b|<iframe\b|<object\b|<embed\b|\bon[a-z]+\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

export function validateLogoBuffer(
  ext: 'png' | 'jpg' | 'webp' | 'svg',
  buf: Buffer,
  maxBytes = MAX_LOGO_BYTES,
): void {
  if (buf.length === 0) throw new BadRequestError('File ảnh trống');
  if (buf.length > maxBytes) {
    const kb = Math.round(maxBytes / 1024);
    throw new BadRequestError(
      maxBytes === MAX_LOGO_BYTES ? 'Logo tối đa 512 KB' : `Dung lượng ảnh tối đa ${kb} KB`,
    );
  }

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
    return this.saveAssetDataUrl('logo', dataUrl, MAX_LOGO_BYTES);
  }

  saveBackgroundDataUrl(dataUrl: string): string {
    return this.saveAssetDataUrl('background', dataUrl, MAX_BACKGROUND_BYTES);
  }

  private saveAssetDataUrl(prefix: 'logo' | 'background', dataUrl: string, maxBytes: number): string {
    const m = dataUrl.match(DATA_URI_RE);
    if (!m) throw new BadRequestError('Định dạng ảnh không hợp lệ (chỉ hỗ trợ PNG, JPEG, WEBP, SVG)');
    const ext: 'png' | 'jpg' | 'webp' | 'svg' = m[1] === 'svg+xml' ? 'svg' : m[1] === 'jpeg' ? 'jpg' : (m[1] as 'png' | 'webp');
    const buf = Buffer.from(m[2], 'base64');
    validateLogoBuffer(ext, buf, maxBytes);
    const dir = join(this.dataDir, 'branding');
    mkdirSync(dir, { recursive: true });
    const filename = `${prefix}.${ext}`;
    const outPath = resolveConfinedPath(dir, filename);
    if (!outPath) throw new BadRequestError('Tên tệp ảnh không hợp lệ');
    writeFileSync(outPath, buf);
    return `/api/branding/logo/${filename}?v=${Date.now()}`;
  }

  resolveLogoPath(filename: string): string | null {
    if (!ALLOWED_FILENAME_RE.test(filename)) return null;
    const f = resolveConfinedPath(join(this.dataDir, 'branding'), filename);
    return f && existsSync(f) ? f : null;
  }
}
