// Dịch vụ quản trị Pexip VMR CRUD, IVR Themes và tra cứu lịch sử CDR.

import type { CdrConferenceRecord, CdrParticipantRecord, PexipIvrTheme, VmrConfigItem } from '../../../shared/cluster.ts';
import type { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import { BadRequestError, OpsError } from '../domain/errors.ts';
import { extractAliasStrings, type PexConferenceConfig } from '../domain/pexipMapping.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { publishBrandingIvrTheme } from './pexipThemePublisher.ts';

function stripControlChars(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x200b || code === 0x200c || code === 0x200d || code === 0xfeff) {
      continue;
    }
    out += raw[i];
  }
  return out;
}

export function normalizeIvrThemeUri(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  let candidate = '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    candidate = String(Math.trunc(raw));
  } else if (typeof raw === 'string') {
    candidate = stripControlChars(raw).trim();
  } else if (typeof raw === 'object') {
    const obj = raw as { resource_uri?: unknown; id?: unknown };
    if (typeof obj.resource_uri === 'string' && obj.resource_uri.trim()) {
      candidate = stripControlChars(obj.resource_uri).trim();
    } else if (obj.id !== undefined && obj.id !== null) {
      candidate = String(obj.id).trim();
    }
  }
  if (!candidate) return null;
  if (/^\d+$/.test(candidate)) {
    return `/api/admin/configuration/v1/ivr_theme/${candidate}/`;
  }
  const m = candidate.match(/\/api\/admin\/configuration\/v1\/ivr_theme\/(\d+)\/?$/i);
  if (m) {
    return `/api/admin/configuration/v1/ivr_theme/${m[1]}/`;
  }
  return candidate;
}

function parseOptionalCallRate(raw: unknown, field: string): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 64 || n > 100_000) {
    throw new BadRequestError(`${field} phải là số nguyên từ 64 đến 100000 kbps`);
  }
  return n;
}

function parseAliases(raw: unknown, fallbackName?: string): { alias: string }[] {
  if (!Array.isArray(raw)) {
    return fallbackName ? [{ alias: stripControlChars(fallbackName).trim() }].filter((x) => Boolean(x.alias)) : [];
  }
  const out: { alias: string }[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const rawStr = typeof item === 'string' ? item : '';
    const parts = rawStr.split(/[\r\n,;]+/);
    for (const part of parts) {
      const val = stripControlChars(part).trim();
      if (!val || val.length > 200) continue;
      const key = val.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ alias: val });
    }
  }
  return out;
}

export function normalizeVmrCreatePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const name = typeof payload.name === 'string' ? stripControlChars(payload.name).trim() : '';
  if (!name || name.length > 200) throw new BadRequestError('Tên phòng VMR không hợp lệ');
  const aliases = parseAliases(payload.aliases, name);
  if (aliases.length === 0) throw new BadRequestError('Cần ít nhất một alias hợp lệ cho VMR');
  const maxIn = parseOptionalCallRate(payload.max_callrate_in, 'max_callrate_in');
  const maxOut = parseOptionalCallRate(payload.max_callrate_out, 'max_callrate_out');
  const ivrTheme = normalizeIvrThemeUri(payload.ivr_theme);

  return {
    name,
    description: typeof payload.description === 'string' ? payload.description.slice(0, 500) : '',
    service_type: payload.service_type === 'lecture' ? 'lecture' : 'conference',
    aliases,
    pin: typeof payload.pin === 'string' ? payload.pin.trim().slice(0, 32) : '',
    guest_pin: typeof payload.guest_pin === 'string' ? payload.guest_pin.trim().slice(0, 32) : '',
    allow_guests: payload.allow_guests !== false,
    host_view: typeof payload.host_view === 'string' && payload.host_view.trim() ? payload.host_view.trim() : 'one_main_seven_pips',
    guest_view: typeof payload.guest_view === 'string' && payload.guest_view.trim() ? payload.guest_view.trim() : 'one_main_seven_pips',
    ...(maxIn ? { max_callrate_in: maxIn } : {}),
    ...(maxOut ? { max_callrate_out: maxOut } : {}),
    ...(ivrTheme ? { ivr_theme: ivrTheme } : {}),
    ...(typeof payload.tag === 'string' ? { tag: payload.tag.slice(0, 128) } : {}),
  };
}

