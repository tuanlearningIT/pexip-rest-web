// Tiện ích đọc biến môi trường thuần Node dùng chung giữa server/ và recorder/.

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
