// Bộ kiểm tra & chuẩn hóa dữ liệu đầu vào HTTP (validators).

import type { DialTarget, Protocol, Role } from '../../../shared/cluster.ts';
import { BadRequestError } from '../domain/errors.ts';

export const PROTOCOLS: Protocol[] = ['sip', 'h323', 'webrtc', 'rtmp', 'mssip', 'auto'];

export function parseIds(v: unknown): string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) {
    throw new BadRequestError('participantIds phải là mảng chuỗi');
  }
  return v as string[];
}

export function parseBool(v: unknown, name: string): boolean {
  if (typeof v !== 'boolean') throw new BadRequestError(`${name} phải là true/false`);
  return v;
}

export function parseTargets(v: unknown): DialTarget[] {
  if (!Array.isArray(v) || !v.length) throw new BadRequestError('targets phải là mảng không rỗng');
  return v.map((t) => {
    if (typeof t !== 'object' || t === null) throw new BadRequestError('Phần tử target không hợp lệ');
    const o = t as Record<string, unknown>;
    if (typeof o.alias !== 'string' || !o.alias.trim()) throw new BadRequestError('Thiếu alias');
    if (!PROTOCOLS.includes(o.protocol as Protocol)) throw new BadRequestError(`Giao thức không hợp lệ: ${String(o.protocol)}`);
    if (o.dtmf !== undefined && (typeof o.dtmf !== 'string' || !/^[0-9*#,ABCD]*$/i.test(o.dtmf))) {
      throw new BadRequestError('DTMF không hợp lệ');
    }
    return {
      alias: o.alias.trim(),
      protocol: o.protocol as Protocol,
      displayName: typeof o.displayName === 'string' ? o.displayName : o.alias.trim(),
      role: (o.role === 'chair' ? 'chair' : 'guest') as Role,
      source: ['ip', 'alias', 'registered', 'addressbook'].includes(o.source as string)
        ? (o.source as DialTarget['source'])
        : undefined,
      callType: o.callType === 'audio' ? 'audio' : 'video',
      dtmf: typeof o.dtmf === 'string' && o.dtmf ? o.dtmf : undefined,
    };
  });
}