export function normalizeVmrUpdatePayload(payload: Record<string, unknown>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (payload.name !== undefined) {
    if (typeof payload.name !== 'string' || !stripControlChars(payload.name).trim() || stripControlChars(payload.name).trim().length > 200) {
      throw new BadRequestError('Tên phòng VMR không hợp lệ');
    }
    body.name = stripControlChars(payload.name).trim();
  }
  if (payload.description !== undefined) {
    if (typeof payload.description !== 'string') throw new BadRequestError('description phải là chuỗi');
    body.description = payload.description.slice(0, 500);
  }
  if (payload.service_type !== undefined) {
    if (payload.service_type !== 'conference' && payload.service_type !== 'lecture') {
      throw new BadRequestError('service_type chỉ nhận conference hoặc lecture');
    }
    body.service_type = payload.service_type;
  }
  if (payload.pin !== undefined) {
    if (typeof payload.pin !== 'string') throw new BadRequestError('pin phải là chuỗi');
    body.pin = payload.pin.trim().slice(0, 32);
  }
  if (payload.guest_pin !== undefined) {
    if (typeof payload.guest_pin !== 'string') throw new BadRequestError('guest_pin phải là chuỗi');
    body.guest_pin = payload.guest_pin.trim().slice(0, 32);
  }
  if (payload.allow_guests !== undefined) {
    if (typeof payload.allow_guests !== 'boolean') throw new BadRequestError('allow_guests phải là boolean');
    body.allow_guests = payload.allow_guests;
  }
  if (payload.host_view !== undefined) {
    if (typeof payload.host_view !== 'string' || !payload.host_view.trim()) {
      throw new BadRequestError('host_view không hợp lệ');
    }
    body.host_view = payload.host_view.trim().slice(0, 64);
  }
  if (payload.guest_view !== undefined) {
    if (typeof payload.guest_view !== 'string' || !payload.guest_view.trim()) {
      throw new BadRequestError('guest_view không hợp lệ');
    }
    body.guest_view = payload.guest_view.trim().slice(0, 64);
  }
  if (payload.tag !== undefined) {
    if (typeof payload.tag !== 'string') throw new BadRequestError('tag phải là chuỗi');
    body.tag = payload.tag.slice(0, 128);
  }
  if (payload.aliases !== undefined) {
    if (!Array.isArray(payload.aliases)) throw new BadRequestError('aliases phải là mảng');
    const aliases = parseAliases(payload.aliases);
    if (aliases.length === 0) throw new BadRequestError('Cần ít nhất một alias hợp lệ');
    body.aliases = aliases;
  }
  const maxIn = parseOptionalCallRate(payload.max_callrate_in, 'max_callrate_in');
  if (maxIn !== undefined) body.max_callrate_in = maxIn;
  const maxOut = parseOptionalCallRate(payload.max_callrate_out, 'max_callrate_out');
  if (maxOut !== undefined) body.max_callrate_out = maxOut;
  if (payload.ivr_theme !== undefined) {
    if (payload.ivr_theme === null || payload.ivr_theme === '') {
      body.ivr_theme = null;
    } else if (typeof payload.ivr_theme === 'string' || typeof payload.ivr_theme === 'number' || typeof payload.ivr_theme === 'object') {
      body.ivr_theme = normalizeIvrThemeUri(payload.ivr_theme);
    } else {
      throw new BadRequestError('ivr_theme không hợp lệ');
    }
  }
  return body;
}

export class VmrCdrService {
  constructor(
    private readonly store: ClusterRuntimeStore,
    private readonly refreshSoon: (delayMs?: number) => void,
  ) {}

