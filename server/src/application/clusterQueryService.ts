// Dịch vụ Read-Model cho cụm Pexip: Cluster Rooms Overview, Media QoS, Monitor Ticket, Audit Target.

import type { ConferenceRecordingState, MonitorTicket } from '../../../shared/cluster.ts';
import { MONITOR_CALL_TAG } from '../../../shared/constants.ts';
import { config } from '../config.ts';
import type { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import { extractAliasStrings, type PexMediaStream } from '../domain/pexipMapping.ts';
import type { OpsRepository } from '../domain/ports.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';

export interface ServerClusterRoomOverview {
  key: string;
  id?: string;
  name: string;
  primaryAlias: string;
  aliases: string[];
  serviceType: string;
  isActive: boolean;
  participantCount: number;
  isLocked: boolean;
  isRecording: boolean;
  recordingStatus?: ConferenceRecordingState['status'];
  hasHostPin: boolean;
  allowGuests?: boolean;
  mediaNodeIp: string;
  defaultLayout?: string;
  startTime?: string;
}

export interface ServerQosSummary {
  uuid: string;
  quality: 'good' | 'ok' | 'bad' | 'terrible';
  txBitrateKbps: number;
  rxBitrateKbps: number;
  maxPacketLossPct: number;
  maxJitterMs: number;
  videoResolution: string;
  videoCodec: string;
  streamCount: number;
}

export class ClusterQueryService {
  private locationsCache: { items: string[]; fetchedAt: number } | null = null;
  private mediaStreamsCache: { items: PexMediaStream[]; fetchedAt: number } | null = null;
  private mediaStreamsInFlight: Promise<PexMediaStream[]> | null = null;

  constructor(
    private readonly repo: OpsRepository,
    private readonly store: ClusterRuntimeStore,
    private readonly ensureConnected: () => Promise<void>,
  ) {}

  private listMediaStreams(): Promise<PexMediaStream[]> {
    const now = Date.now();
    if (this.mediaStreamsCache && now - this.mediaStreamsCache.fetchedAt < 2_000) {
      return Promise.resolve(this.mediaStreamsCache.items);
    }
    if (this.mediaStreamsInFlight) {
      return this.mediaStreamsInFlight;
    }
    const req = mgmt
      .list<PexMediaStream>('/api/admin/status/v1/media_stream/')
      .then((items) => {
        this.mediaStreamsCache = { items, fetchedAt: Date.now() };
        return items;
      })
      .finally(() => {
        if (this.mediaStreamsInFlight === req) {
          this.mediaStreamsInFlight = null;
        }
      });
    this.mediaStreamsInFlight = req;
    return req;
  }

  async listSystemLocations(): Promise<string[]> {
    const out = new Set<string>();
    for (const loc of config.pexip.systemLocations) {
      if (loc.trim()) out.add(loc.trim());
    }
    for (const node of this.store.platform.nodes) {
      if (node.location?.trim()) out.add(node.location.trim());
    }
    if (mgmt.configured()) {
      const now = Date.now();
      if (this.locationsCache && now - this.locationsCache.fetchedAt < 5 * 60_000) {
        for (const loc of this.locationsCache.items) out.add(loc);
      } else {
        try {
          const rows = await mgmt.list<{ name?: string }>('/api/admin/configuration/v1/system_location/');
          const names = rows
            .map((r) => (typeof r.name === 'string' ? r.name.trim() : ''))
            .filter(Boolean);
          this.locationsCache = { items: names, fetchedAt: now };
          for (const loc of names) out.add(loc);
        } catch {
          // Bỏ qua nếu Pexip Management tạm thời không truy cập được
        }
      }
    }
    if (out.size === 0) out.add('Default');
    return Array.from(out);
  }

  async fetchClusterRoomsOverview(): Promise<{ rooms: ServerClusterRoomOverview[]; activeCount: number; totalParticipants: number }> {
    if (!this.store.platform.connected && mgmt.configured()) await this.ensureConnected();
    const countByConf = new Map<string, number>();
    let totalParticipants = 0;
    for (const p of this.store.live.values()) {
      if (p.isControlSession || p.isStreaming) continue;
      const conf = this.store.conferences.get(p.conferenceId);
      if (!conf) continue;
      countByConf.set(conf.name, (countByConf.get(conf.name) ?? 0) + 1);
      totalParticipants += 1;
    }

    const defaultNodeIp = (() => {
      try { return this.store.nodeForConference(); } catch { return ''; }
    })();

    const rooms: ServerClusterRoomOverview[] = [];
    const seen = new Set<string>();

    for (const cfg of this.store.configCache.values()) {
      const name = cfg.name.trim();
      if (!name) continue;
      seen.add(name);
      const aliases = extractAliasStrings(cfg.aliases);
      const active = this.store.confByName.get(name);
      const pCount = countByConf.get(name) ?? 0;
      rooms.push({
        key: `cfg:${cfg.id}:${name}`,
        id: active?.id,
        name,
        primaryAlias: this.store.primaryAlias(cfg) ?? name,
        aliases: aliases.length ? aliases : [name],
        serviceType: active?.serviceType ?? cfg.service_type ?? 'conference',
        isActive: Boolean(active) || pCount > 0,
        participantCount: pCount,
        isLocked: Boolean(active?.locked),
        isRecording: Boolean(active?.recording),
        recordingStatus: active?.recording?.status,
        hasHostPin: Boolean(cfg.pin),
        allowGuests: cfg.allow_guests !== false,
        mediaNodeIp: active
          ? (() => { try { return this.store.nodeForConference(active); } catch { return defaultNodeIp; } })()
          : defaultNodeIp,
        defaultLayout: (active?.layout || cfg.host_view || cfg.guest_view || '').trim() || undefined,
        startTime: active ? new Date(active.startTime).toISOString() : undefined,
      });
    }

    for (const active of this.store.conferences.values()) {
      if (seen.has(active.name)) continue;
      const pCount = countByConf.get(active.name) ?? 0;
      rooms.push({
        key: `active:${active.id}`,
        id: active.id,
        name: active.name,
        primaryAlias: active.alias,
        aliases: [active.alias],
        serviceType: active.serviceType,
        isActive: true,
        participantCount: pCount,
        isLocked: active.locked,
        isRecording: Boolean(active.recording),
        recordingStatus: active.recording?.status,
        hasHostPin: false,
        allowGuests: true,
        mediaNodeIp: (() => { try { return this.store.nodeForConference(active); } catch { return defaultNodeIp; } })(),
        defaultLayout: (active.layout || '').trim() || undefined,
        startTime: new Date(active.startTime).toISOString(),
      });
    }

    rooms.sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (a.participantCount !== b.participantCount) return b.participantCount - a.participantCount;
      return a.name.localeCompare(b.name);
    });

    return { rooms, activeCount: rooms.filter((r) => r.isActive).length, totalParticipants };
  }

  async fetchConferenceQos(participantUuids: string[]): Promise<Record<string, ServerQosSummary>> {
    if (!mgmt.configured()) return {};
    const streams = await this.listMediaStreams();
    const targetMap = new Map(participantUuids.map((u) => [u.toLowerCase(), u]));
    const acc = new Map<string, { tx: number; rx: number; loss: number; jitter: number; res: string; codec: string; count: number }>();

    for (const st of streams) {
      const ref = (st.participant ?? '').trim();
      const match = ref.match(/\/participant\/([^/]+)\/?$/);
      const id = (match?.[1] ?? ref).toLowerCase();
      if (!id) continue;
      if (targetMap.size > 0 && !targetMap.has(id)) continue;
      const origUuid = targetMap.get(id) ?? id;
      const entry = acc.get(origUuid) ?? { tx: 0, rx: 0, loss: 0, jitter: 0, res: '', codec: '', count: 0 };
      entry.tx += Number(st.tx_bitrate ?? 0) || 0;
      entry.rx += Number(st.rx_bitrate ?? 0) || 0;
      entry.loss = Math.max(entry.loss, Number(st.tx_packet_loss ?? 0) || 0, Number(st.rx_packet_loss ?? 0) || 0);
      entry.jitter = Math.max(entry.jitter, Number(st.tx_jitter ?? 0) || 0, Number(st.rx_jitter ?? 0) || 0);
      if (st.stream_type === 'video' || !entry.res) {
        if (st.rx_resolution || st.tx_resolution) entry.res = st.rx_resolution || st.tx_resolution || '';
        if (st.rx_codec || st.tx_codec) entry.codec = st.rx_codec || st.tx_codec || '';
      }
      entry.count += 1;
      acc.set(origUuid, entry);
    }

    const out: Record<string, ServerQosSummary> = {};
    for (const [uuid, e] of acc.entries()) {
      const quality: ServerQosSummary['quality'] =
        e.loss >= 10 ? 'terrible' : e.loss >= 3 ? 'bad' : e.loss >= 1 ? 'ok' : 'good';
      out[uuid] = {
        uuid,
        quality,
        txBitrateKbps: Math.round(e.tx),
        rxBitrateKbps: Math.round(e.rx),
        maxPacketLossPct: Math.round(e.loss * 100) / 100,
        maxJitterMs: Math.round(e.jitter * 10) / 10,
        videoResolution: e.res,
        videoCodec: e.codec,
        streamCount: e.count,
      };
    }
    return out;
  }

  monitorTicket(conferenceIdOrAlias: string, role: 'host' | 'guest'): MonitorTicket {
    const active = this.store.findConference(conferenceIdOrAlias);
    const cfg = active ? this.store.configCache.get(active.name) : this.store.findConfigByAliasOrName(conferenceIdOrAlias);
    const alias = active?.alias ?? (cfg ? this.store.primaryAlias(cfg) : undefined) ?? conferenceIdOrAlias;
    const nodeIp = this.store.nodeForConference(active);
    const pin = role === 'host' ? cfg?.pin || null : cfg?.guest_pin || null;
    return {
      clientApiBase: `/api/pexip-proxy/${encodeURIComponent(nodeIp)}`,
      nodeIp,
      conferenceAlias: alias,
      pin,
      displayName: role === 'host' ? 'Ops Monitor (Host)' : 'Ops Monitor (Guest)',
      callTag: MONITOR_CALL_TAG,
    };
  }

  auditTarget(params: Record<string, string>, body: Record<string, unknown>): string {
    const parts: string[] = [];
    if (params.id) {
      parts.push(
        this.store.findConference(params.id)?.name ??
          this.repo.read().templates.find((t) => t.id === params.id)?.name ??
          params.id,
      );
    }
    const ids = Array.isArray(body.participantIds)
      ? (body.participantIds as unknown[]).filter((x): x is string => typeof x === 'string')
      : [];
    if (ids.length) {
      const all = new Map(this.store.allParticipants().map((p) => [p.id, p]));
      parts.push(ids.slice(0, 10).map((id) => all.get(id)?.displayName ?? id).join(', ') + (ids.length > 10 ? ` (+${ids.length - 10})` : ''));
    }
    if (typeof body.targetConferenceId === 'string') parts.push(`→ ${this.store.findConference(body.targetConferenceId)?.name ?? body.targetConferenceId}`);
    if (typeof body.conferenceId === 'string') parts.push(this.store.findConference(body.conferenceId)?.name ?? body.conferenceId);
    return parts.join(' · ');
  }
}
