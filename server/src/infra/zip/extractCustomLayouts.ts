// Giải nén nhẹ không cần thư viện ngoài để đọc các file `custom_layout_*.json`
// từ gói ZIP IVR Theme tải về từ Pexip Infinity Management Node.

import { inflateRawSync } from 'node:zlib';
import type {
  PexipCustomLayoutDefinition,
  PexipCustomLayoutMode,
  PexipCustomLayoutSlot,
} from '../../../../shared/cluster.ts';

const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_HEADER_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const ZIP64_EOCD_LOCATOR_SIG = 0x07064b50;
const MAX_JSON_ENTRY_BYTES = 1024 * 1024; // 1 MB mỗi file JSON layout

export function isZipBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf.readUInt32LE(0) === ZIP_LOCAL_HEADER_SIG;
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === ZIP_EOCD_SIG) return i;
  }
  return -1;
}

function normalizeSlot(raw: unknown): PexipCustomLayoutSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  const start_x = Number(s.start_x);
  const start_y = Number(s.start_y);
  const width = Number(s.width);
  if (
    !Number.isFinite(start_x) ||
    !Number.isFinite(start_y) ||
    !Number.isFinite(width) ||
    start_x < 0 ||
    start_y < 0 ||
    width <= 0
  ) {
    return null;
  }
  return {
    start_x,
    start_y,
    width,
    ...(s.is_speaker_slot === true ? { is_speaker_slot: true } : {}),
  };
}

function normalizeMode(raw: unknown): PexipCustomLayoutMode | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (!Array.isArray(m.grid_size) || m.grid_size.length < 2) return null;
  const cols = Number(m.grid_size[0]);
  const rows = Number(m.grid_size[1]);
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols <= 0 || rows <= 0) return null;

  if (!Array.isArray(m.slots) || m.slots.length === 0) return null;
  const slots: PexipCustomLayoutSlot[] = [];
  for (const rawSlot of m.slots) {
    const slot = normalizeSlot(rawSlot);
    if (slot) slots.push(slot);
  }
  if (slots.length === 0) return null;

  const constraintsRaw = (m.constraints && typeof m.constraints === 'object'
    ? m.constraints
    : {}) as Record<string, unknown>;
  const minSlots = Number(constraintsRaw.min_slots);
  const maxSlots = Number(constraintsRaw.max_slots);
  const slotPadding = Number(m.slot_padding);

  const normalizedMin = Number.isFinite(minSlots) && minSlots > 0 ? minSlots : 1;
  const normalizedMax = Number.isFinite(maxSlots) && maxSlots > 0 ? Math.max(normalizedMin, maxSlots) : Math.max(normalizedMin, slots.length);

  return {
    grid_size: [cols, rows],
    constraints: {
      min_slots: normalizedMin,
      max_slots: normalizedMax,
    },
    ...(Number.isFinite(slotPadding) && slotPadding >= 0 ? { slot_padding: slotPadding } : {}),
    slots,
  };
}

export function parseCustomLayoutJson(rawText: string, themeName?: string): PexipCustomLayoutDefinition | null {
  try {
    const cleanText = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
    const parsed = JSON.parse(cleanText) as Record<string, unknown>;
    const name = typeof parsed?.name === 'string' ? parsed.name.trim() : '';
    if (!name || !Array.isArray(parsed.modes) || parsed.modes.length === 0) return null;

    const modes: PexipCustomLayoutMode[] = [];
    for (const rawMode of parsed.modes) {
      const mode = normalizeMode(rawMode);
      if (mode) modes.push(mode);
    }
    if (modes.length === 0) return null;

    return {
      name,
      modes,
      ...(themeName ? { themeName } : {}),
    };
  } catch {
    return null;
  }
}

export function extractCustomLayoutsFromZip(
  zipBuffer: Buffer,
  themeName?: string,
): PexipCustomLayoutDefinition[] {
  if (!isZipBuffer(zipBuffer)) return [];
  const eocdOffset = findEocdOffset(zipBuffer);
  if (eocdOffset < 0) return [];

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const hasZip64Locator =
    eocdOffset >= 20 &&
    (zipBuffer.readUInt32LE(eocdOffset - 20) === ZIP64_EOCD_LOCATOR_SIG ||
      zipBuffer.readUInt32LE(eocdOffset - 20) === ZIP64_EOCD_SIG);
  if (hasZip64Locator || totalEntries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new Error('Không hỗ trợ định dạng ZIP64 cho gói IVR Theme Custom Layouts');
  }
  const results: PexipCustomLayoutDefinition[] = [];

  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBuffer.length) break;
    if (zipBuffer.readUInt32LE(cursor) !== ZIP_CENTRAL_HEADER_SIG) break;

    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localHeaderOffset === 0xffffffff) {
      throw new Error('Không hỗ trợ entry ZIP64 trong gói IVR Theme Custom Layouts');
    }

    const fileNameStart = cursor + 46;
    const fileNameEnd = fileNameStart + fileNameLen;
    if (fileNameEnd > zipBuffer.length) break;
    const fileName = zipBuffer.subarray(fileNameStart, fileNameEnd).toString('utf8');

    cursor = fileNameEnd + extraLen + commentLen;

    if (!/(?:^|[\\/])custom_layout_[^\\/]+\.json$/i.test(fileName)) continue;
    if (uncompressedSize > MAX_JSON_ENTRY_BYTES || compressedSize > MAX_JSON_ENTRY_BYTES) continue;
    if (localHeaderOffset + 30 > zipBuffer.length) continue;
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_HEADER_SIG) continue;

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zipBuffer.length) continue;

    const compressedData = zipBuffer.subarray(dataStart, dataEnd);
    let contentBuf: Buffer | null = null;
    try {
      if (compressionMethod === 0) {
        contentBuf = compressedData;
      } else if (compressionMethod === 8) {
        contentBuf = inflateRawSync(compressedData, { maxOutputLength: MAX_JSON_ENTRY_BYTES });
      }
    } catch {
      contentBuf = null;
    }

    if (!contentBuf) continue;
    const def = parseCustomLayoutJson(contentBuf.toString('utf8'), themeName);
    if (def) results.push(def);
  }

  return results;
}