  async listVmrs(): Promise<VmrConfigItem[]> {
    if (!mgmt.configured()) return [];
    const list = await mgmt.list<PexConferenceConfig>('/api/admin/configuration/v1/conference/');
    this.store.configCache = new Map(list.map((c) => [c.name, c]));
    this.store.configAt = Date.now();
    return list.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description ?? '',
      service_type: c.service_type || 'conference',
      aliases: extractAliasStrings(c.aliases),
      pin: c.pin ?? '',
      guest_pin: c.guest_pin ?? '',
      allow_guests: Boolean(c.allow_guests),
      host_view: c.host_view ?? 'one_main_seven_pips',
      guest_view: c.guest_view ?? 'one_main_seven_pips',
      enable_chat: c.enable_chat ?? 'default',
      max_callrate_in: c.max_callrate_in ?? null,
      max_callrate_out: c.max_callrate_out ?? null,
      ivr_theme: normalizeIvrThemeUri(c.ivr_theme),
      tag: c.tag ?? '',
    }));
  }

  async createVmr(payload: Record<string, unknown>) {
    if (!mgmt.configured()) throw new OpsError('Chưa cấu hình PEXIP_HOST trong server/.env');
    const body = normalizeVmrCreatePayload(payload);
    await mgmt.request('POST', '/api/admin/configuration/v1/conference/', body);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async updateVmr(id: string, payload: Record<string, unknown>) {
    if (!/^\d+$/.test(id)) throw new OpsError('ID VMR không hợp lệ');
    if (!mgmt.configured()) throw new OpsError('Chưa cấu hình PEXIP_HOST trong server/.env');
    const body = normalizeVmrUpdatePayload(payload);
    await mgmt.request('PATCH', `/api/admin/configuration/v1/conference/${encodeURIComponent(id)}/`, body);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async deleteVmr(id: string) {
    if (!/^\d+$/.test(id)) throw new OpsError('ID VMR không hợp lệ');
    if (!mgmt.configured()) throw new OpsError('Chưa cấu hình PEXIP_HOST trong server/.env');
    await mgmt.request('DELETE', `/api/admin/configuration/v1/conference/${encodeURIComponent(id)}/`);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async listIvrThemes(): Promise<PexipIvrTheme[]> {
    if (!mgmt.configured()) return [];
    const list = await mgmt.list<{ id: number; name: string; uuid?: string }>('/api/admin/configuration/v1/ivr_theme/');
    return list.map((t) => ({ id: t.id, name: t.name, uuid: t.uuid }));
  }

  async publishIvrTheme(payload: Record<string, unknown>): Promise<PexipIvrTheme> {
    return publishBrandingIvrTheme(payload, () => this.listIvrThemes());
  }

  async queryCdrConferences(params: { from?: string; to?: string; q?: string; limit?: number }): Promise<CdrConferenceRecord[]> {
    if (!mgmt.configured()) return [];
    const query: Record<string, string> = { limit: String(Math.min(params.limit ?? 200, 500)), order_by: '-start_time' };
    if (params.from) query.start_time__gte = params.from;
    if (params.to) query.start_time__lte = params.to;
    if (params.q) query.name__icontains = params.q;
    const raw = await mgmt.request<{ objects?: Record<string, unknown>[] }>(
      'GET',
      `/api/admin/history/v1/conference/?${new URLSearchParams(query).toString()}`,
    );
    return (raw.objects ?? []).map((o) => ({
      id: String(o.id ?? ''),
      name: String(o.name ?? ''),
      service_type: String(o.service_type ?? 'conference'),
      start_time: String(o.start_time ?? ''),
      end_time: String(o.end_time ?? ''),
      duration: Number(o.duration ?? 0),
      participant_count: Number(o.instantaneous_count ?? o.participant_count ?? 0),
      tag: typeof o.tag === 'string' ? o.tag : undefined,
    }));
  }

  async queryCdrParticipants(params: { conferenceName?: string; from?: string; to?: string; limit?: number }): Promise<CdrParticipantRecord[]> {
    if (!mgmt.configured()) return [];
    const query: Record<string, string> = { limit: String(Math.min(params.limit ?? 200, 500)), order_by: '-start_time' };
    if (params.conferenceName) query.conference_name = params.conferenceName;
    if (params.from) query.start_time__gte = params.from;
    if (params.to) query.start_time__lte = params.to;
    const raw = await mgmt.request<{ objects?: Record<string, unknown>[] }>(
      'GET',
      `/api/admin/history/v1/participant/?${new URLSearchParams(query).toString()}`,
    );
    return (raw.objects ?? []).map((o) => ({
      id: String(o.id ?? ''),
      conference_name: String(o.conference_name ?? ''),
      display_name: String(o.display_name ?? ''),
      remote_alias: String(o.remote_alias ?? o.source_alias ?? o.destination_alias ?? ''),
      protocol: String(o.protocol ?? ''),
      role: String(o.role ?? ''),
      call_direction: String(o.call_direction ?? ''),
      start_time: String(o.start_time ?? ''),
      end_time: String(o.end_time ?? ''),
      duration: Number(o.duration ?? 0),
      disconnect_reason: String(o.disconnect_reason ?? ''),
      system_location: String(o.system_location ?? ''),
      media_node: String(o.media_node ?? ''),
    }));
  }
}
