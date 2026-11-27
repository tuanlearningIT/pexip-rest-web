// Dịch vụ quản trị Pexip VMR CRUD, IVR Themes và tra cứu lịch sử CDR.

import type { CdrConferenceRecord, CdrParticipantRecord, PexipIvrTheme, VmrConfigItem } from '../../../shared/cluster.ts';
import type { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import { OpsError } from '../domain/errors.ts';
import { extractAliasStrings, type PexConferenceConfig } from '../domain/pexipMapping.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';

export class VmrCdrService {
  constructor(
    private readonly store: ClusterRuntimeStore,
    private readonly refreshSoon: (delayMs?: number) => void,
  ) {}

  async listVmrs(): Promise<VmrConfigItem[]> {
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
      ivr_theme: c.ivr_theme ?? null,
      tag: c.tag ?? '',
    }));
  }

  async createVmr(payload: Record<string, unknown>) {
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name) throw new OpsError('Thiếu tên phòng VMR');
    const aliases = Array.isArray(payload.aliases)
      ? payload.aliases.map((a) => ({ alias: String(a).trim() })).filter((a) => a.alias)
      : [{ alias: name }];
    const body: Record<string, unknown> = {
      name,
      description: typeof payload.description === 'string' ? payload.description : '',
      service_type: payload.service_type === 'lecture' ? 'lecture' : 'conference',
      aliases,
      pin: typeof payload.pin === 'string' ? payload.pin : '',
      guest_pin: typeof payload.guest_pin === 'string' ? payload.guest_pin : '',
      allow_guests: payload.allow_guests !== false,
      host_view: typeof payload.host_view === 'string' && payload.host_view ? payload.host_view : 'one_main_seven_pips',
      guest_view: typeof payload.guest_view === 'string' && payload.guest_view ? payload.guest_view : 'one_main_seven_pips',
      ...(payload.max_callrate_in ? { max_callrate_in: Number(payload.max_callrate_in) } : {}),
      ...(payload.max_callrate_out ? { max_callrate_out: Number(payload.max_callrate_out) } : {}),
      ...(payload.ivr_theme ? { ivr_theme: String(payload.ivr_theme) } : {}),
      ...(typeof payload.tag === 'string' ? { tag: payload.tag } : {}),
    };
    await mgmt.request('POST', '/api/admin/configuration/v1/conference/', body);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async updateVmr(id: string, payload: Record<string, unknown>) {
    const body: Record<string, unknown> = {};
    for (const k of ['name', 'description', 'service_type', 'pin', 'guest_pin', 'allow_guests', 'host_view', 'guest_view', 'tag']) {
      if (payload[k] !== undefined) body[k] = payload[k];
    }
    if (Array.isArray(payload.aliases)) {
      body.aliases = payload.aliases.map((a) => ({ alias: String(a).trim() })).filter((a) => a.alias);
    }
    if (payload.max_callrate_in !== undefined) body.max_callrate_in = payload.max_callrate_in === null || payload.max_callrate_in === '' ? null : Number(payload.max_callrate_in);
    if (payload.max_callrate_out !== undefined) body.max_callrate_out = payload.max_callrate_out === null || payload.max_callrate_out === '' ? null : Number(payload.max_callrate_out);
    if (payload.ivr_theme !== undefined) body.ivr_theme = payload.ivr_theme || null;
    await mgmt.request('PATCH', `/api/admin/configuration/v1/conference/${encodeURIComponent(id)}/`, body);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async deleteVmr(id: string) {
    await mgmt.request('DELETE', `/api/admin/configuration/v1/conference/${encodeURIComponent(id)}/`);
    this.store.configAt = 0;
    this.refreshSoon(300);
    return { ok: true };
  }

  async listIvrThemes(): Promise<PexipIvrTheme[]> {
    const list = await mgmt.list<{ id: number; name: string; uuid?: string }>('/api/admin/configuration/v1/ivr_theme/');
    return list.map((t) => ({ id: t.id, name: t.name, uuid: t.uuid }));
  }

  async queryCdrConferences(params: { from?: string; to?: string; q?: string; limit?: number }): Promise<CdrConferenceRecord[]> {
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
