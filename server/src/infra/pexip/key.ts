// Đọc Private key (ES256 / P-256) của OAuth2 client Pexip từ PEXIP_OAUTH2_PRIVATE_KEY.

import { createPrivateKey, type KeyObject } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

export class KeyConfigError extends Error {}

function decodeFile(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  if (buf.length > 4 && buf[1] === 0 && buf[3] === 0) return buf.toString('utf16le');
  const s = buf.toString('utf8');
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

const looksLikeBase64Key = (s: string) => s.length >= 80 && /^[A-Za-z0-9+/=\s]+$/.test(s);
const looksLikePath = (s: string) =>
  !looksLikeBase64Key(s) && (/\.(pem|key|txt|json)$/i.test(s) || /[\\/]/.test(s) || /^[a-zA-Z]:/.test(s));

function readSource(raw: string): { text: string; from: string } {
  let v = raw.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1).trim();
  if (!v.includes('BEGIN') && !v.startsWith('{') && looksLikePath(v)) {
    const p = resolve(v);
    if (!existsSync(p)) {
      const alt = [`${p}.txt`, `${p}.pem`].find((x) => existsSync(x));
      throw new KeyConfigError(
        `Không tìm thấy file key: ${p}` +
          (alt ? ` (có file ${alt} — Notepad đã thêm đuôi, hãy đổi tên hoặc sửa .env)` : '') +
          ` — đường dẫn tương đối tính từ thư mục đang chạy: ${process.cwd()}`,
      );
    }
    if (statSync(p).isDirectory()) throw new KeyConfigError(`${p} là thư mục, không phải file key`);
    return { text: decodeFile(readFileSync(p)), from: `file ${p}` };
  }
  return { text: v, from: 'nội dung trong .env' };
}

function normalizePem(text: string): string | null {
  const m = text.match(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) return null;
  const body = m[2].replace(/[^A-Za-z0-9+/=]/g, '');
  return `-----BEGIN ${m[1]}-----\n${body.match(/.{1,64}/g)?.join('\n') ?? ''}\n-----END ${m[1]}-----\n`;
}

function parse(text: string): KeyObject {
  const t = text.replace(/\\r/g, '').replace(/\\n/g, '\n').replace(/\r\n?/g, '\n').trim();
  if (t.startsWith('{')) {
    const jwk = JSON.parse(t);
    return createPrivateKey({ key: jwk, format: 'jwk' });
  }
  if (t.includes('-----BEGIN')) {
    if (/BEGIN (PUBLIC KEY|CERTIFICATE)/.test(t)) {
      throw new KeyConfigError('Đây là public key / chứng chỉ, không phải Private key của OAuth2 client');
    }
    if (/BEGIN ENCRYPTED PRIVATE KEY/.test(t)) {
      throw new KeyConfigError('Key đang được mã hóa bằng mật khẩu; cần Private key gốc do Pexip cấp');
    }
    const pem = normalizePem(t);
    if (!pem) throw new KeyConfigError('PEM thiếu dòng "-----END … -----"');
    return createPrivateKey(pem);
  }
  const der = Buffer.from(t.replace(/\s+/g, ''), 'base64');
  if (der.length < 32) throw new KeyConfigError('Nội dung key quá ngắn hoặc không phải base64');
  try {
    return createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
  } catch {
    return createPrivateKey({ key: der, format: 'der', type: 'sec1' });
  }
}

export function loadPrivateKey(raw: string): KeyObject {
  if (!raw.trim()) throw new KeyConfigError('Chưa cấu hình PEXIP_OAUTH2_PRIVATE_KEY');
  const { text, from } = readSource(raw);
  if (/BEGIN/.test(text) && !/-----END/.test(text) && from.startsWith('nội dung')) {
    throw new KeyConfigError(
      'PEXIP_OAUTH2_PRIVATE_KEY chỉ có dòng "-----BEGIN…": hãy lưu key vào file .pem và ghi đường dẫn file vào .env',
    );
  }
  let key: KeyObject;
  try {
    key = parse(text);
  } catch (e) {
    if (e instanceof KeyConfigError) throw new KeyConfigError(`${e.message} (${from})`);
    const head = text.trim().split(/\r?\n/)[0].slice(0, 40);
    throw new KeyConfigError(`Không đọc được Private key từ ${from}: ${(e as Error).message}. Dòng đầu: "${head}".`);
  }
  const curve = key.asymmetricKeyDetails?.namedCurve;
  if (key.asymmetricKeyType !== 'ec' || (curve && curve !== 'prime256v1')) {
    throw new KeyConfigError(`Key từ ${from} là ${key.asymmetricKeyType}${curve ? `/${curve}` : ''}; Pexip OAuth2 cần EC P-256 (ES256)`);
  }
  return key;
}
