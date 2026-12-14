// Đóng gói & xuất bản gói Pexip IVR Theme (theme_version: 2 + background.jpg 1920x1080)
// lên Pexip Infinity Management Node qua /api/admin/configuration/v1/ivr_theme/.

import { randomUUID } from 'node:crypto';
import type { PexipIvrTheme } from '../../../shared/cluster.ts';
import { BadRequestError, OpsError } from '../domain/errors.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { validateLogoBuffer } from '../infra/storage/brandingStorage.ts';
import { buildZipArchive } from '../infra/zip/buildZip.ts';

const MAX_THEME_JPEG_BYTES = 3 * 1024 * 1024;

function extractJpegBuffer(rawBase64: string): Buffer {
  const cleaned = rawBase64.replace(/^data:image\/jpeg;base64,/i, '').trim();
  if (!cleaned) throw new BadRequestError('Thiếu dữ liệu ảnh nền JPEG 1920x1080');
  const buf = Buffer.from(cleaned, 'base64');
  validateLogoBuffer('jpg', buf, MAX_THEME_JPEG_BYTES);
  return buf;
}

function buildMultipartPackage(zipBuf: Buffer, boundary: string): Buffer {
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="package"; filename="branding_theme.zip"\r\n` +
      `Content-Type: application/zip\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return Buffer.concat([head, zipBuf, tail]);
}

export async function publishBrandingIvrTheme(
  payload: Record<string, unknown>,
  listThemes: () => Promise<PexipIvrTheme[]>,
): Promise<PexipIvrTheme> {
  if (!mgmt.configured()) {
    throw new OpsError('Chưa cấu hình PEXIP_HOST trong server/.env để đẩy IVR Theme lên Pexip MCU');
  }
  const rawName = typeof payload.name === 'string' ? payload.name.trim() : '';
  const themeName = (rawName || 'Customer Branding Theme').slice(0, 120);
  const rawJpeg = typeof payload.backgroundJpegBase64 === 'string' ? payload.backgroundJpegBase64 : '';
  const jpgBuf = extractJpegBuffer(rawJpeg);

  const themeConfigBuf = Buffer.from('{\n  "theme_version": 2\n}\n', 'utf8');
  const zipBuf = buildZipArchive([
    { name: 'themeconfig.json', data: themeConfigBuf },
    { name: 'background.jpg', data: jpgBuf },
  ]);

  let targetId =
    payload.themeId !== undefined && payload.themeId !== null && Number(payload.themeId) > 0
      ? Math.trunc(Number(payload.themeId))
      : 0;
  let resolvedName = themeName;

  const existingList = await listThemes().catch(() => [] as PexipIvrTheme[]);
  if (targetId > 0) {
    const matchedById = existingList.find((t) => t.id === targetId);
    if (matchedById) resolvedName = matchedById.name;
    else targetId = 0;
  }
  if (targetId <= 0) {
    const matchedByName = existingList.find((t) => t.name.toLowerCase() === themeName.toLowerCase());
    if (matchedByName) {
      targetId = matchedByName.id;
      resolvedName = matchedByName.name;
    }
  }

  if (targetId <= 0) {
    const createRes = await mgmt.requestRaw(
      'POST',
      '/api/admin/configuration/v1/ivr_theme/',
      { 'Content-Type': 'application/json' },
      JSON.stringify({ name: themeName }),
    );
    if (createRes.status >= 300) {
      throw new OpsError(
        `Không tạo được IVR Theme trên Pexip (HTTP ${createRes.status}): ${createRes.body.toString('utf8').slice(0, 180)}`,
      );
    }
    const loc = String(createRes.headers.location ?? '');
    const m = loc.match(/\/ivr_theme\/(\d+)\/?/);
    if (m) {
      targetId = Number(m[1]);
    } else {
      const refreshed = await listThemes();
      const created = refreshed.find((t) => t.name.toLowerCase() === themeName.toLowerCase());
      if (!created) throw new OpsError('Đã tạo IVR Theme nhưng không xác định được ID từ Pexip');
      targetId = created.id;
    }
  }

  const boundary = `----PexipThemeBoundary${randomUUID().replace(/-/g, '')}`;
  const multipartBody = buildMultipartPackage(zipBuf, boundary);
  const patchRes = await mgmt.requestRaw(
    'PATCH',
    `/api/admin/configuration/v1/ivr_theme/${targetId}/`,
    {
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(multipartBody.length),
    },
    multipartBody,
  );
  if (patchRes.status >= 300) {
    throw new OpsError(
      `Tải gói ZIP IVR Theme lên Pexip thất bại (HTTP ${patchRes.status}): ${patchRes.body.toString('utf8').slice(0, 200)}`,
    );
  }

  return { id: targetId, name: resolvedName };
}
