// Bộ giả lập Pexip Infinity nội bộ (in-memory) hỗ trợ đầy đủ cả:
// 1. Management API v1 (/api/admin/status|configuration|command|history/v1/*)
// 2. Client REST API v2 + luồng SSE thời gian thực (/api/client/v2/conferences/:alias/*)
// Cho phép vận hành đầy đủ mọi tính năng điều khiển hàng trăm điểm cầu ngay khi chưa kết nối Pexip MCU thật.

import { randomUUID } from 'node:crypto';
import type http from 'node:http';
import { isInternalCallTag } from '../../../../shared/constants.ts';
import type { OpsParticipant } from '../../../../shared/cluster.ts';
import type {
  PexConference,
  PexDevice,
  PexParticipant,
  PexRegistration,
  PexWorker,
} from '../../domain/pexipMapping.ts';
import type { RawResponse } from './https.ts';
import {
  buildMediaStreamsForParticipant,
  buildSimulatorSeed,
  LAYOUT_SLOT_CAPACITY,
  SIMULATOR_AVAILABLE_LAYOUTS,
  SIMULATOR_LAYOUT_SVGS,
  SIMULATOR_NODE_IP,
  SIMULATOR_NODE_IP_SECONDARY,
  toPexConferenceConfig,
  type SimConferenceRecord,
  type SimParticipantRecord,
} from './simulatorData.ts';

interface SimClientSession {
  token: string;
  conferenceId: string;
  conferenceAlias: string;
  participantUuid: string;
  displayName: string;
  callTag: string;
  role: 'HOST' | 'GUEST';
  createdAt: number;
}

interface SimSseClient {
  id: string;
  conferenceId: string;
  token: string;
  res: http.ServerResponse;
  keepaliveTimer: ReturnType<typeof setInterval>;
}

const HOST_VIEW_TO_LAYOUT: Record<string, string> = {
  one_main_zero_pips: '1:0',
  one_main_seven_pips: '1:7',
  one_main_twentyone_pips: '1:21',
  two_mains_twentyone_pips: '2:21',
  four_mains_zero_pips: '2x2',
  one_main_one_pip: '1:1',
  one_main_nine_around: 'one_main_nine_around',
  one_main_twelve_around: 'one_main_twelve_around',
  two_mains_eight_around: 'two_mains_eight_around',
  nine_mains_zero_pips: '3x3',
  sixteen_mains_zero_pips: '4x4',
  twentyfive_mains_zero_pips: '5x5',
  one_main_thirtythree_pips: '1:33',
  ac: 'ac',
};

const LAYOUT_TO_HOST_VIEW: Record<string, string> = Object.fromEntries(
  Object.entries(HOST_VIEW_TO_LAYOUT).map(([k, v]) => [v, k]),
);

function jsonResponse(status: number, data: unknown): RawResponse {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  return {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body,
  };
}

function listEnvelope<T>(objects: T[]) {
  return {
    meta: {
      limit: Math.max(500, objects.length),
      next: null,
      offset: 0,
      previous: null,
      total_count: objects.length,
    },
    objects,
  };
}

function parseJsonBody(body?: string | Buffer): Record<string, unknown> {
  if (!body) return {};
  const str = typeof body === 'string' ? body : body.toString('utf8');
  if (!str.trim()) return {};
  try {
    const parsed = JSON.parse(str);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function indexToLetters(n: number): string {
  let num = n;
  let result = '';
  do {
    result = String.fromCharCode(97 + (num % 26)) + result;
    num = Math.floor(num / 26) - 1;
  } while (num >= 0);
  return result;
}

export class PexipSimulator {
  private workers: PexWorker[] = [];
  private conferences = new Map<string, SimConferenceRecord>();
  private participants = new Map<string, SimParticipantRecord>();
  private initialKept: OpsParticipant[] = [];
  private devices: PexDevice[] = [];
  private registrations: PexRegistration[] = [];
  private licensePortTotal = 300;
  private licenseAudioTotal = 100;
  private sessions = new Map<string, SimClientSession>();
  private sseClients = new Map<string, SimSseClient>();
  private clockByConf = new Map<string, Record<string, unknown>>();
  private videoMixesByConf = new Map<string, Map<string, Record<string, unknown>>>();
  private layoutGroupByParticipant = new Map<string, string>();
  private transcribingConfs = new Set<string>();
  private guestsCanUnmuteByConf = new Map<string, boolean>();
  private guestsCanSeeGuestsByConf = new Map<string, boolean>();
  private nextConfigId = 200;
  private spotlightCounter = 2;
  private ambientTimer: ReturnType<typeof setInterval> | undefined;
  private speakerTickIndex = 0;
  private keptConsumed = false;

  constructor(options?: { nowMs?: number; enableAmbientLoop?: boolean }) {
    this.reset(options?.nowMs);
    if (options?.enableAmbientLoop !== false) {
      this.startAmbientLoop();
    }
  }

  reset(nowMs = Date.now()) {
    const seed = buildSimulatorSeed(nowMs);
    this.workers = seed.workers;
    this.conferences = new Map(seed.conferences.map((c) => [c.id, c]));
    this.participants = new Map(seed.participants.map((p) => [p.uuid, p]));
    this.initialKept = seed.keptParticipants;
    this.devices = seed.devices;
    this.registrations = seed.registrations;
    this.licensePortTotal = seed.licensePortTotal;
    this.licenseAudioTotal = seed.licenseAudioTotal;
    this.sessions.clear();
    this.clockByConf.clear();
    this.videoMixesByConf.clear();
    this.layoutGroupByParticipant.clear();
    this.transcribingConfs.clear();
    this.guestsCanUnmuteByConf.clear();
    this.guestsCanSeeGuestsByConf.clear();
    this.keptConsumed = false;
    this.spotlightCounter = 2;
  }

  stop() {
    if (this.ambientTimer) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = undefined;
    }
    for (const client of this.sseClients.values()) {
      clearInterval(client.keepaliveTimer);
      if (!client.res.writableEnded) client.res.end();
    }
    this.sseClients.clear();
  }

  isSimulatorNode(node: string): boolean {
    const norm = node.trim().toLowerCase();
    return (
      norm === SIMULATOR_NODE_IP ||
      norm === SIMULATOR_NODE_IP_SECONDARY ||
      norm === 'simulator' ||
      norm === 'pexip-simulator'
    );
  }

  /** Trả về danh sách 24 điểm cầu đã ngắt ban đầu (chỉ nạp 1 lần cho ClusterSyncService). */
  consumeInitialKeptParticipants(): OpsParticipant[] {
    if (this.keptConsumed) return [];
    this.keptConsumed = true;
    return this.initialKept.map((p) => structuredClone(p));
  }

  private startAmbientLoop() {
    if (this.ambientTimer) return;
    this.ambientTimer = setInterval(() => {
      this.tickAmbientSpeaker();
    }, 5500);
    this.ambientTimer.unref();
  }

  private tickAmbientSpeaker() {
    for (const conf of this.conferences.values()) {
      if (!conf.isActive) continue;
      const list = this.participantsInConference(conf.id).filter(
        (p) => !p.isMuted && p.serviceType === 'conference',
      );
      if (list.length === 0) continue;

      const stageCap = Math.min(list.length, 6);
      const speaker = list[this.speakerTickIndex % stageCap];
      this.speakerTickIndex += 1;

      for (const p of this.participantsInConference(conf.id)) {
        p.vad = p.uuid === speaker.uuid ? 100 : 0;
      }
      this.broadcastStage(conf);
    }
  }

  private findConference(idOrAliasOrName: string): SimConferenceRecord | undefined {
    const raw = idOrAliasOrName.trim();
    if (!raw) return undefined;
    const direct = this.conferences.get(raw);
    if (direct) return direct;
    const low = raw.toLowerCase();
    for (const c of this.conferences.values()) {
      if (
        c.name.toLowerCase() === low ||
        c.alias.toLowerCase() === low ||
        c.aliases.some((a) => a.toLowerCase() === low)
      ) {
        return c;
      }
    }
    return undefined;
  }

  private participantsInConference(conferenceId: string): SimParticipantRecord[] {
    const out: SimParticipantRecord[] = [];
    for (const p of this.participants.values()) {
      if (p.conferenceId === conferenceId) out.push(p);
    }
    return out;
  }

  private computeStageOrder(conf: SimConferenceRecord): string[] {
    const all = this.participantsInConference(conf.id).filter(
      (p) => p.serviceType === 'conference',
    );
    const byId = new Map(all.map((p) => [p.uuid, p]));
    const capacity = LAYOUT_SLOT_CAPACITY[conf.layout] ?? 8;
    const slots: Array<string | null> = Array(capacity).fill(null);
    const placed = new Set<string>();

    // 1. Đặt các điểm cầu đã ghim vào đúng ô
    for (const [slotStr, uuid] of Object.entries(conf.pinnedSlots)) {
      const idx = Number(slotStr);
      if (!Number.isInteger(idx) || idx < 0 || idx >= capacity) continue;
      if (!byId.has(uuid) || placed.has(uuid)) continue;
      slots[idx] = uuid;
      placed.add(uuid);
    }

    // 2. Xếp tiếp các điểm cầu Spotlight, Chair, đang nói, rồi thứ tự danh sách
    const remaining = all
      .filter((p) => !placed.has(p.uuid))
      .sort((a, b) => {
        if ((a.spotlightOrder > 0) !== (b.spotlightOrder > 0)) {
          return a.spotlightOrder > 0 ? -1 : 1;
        }
        if (a.spotlightOrder !== b.spotlightOrder) return a.spotlightOrder - b.spotlightOrder;
        if ((a.role === 'chair') !== (b.role === 'chair')) return a.role === 'chair' ? -1 : 1;
        if ((a.vad > 0) !== (b.vad > 0)) return a.vad > 0 ? -1 : 1;
        return 0;
      });

    let cursor = 0;
    for (let i = 0; i < slots.length && cursor < remaining.length; i += 1) {
      if (!slots[i]) {
        slots[i] = remaining[cursor++].uuid;
      }
    }
    return slots.filter((u): u is string => Boolean(u));
  }

  private toClientParticipant(p: SimParticipantRecord) {
    return {
      uuid: p.uuid,
      display_name: p.displayName,
      overlay_text: p.overlayText || p.displayName,
      uri: p.alias,
      protocol: p.protocol,
      role: p.role,
      service_type: p.serviceType,
      call_direction: p.direction,
      is_muted: p.isMuted ? 'YES' : 'NO',
      is_client_muted: p.isMuted,
      is_video_muted: p.isVideoMuted,
      is_video_call: true,
      is_audio_only_call: 'NO',
      has_media: true,
      can_receive_personal_mix: true,
      is_presenting: p.isPresenting ? 'YES' : 'NO',
      is_streaming_conference: p.isStreaming,
      spotlight: p.spotlightOrder,
      buzz_time: p.buzzTimeSec,
      start_time: p.startTimeSec,
      vad: p.isMuted ? 0 : p.vad,
      vendor: p.vendor,
      call_tag: p.callTag ?? '',
      layout_group: this.layoutGroupByParticipant.get(p.uuid) ?? null,
    };
  }

  private toAdminParticipant(p: SimParticipantRecord): PexParticipant {
    return {
      id: p.uuid,
      conference: p.conferenceName,
      conference_id: p.conferenceId,
      display_name: p.displayName,
      source_alias: p.direction === 'in' ? p.alias : p.conferenceName,
      destination_alias: p.direction === 'out' ? p.alias : p.conferenceName,
      remote_address: p.remoteAddress,
      protocol: p.protocol,
      role: p.role,
      call_direction: p.direction,
      service_type: p.serviceType,
      is_muted: p.isMuted,
      is_video_muted: p.isVideoMuted,
      is_presenting: p.isPresenting,
      is_streaming: p.isStreaming,
      connect_time: new Date(p.connectTimeMs).toISOString(),
      rx_bandwidth: p.rxBitrateKbps,
      tx_bandwidth: p.txBitrateKbps,
      media_node: p.mediaNodeIp,
      signalling_node: p.mediaNodeIp,
      vendor: p.vendor,
      call_quality: p.callQuality,
      call_tag: p.callTag,
      system_location: p.mediaNodeIp === SIMULATOR_NODE_IP ? 'HA NOI' : 'TP HCM',
    };
  }

  private toAdminConference(c: SimConferenceRecord): PexConference {
    return {
      id: c.id,
      name: c.name,
      service_type: c.serviceType,
      start_time: new Date(c.startTimeMs).toISOString(),
      is_locked: c.isLocked,
      guests_muted: c.guestsMuted,
      is_started: true,
      tag: c.tag,
    };
  }

  private toConferenceStatusPayload(c: SimConferenceRecord) {
    return {
      locked: c.isLocked,
      guests_muted: c.guestsMuted,
      guests_can_present: c.guestsCanPresent,
      guests_can_unmute: this.guestsCanUnmuteByConf.get(c.id) ?? !c.guestsMuted,
      guests_can_see_guests: this.guestsCanSeeGuestsByConf.get(c.id) ?? true,
      started: c.isActive,
      direct_media: false,
      live_captions_available: true,
      recording: false,
      transcribing: this.transcribingConfs.has(c.id),
      streaming: false,
      public_streaming: false,
      ai_enabled: false,
      external_media_processing: false,
      all_muted: false,
    };
  }

  private toPinningConfigPayload(c: SimConferenceRecord) {
    const entries = Object.entries(c.pinnedSlots)
      .map(([k, v]) => [Number(k), v] as const)
      .filter(([idx, uuid]) => Number.isInteger(idx) && idx >= 0 && this.participants.has(uuid));
    if (entries.length === 0) {
      return { pinning_config: '', pinning_config_dict: null };
    }
    const maxIdx = Math.max(...entries.map(([idx]) => idx));
    const map = new Map(entries);
    const slots = Array.from({ length: maxIdx + 1 }, (_, idx) => {
      const uuid = map.get(idx);
      return {
        layout_groups: [uuid ? `!${uuid.toLowerCase()}` : `empty_slot_${indexToLetters(idx)}`],
        show_reserved: true,
      };
    });
    return {
      pinning_config: 'custom_slot_pinning',
      pinning_config_dict: {
        name: 'custom_slot_pinning',
        slots,
        backfill: true,
        remove_self: false,
      },
    };
  }

  private toLayoutEventPayload(c: SimConferenceRecord) {
    const stageUuids = this.computeStageOrder(c);
    return {
      view: c.layout,
      participants: stageUuids,
      requested_layout: {
        primary_screen: {
          chair_layout: c.layout,
          guest_layout: c.layout,
        },
      },
      overlay_text_enabled: true,
    };
  }

  private toStageEventPayload(c: SimConferenceRecord) {
    const stageUuids = this.computeStageOrder(c);
    return stageUuids.map((uuid, idx) => {
      const p = this.participants.get(uuid);
      return {
        participant_uuid: uuid,
        stage_index: idx,
        vad: p && !p.isMuted ? p.vad : 0,
      };
    });
  }

  private writeSseEvent(res: http.ServerResponse, event: string, data: unknown) {
    if (res.writableEnded || res.destroyed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }

  private broadcastToConference(conferenceId: string, event: string, data: unknown) {
    for (const client of this.sseClients.values()) {
      if (client.conferenceId === conferenceId) {
        this.writeSseEvent(client.res, event, data);
      }
    }
  }

  private broadcastLayout(conf: SimConferenceRecord) {
    this.broadcastToConference(conf.id, 'layout', this.toLayoutEventPayload(conf));
  }

  private broadcastStage(conf: SimConferenceRecord) {
    this.broadcastToConference(conf.id, 'stage', this.toStageEventPayload(conf));
  }

  private broadcastConferenceUpdate(conf: SimConferenceRecord) {
    this.broadcastToConference(conf.id, 'conference_update', this.toConferenceStatusPayload(conf));
  }

  private addSimulatedParticipant(
    conf: SimConferenceRecord,
    input: {
      destination: string;
      displayName?: string;
      protocol?: string;
      role?: string;
    },
  ): SimParticipantRecord {
    const dest = input.destination.trim();
    const matchedDevice = this.devices.find(
      (d) => d.alias.toLowerCase() === dest.toLowerCase(),
    );
    const displayName =
      input.displayName?.trim() ||
      matchedDevice?.description?.trim() ||
      dest ||
      'Điểm cầu mới';

    // Nếu đã có cùng alias trong phòng, trả về điểm cầu hiện tại thay vì trùng lặp
    const existing = this.participantsInConference(conf.id).find(
      (p) => p.alias.toLowerCase() === dest.toLowerCase(),
    );
    if (existing) return existing;

    const rawProto = (input.protocol ?? '').toLowerCase();
    const protocol: SimParticipantRecord['protocol'] =
      rawProto === 'h323'
        ? 'h323'
        : rawProto === 'webrtc'
          ? 'webrtc'
          : rawProto === 'sip'
            ? 'sip'
            : matchedDevice?.enable_h323 && !matchedDevice?.enable_sip
              ? 'h323'
              : 'sip';

    const nowMs = Date.now();
    const uuid = randomUUID();
    const role: 'chair' | 'guest' = input.role === 'chair' ? 'chair' : 'guest';
    const mediaNodeIp = this.participants.size % 2 === 0 ? SIMULATOR_NODE_IP : SIMULATOR_NODE_IP_SECONDARY;

    const record: SimParticipantRecord = {
      uuid,
      conferenceId: conf.id,
      conferenceName: conf.name,
      displayName,
      alias: dest || displayName,
      protocol,
      role,
      direction: 'out',
      serviceType: 'conference',
      isMuted: conf.guestsMuted && role !== 'chair',
      isVideoMuted: false,
      isPresenting: false,
      isStreaming: false,
      connectTimeMs: nowMs,
      startTimeSec: Math.floor(nowMs / 1000),
      buzzTimeSec: 0,
      spotlightOrder: 0,
      vad: 0,
      rxBitrateKbps: 1520,
      txBitrateKbps: 1780,
      packetLossPct: 0,
      jitterMs: 2,
      resolution: '1920x1080',
      rxResolution: '1280x720',
      videoCodec: 'H264High',
      audioCodec: 'Opus',
      callQuality: '1_good',
      vendor: protocol === 'h323' ? 'Cisco TelePresence SX80' : 'Cisco Room Kit Pro',
      mediaNodeIp,
      remoteAddress: `10.120.99.${10 + (this.participants.size % 200)}`,
      overlayText: displayName,
    };

    if (!conf.isActive) {
      conf.isActive = true;
      conf.startTimeMs = Date.now();
    }
    this.participants.set(uuid, record);
    this.broadcastToConference(conf.id, 'participant_create', this.toClientParticipant(record));
    this.broadcastLayout(conf);
    this.broadcastStage(conf);
    return record;
  }

  private removeParticipant(uuid: string): boolean {
    const p = this.participants.get(uuid);
    if (!p) return false;
    this.participants.delete(uuid);
    const conf = this.conferences.get(p.conferenceId);
    if (conf) {
      for (const [slot, pinnedUuid] of Object.entries(conf.pinnedSlots)) {
        if (pinnedUuid === uuid) delete conf.pinnedSlots[Number(slot)];
      }
      this.broadcastToConference(conf.id, 'participant_delete', { uuid });
      this.broadcastLayout(conf);
    }
    return true;
  }

  private transferParticipant(
    p: SimParticipantRecord,
    oldConf: SimConferenceRecord | undefined,
    targetConf: SimConferenceRecord,
    requestedRole?: string,
  ): void {
    if (oldConf) {
      for (const [slot, pinnedUuid] of Object.entries(oldConf.pinnedSlots)) {
        if (pinnedUuid === p.uuid) delete oldConf.pinnedSlots[Number(slot)];
      }
    }
    p.spotlightOrder = 0;
    p.buzzTimeSec = 0;
    p.vad = 0;

    if (!targetConf.isActive) {
      targetConf.isActive = true;
      targetConf.startTimeMs = Date.now();
    }
    p.conferenceId = targetConf.id;
    p.conferenceName = targetConf.name;
    const normRole = requestedRole?.trim().toLowerCase();
    if (normRole === 'chair' || normRole === 'host') p.role = 'chair';
    else if (normRole === 'guest') p.role = 'guest';

    if (oldConf) {
      this.broadcastToConference(oldConf.id, 'participant_delete', { uuid: p.uuid });
      this.broadcastLayout(oldConf);
      this.broadcastConferenceUpdate(oldConf);
    }
    this.broadcastToConference(targetConf.id, 'participant_create', this.toClientParticipant(p));
    this.broadcastLayout(targetConf);
    this.broadcastConferenceUpdate(targetConf);
  }

  // ============================================================================
  // 1. MANAGEMENT API v1 HANDLER (/api/admin/*)
  // ============================================================================
  handleAdminRequest(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    rawPath: string,
    body?: string | Buffer,
  ): RawResponse {
    const [pathPart, queryStr = ''] = rawPath.split('?');
    const path = pathPart.endsWith('/') ? pathPart : `${pathPart}/`;
    const query = new URLSearchParams(queryStr);
    const json = parseJsonBody(body);

    // --- Status APIs ---
    if (method === 'GET' && path === '/api/admin/status/v1/conference/') {
      const active = [...this.conferences.values()]
        .filter((c) => c.isActive)
        .map((c) => this.toAdminConference(c));
      return jsonResponse(200, listEnvelope(active));
    }

    if (method === 'GET' && path === '/api/admin/status/v1/participant/') {
      const confFilter = query.get('conference')?.trim();
      const rows = [...this.participants.values()]
        .filter((p) => !confFilter || p.conferenceName === confFilter)
        .map((p) => this.toAdminParticipant(p));
      return jsonResponse(200, listEnvelope(rows));
    }

    if (method === 'GET' && path === '/api/admin/status/v1/media_stream/') {
      const participantFilter = query.get('participant')?.trim().toLowerCase();
      const streams = [];
      for (const p of this.participants.values()) {
        if (participantFilter && p.uuid.toLowerCase() !== participantFilter) continue;
        streams.push(...buildMediaStreamsForParticipant(p));
      }
      return jsonResponse(200, listEnvelope(streams));
    }

    if (method === 'GET' && path === '/api/admin/status/v1/worker_vm/') {
      const total = this.participants.size;
      const w0Count = [...this.participants.values()].filter((p) => p.mediaNodeIp === SIMULATOR_NODE_IP).length;
      const w1Count = Math.max(0, total - w0Count);
      const liveWorkers = this.workers.map((w, idx) => ({
        ...w,
        media_load: Math.min(95, Math.max(5, Math.round(((idx === 0 ? w0Count : w1Count) / 160) * 100))),
      }));
      return jsonResponse(200, listEnvelope(liveWorkers));
    }

    if (method === 'GET' && path === '/api/admin/status/v1/management_vm/') {
      return jsonResponse(200, listEnvelope([
        { id: 1, name: 'Pexip Infinity Mgmt (mô phỏng)', version: 'v36.1 (Mô phỏng)' },
      ]));
    }

    if (method === 'GET' && path === '/api/admin/status/v1/licensing/') {
      return jsonResponse(200, {
        port_total: this.licensePortTotal,
        port_count: this.participants.size,
        audio_total: this.licenseAudioTotal,
        audio_count: 0,
      });
    }

    if (method === 'GET' && path === '/api/admin/status/v1/registration_alias/') {
      return jsonResponse(200, listEnvelope(this.registrations));
    }

    // --- Configuration APIs ---
    if (method === 'GET' && path === '/api/admin/configuration/v1/worker_vm/') {
      return jsonResponse(200, listEnvelope(
        this.workers.map((w) => ({ id: w.id, name: w.name, address: w.primary_ip })),
      ));
    }

    if (method === 'GET' && path === '/api/admin/configuration/v1/device/') {
      return jsonResponse(200, listEnvelope(this.devices));
    }

    if (method === 'GET' && path === '/api/admin/configuration/v1/system_location/') {
      return jsonResponse(200, listEnvelope([
        { id: 1, name: 'HA NOI' },
        { id: 2, name: 'TP HCM' },
      ]));
    }

    if (method === 'GET' && path === '/api/admin/configuration/v1/ivr_theme/') {
      return jsonResponse(200, listEnvelope([
        { id: 1, name: 'Default Theme', uuid: 'sim-theme-default' },
      ]));
    }

    if (method === 'GET' && path === '/api/admin/configuration/v1/event_sink/') {
      return jsonResponse(200, listEnvelope([]));
    }

    if (path === '/api/admin/configuration/v1/conference/') {
      if (method === 'GET') {
        const cfgs = [...this.conferences.values()].map(toPexConferenceConfig);
        return jsonResponse(200, listEnvelope(cfgs));
      }
      if (method === 'POST') {
        const name = String(json.name ?? '').trim();
        if (!name) return jsonResponse(400, { message: 'Thiếu tên phòng họp' });
        const configId = this.nextConfigId++;
        const rawAliases = Array.isArray(json.aliases)
          ? (json.aliases as Array<string | { alias?: string }>)
              .map((a) => (typeof a === 'string' ? a : String(a?.alias ?? '')).trim())
              .filter(Boolean)
          : [];
        const primaryAlias = rawAliases[0] ?? String(1000 + configId);
        const hostView = String(json.host_view ?? 'one_main_seven_pips');
        const created: SimConferenceRecord = {
          id: `sim-conf-${configId}`,
          configId,
          name,
          alias: primaryAlias,
          aliases: rawAliases.length ? rawAliases : [primaryAlias],
          description: String(json.description ?? ''),
          serviceType: json.service_type === 'lecture' ? 'lecture' : 'conference',
          pin: String(json.pin ?? ''),
          guestPin: String(json.guest_pin ?? ''),
          hostView,
          layout: HOST_VIEW_TO_LAYOUT[hostView] ?? '1:7',
          isActive: false,
          isLocked: false,
          guestsMuted: false,
          guestsCanPresent: true,
          startTimeMs: Date.now(),
          bannerText: '',
          pinnedSlots: {},
          tag: String(json.tag ?? ''),
        };
        this.conferences.set(created.id, created);
        return jsonResponse(201, toPexConferenceConfig(created));
      }
    }

    const confCfgMatch = path.match(/^\/api\/admin\/configuration\/v1\/conference\/(\d+)\/$/);
    if (confCfgMatch) {
      const cfgId = Number(confCfgMatch[1]);
      const found = [...this.conferences.values()].find((c) => c.configId === cfgId);
      if (!found) return jsonResponse(404, { message: 'Không tìm thấy VMR' });
      if (method === 'PATCH' || method === 'PUT') {
        if (typeof json.name === 'string' && json.name.trim()) found.name = json.name.trim();
        if (typeof json.description === 'string') found.description = json.description;
        if (typeof json.pin === 'string') found.pin = json.pin;
        if (typeof json.guest_pin === 'string') found.guestPin = json.guest_pin;
        if (typeof json.host_view === 'string') {
          found.hostView = json.host_view;
          found.layout = HOST_VIEW_TO_LAYOUT[json.host_view] ?? found.layout;
        }
        if (Array.isArray(json.aliases)) {
          const nextAliases = (json.aliases as Array<string | { alias?: string }>)
            .map((a) => (typeof a === 'string' ? a : String(a?.alias ?? '')).trim())
            .filter(Boolean);
          if (nextAliases.length > 0) {
            found.aliases = nextAliases;
            found.alias = nextAliases[0];
          }
        }
        return jsonResponse(200, toPexConferenceConfig(found));
      }
      if (method === 'DELETE') {
        this.conferences.delete(found.id);
        return jsonResponse(204, {});
      }
    }

    // --- History (CDR) APIs ---
    if (method === 'GET' && path === '/api/admin/history/v1/conference/') {
      const now = Date.now();
      return jsonResponse(200, listEnvelope([
        {
          id: 'cdr-sim-1',
          name: 'Giao ban Tổng công ty',
          service_type: 'conference',
          start_time: new Date(now - 26 * 3600_000).toISOString(),
          end_time: new Date(now - 24.5 * 3600_000).toISOString(),
          duration: 5400,
          participant_count: 192,
          tag: 'sim-cdr',
        },
        {
          id: 'cdr-sim-2',
          name: 'Họp Ban Chuyển đổi số Quý II',
          service_type: 'conference',
          start_time: new Date(now - 50 * 3600_000).toISOString(),
          end_time: new Date(now - 48.5 * 3600_000).toISOString(),
          duration: 5400,
          participant_count: 46,
          tag: 'sim-cdr',
        },
      ]));
    }

    if (method === 'GET' && path === '/api/admin/history/v1/participant/') {
      const now = Date.now();
      const sample = [...this.participants.values()].slice(0, 20).map((p, idx) => ({
        id: `cdr-p-${idx + 1}`,
        conference_name: p.conferenceName,
        display_name: p.displayName,
        local_alias: p.conferenceName,
        remote_alias: p.alias,
        protocol: p.protocol,
        role: p.role,
        start_time: new Date(now - 26 * 3600_000).toISOString(),
        end_time: new Date(now - 24.5 * 3600_000).toISOString(),
        duration: 5400 - idx * 45,
        disconnect_reason: 'Conference terminated',
      }));
      return jsonResponse(200, listEnvelope(sample));
    }

    // --- Command APIs ---
    if (method === 'POST' && path.startsWith('/api/admin/command/v1/')) {
      return this.handleAdminCommand(path.slice('/api/admin/command/v1/'.length), json);
    }

    return jsonResponse(200, listEnvelope([]));
  }

  private handleAdminCommand(cmdPath: string, body: Record<string, unknown>): RawResponse {
    const clean = cmdPath.replace(/\/+$/, '');

    if (clean === 'participant/dial') {
      const confAlias = String(body.conference_alias ?? '').trim();
      const dest = String(body.destination ?? '').trim();
      const conf = this.findConference(confAlias);
      if (!conf) return jsonResponse(404, { status: 'failed', message: `Không tìm thấy phòng "${confAlias}"` });
      if (!dest) return jsonResponse(400, { status: 'failed', message: 'Thiếu địa chỉ điểm cầu' });
      const added = this.addSimulatedParticipant(conf, {
        destination: dest,
        displayName: typeof body.remote_display_name === 'string' ? body.remote_display_name : undefined,
        protocol: typeof body.protocol === 'string' ? body.protocol : undefined,
        role: typeof body.role === 'string' ? body.role : undefined,
      });
      return jsonResponse(200, { status: 'success', data: { participant_uuid: [added.uuid] } });
    }

    if (clean === 'participant/disconnect') {
      const pid = String(body.participant_id ?? '');
      this.removeParticipant(pid);
      return jsonResponse(200, { status: 'success', data: {} });
    }

    if (clean === 'participant/mute' || clean === 'participant/unmute') {
      const pid = String(body.participant_id ?? '');
      const p = this.participants.get(pid);
      if (p) {
        p.isMuted = clean === 'participant/mute';
        if (p.isMuted) p.vad = 0;
        this.broadcastToConference(p.conferenceId, 'participant_update', this.toClientParticipant(p));
      }
      return jsonResponse(200, { status: 'success', data: {} });
    }

    if (clean === 'participant/role') {
      const pid = String(body.participant_id ?? '');
      const role = body.role === 'chair' ? 'chair' : 'guest';
      const p = this.participants.get(pid);
      if (p) {
        p.role = role;
        this.broadcastToConference(p.conferenceId, 'participant_update', this.toClientParticipant(p));
      }
      return jsonResponse(200, { status: 'success', data: {} });
    }

    if (clean === 'participant/transfer') {
      const pid = String(body.participant_id ?? '').trim();
      const targetAlias = String(body.conference_alias ?? '').trim();
      if (!pid || !targetAlias) {
        return jsonResponse(400, { status: 'failed', message: 'Thiếu participant_id hoặc conference_alias' });
      }
      const p = this.participants.get(pid);
      if (!p) {
        return jsonResponse(404, { status: 'failed', message: `Không tìm thấy điểm cầu "${pid}"` });
      }
      if (isInternalCallTag(p.callTag)) {
        return jsonResponse(400, { status: 'failed', message: 'Không thể chuyển phiên điều khiển hệ thống' });
      }
      const targetConf = this.findConference(targetAlias);
      if (!targetConf) {
        return jsonResponse(404, { status: 'failed', message: `Không tìm thấy phòng "${targetAlias}"` });
      }
      if (targetConf.id === p.conferenceId) {
        return jsonResponse(400, { status: 'failed', message: 'Điểm cầu đã ở trong phòng đích này' });
      }
      const oldConf = this.conferences.get(p.conferenceId);
      this.transferParticipant(
        p,
        oldConf,
        targetConf,
        typeof body.role === 'string' ? body.role : undefined,
      );
      return jsonResponse(200, { status: 'success', data: {} });
    }

    if (
      clean === 'conference/lock' ||
      clean === 'conference/unlock' ||
      clean === 'conference/mute_guests' ||
      clean === 'conference/unmute_guests' ||
      clean === 'conference/disconnect'
    ) {
      const cid = String(body.conference_id ?? '');
      const conf = this.findConference(cid);
      if (conf) {
        if (clean === 'conference/lock') conf.isLocked = true;
        else if (clean === 'conference/unlock') conf.isLocked = false;
        else if (clean === 'conference/mute_guests' || clean === 'conference/unmute_guests') {
          const muted = clean === 'conference/mute_guests';
          conf.guestsMuted = muted;
          for (const p of this.participantsInConference(conf.id)) {
            if (p.role !== 'chair') {
              p.isMuted = muted;
              if (muted) p.vad = 0;
              this.broadcastToConference(conf.id, 'participant_update', this.toClientParticipant(p));
            }
          }
        } else if (clean === 'conference/disconnect') {
          for (const p of this.participantsInConference(conf.id)) {
            this.participants.delete(p.uuid);
            this.broadcastToConference(conf.id, 'participant_delete', { uuid: p.uuid });
          }
          conf.pinnedSlots = {};
          conf.isActive = false;
          this.broadcastToConference(conf.id, 'disconnect', { reason: 'Conference terminated' });
        }
        this.broadcastConferenceUpdate(conf);
      }
      return jsonResponse(200, { status: 'success', data: {} });
    }

    return jsonResponse(200, { status: 'success', data: {} });
  }

  // ============================================================================
  // 2. CLIENT REST API v2 HANDLER (/api/client/v2/conferences/:alias/*)
  // ============================================================================
  handleClientRequest(
    method: string,
    rawPath: string,
    headers: Record<string, string>,
    body?: string | Buffer,
  ): RawResponse {
    const [pathOnly, queryStr = ''] = rawPath.split('?');
    const query = new URLSearchParams(queryStr);
    const upperMethod = method.toUpperCase();

    if (upperMethod === 'GET' && pathOnly === '/api/client/v2/status') {
      return jsonResponse(200, { status: 'success', result: 'ok' });
    }

    const match = pathOnly.match(/^\/api\/client\/v2\/conferences\/([^/]+)(\/.*)$/);
    if (!match) {
      return jsonResponse(404, { status: 'failed', result: 'Endpoint Client API không hợp lệ' });
    }
    let confAlias = match[1];
    try {
      confAlias = decodeURIComponent(match[1]);
    } catch {
      /* keep raw */
    }
    const action = match[2];
    const conf = this.findConference(confAlias);
    if (!conf) {
      return jsonResponse(404, { status: 'failed', result: `Không tìm thấy hội nghị "${confAlias}"` });
    }

    const json = parseJsonBody(body);
    const token = headers.token ?? '';

    // --- Token lifecycle ---
    if (upperMethod === 'POST' && action === '/request_token') {
      const displayName = String(json.display_name ?? 'Ops Operator').trim() || 'Ops Operator';
      const callTag = String(json.call_tag ?? '').trim();
      const newToken = `sim-tok-${randomUUID()}`;
      const participantUuid = `op-${randomUUID()}`;
      conf.isActive = true;

      this.sessions.set(newToken, {
        token: newToken,
        conferenceId: conf.id,
        conferenceAlias: conf.alias,
        participantUuid,
        displayName,
        callTag,
        role: 'HOST',
        createdAt: Date.now(),
      });

      return jsonResponse(200, {
        status: 'success',
        result: {
          token: newToken,
          expires: '120',
          participant_uuid: participantUuid,
          role: 'HOST',
          service_type: conf.serviceType,
          current_service_type: conf.serviceType,
          chat_enabled: true,
          guests_can_present: conf.guestsCanPresent,
          analytics_enabled: false,
          pin_status: 'none',
          version: { version_id: '36.1.0-sim', pseudo_version: '36.1 (Mô phỏng)' },
        },
      });
    }

    if (upperMethod === 'POST' && action === '/refresh_token') {
      const session = this.sessions.get(token);
      const nextToken = `sim-tok-${randomUUID()}`;
      if (session) {
        this.sessions.delete(token);
        session.token = nextToken;
        this.sessions.set(nextToken, session);
        for (const client of this.sseClients.values()) {
          if (client.token === token) client.token = nextToken;
        }
      }
      return jsonResponse(200, {
        status: 'success',
        result: { token: nextToken, expires: '120' },
      });
    }

    if (upperMethod === 'POST' && action === '/release_token') {
      this.sessions.delete(token);
      for (const [id, client] of this.sseClients) {
        if (client.token === token) {
          clearInterval(client.keepaliveTimer);
          if (!client.res.writableEnded) client.res.end();
          this.sseClients.delete(id);
        }
      }
      return jsonResponse(200, { status: 'success', result: true });
    }

    // --- Read Queries ---
    if (upperMethod === 'GET' && action === '/participants') {
      const list = this.participantsInConference(conf.id).map((p) => this.toClientParticipant(p));
      return jsonResponse(200, { status: 'success', result: list });
    }

    if (upperMethod === 'GET' && action === '/conference_status') {
      return jsonResponse(200, { status: 'success', result: this.toConferenceStatusPayload(conf) });
    }

    if (upperMethod === 'GET' && action === '/available_layouts') {
      if (query.get('annotate') === 'true') {
        return jsonResponse(200, {
          status: 'success',
          result: SIMULATOR_AVAILABLE_LAYOUTS.map((name) => ({
            name,
            slots: LAYOUT_SLOT_CAPACITY[name] ?? 8,
            is_adaptive: name === 'ac',
          })),
        });
      }
      return jsonResponse(200, { status: 'success', result: [...SIMULATOR_AVAILABLE_LAYOUTS] });
    }

    if (upperMethod === 'GET' && action === '/available_pinning_configs') {
      return jsonResponse(200, { status: 'success', result: ['custom_slot_pinning'] });
    }

    if (upperMethod === 'GET' && action === '/get_message_text') {
      return jsonResponse(200, { status: 'success', result: { text: conf.bannerText } });
    }

    if (upperMethod === 'GET' && action === '/layout_svgs') {
      return jsonResponse(200, { status: 'success', result: SIMULATOR_LAYOUT_SVGS });
    }

    if (upperMethod === 'GET' && action === '/get_pinning_config') {
      return jsonResponse(200, { status: 'success', result: this.toPinningConfigPayload(conf) });
    }

    if (upperMethod === 'GET' && action === '/get_clock') {
      return jsonResponse(200, {
        status: 'success',
        result: this.clockByConf.get(conf.id) ?? { enabled: false },
      });
    }

    // --- Personal Video Mixes (Pexip Infinity v42.a) ---
    if (upperMethod === 'POST' && action === '/video_mixes/create') {
      const mixName = String(json.mix_name ?? '').trim();
      if (!mixName) return jsonResponse(400, { status: 'failed', result: 'Thiếu mix_name' });
      if (mixName.startsWith('main.!')) {
        const targetUuid = mixName.slice('main.!'.length).trim().toLowerCase();
        const owner = this.participantsInConference(conf.id).find(
          (p) => p.uuid.toLowerCase() === targetUuid,
        );
        if (!owner || owner.serviceType !== 'conference') {
          return jsonResponse(400, { status: 'failed', result: 'Invalid participant' });
        }
      }
      let mixes = this.videoMixesByConf.get(conf.id);
      if (!mixes) {
        mixes = new Map();
        this.videoMixesByConf.set(conf.id, mixes);
      }
      if (!mixes.has(mixName)) {
        mixes.set(mixName, { mix_name: mixName, transform_layout: { layout: conf.layout } });
      }
      return jsonResponse(200, { status: 'success', result: { mix_name: mixName } });
    }

    const mixActionMatch = action.match(/^\/video_mixes\/([^/]+)(\/configure|\/delete)?$/);
    if (mixActionMatch) {
      const mixName = decodeURIComponent(mixActionMatch[1]);
      const mixOp = mixActionMatch[2] ?? '';
      let mixes = this.videoMixesByConf.get(conf.id);
      if (!mixes) {
        mixes = new Map();
        this.videoMixesByConf.set(conf.id, mixes);
      }
      if (upperMethod === 'GET' && !mixOp) {
        const existing = mixes.get(mixName) ?? null;
        return jsonResponse(200, { status: 'success', result: existing });
      }
      if (upperMethod === 'POST' && mixOp === '/configure') {
        const current = mixes.get(mixName) ?? { mix_name: mixName };
        const updated = { ...current, ...json, mix_name: mixName };
        mixes.set(mixName, updated);
        return jsonResponse(200, { status: 'success', result: updated });
      }
      if (upperMethod === 'POST' && mixOp === '/delete') {
        mixes.delete(mixName);
        return jsonResponse(200, { status: 'success', result: true });
      }
    }

    if (upperMethod === 'POST' && (action === '/start_transcript' || action === '/stop_transcript')) {
      if (action === '/start_transcript') this.transcribingConfs.add(conf.id);
      else this.transcribingConfs.delete(conf.id);
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_guests_can_unmute') {
      this.guestsCanUnmuteByConf.set(conf.id, Boolean(json.guests_can_unmute ?? true));
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_guests_can_see_guests') {
      this.guestsCanSeeGuestsByConf.set(conf.id, Boolean(json.guests_can_see_guests ?? true));
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    // --- Room-Level Controls ---
    if (upperMethod === 'POST' && action === '/transform_layout') {
      const transforms = (json.transforms ?? json) as Record<string, unknown>;
      const nextLayout =
        typeof transforms.layout === 'string' && transforms.layout.trim()
          ? transforms.layout.trim()
          : typeof transforms.chair_layout === 'string' && transforms.chair_layout.trim()
            ? transforms.chair_layout.trim()
            : '';
      if (nextLayout) {
        conf.layout = nextLayout;
        conf.hostView = LAYOUT_TO_HOST_VIEW[nextLayout] ?? conf.hostView;
        // Cắt bớt các ô pin vượt quá số lượng slot của layout mới
        const cap = LAYOUT_SLOT_CAPACITY[nextLayout] ?? 8;
        for (const k of Object.keys(conf.pinnedSlots)) {
          if (Number(k) >= cap) delete conf.pinnedSlots[Number(k)];
        }
      }
      this.broadcastLayout(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_pinning_config') {
      const dyn = json.dynamic_pinning_config as
        | { slots?: Array<{ layout_groups?: string[] }> }
        | undefined;
      if (!dyn || !Array.isArray(dyn.slots)) {
        conf.pinnedSlots = {};
      } else {
        const nextPinned: Record<number, string> = {};
        dyn.slots.forEach((slotObj, idx) => {
          const groups = slotObj?.layout_groups;
          if (!Array.isArray(groups)) return;
          const entry = groups.find((g) => typeof g === 'string' && g.startsWith('!') && g.length > 1);
          if (entry) {
            const targetUuid = entry.slice(1).toLowerCase();
            for (const p of this.participantsInConference(conf.id)) {
              if (p.uuid.toLowerCase() === targetUuid) {
                nextPinned[idx] = p.uuid;
                break;
              }
            }
          }
        });
        conf.pinnedSlots = nextPinned;
      }
      this.broadcastLayout(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/clearspotlights') {
      conf.pinnedSlots = {};
      for (const p of this.participantsInConference(conf.id)) {
        if (p.spotlightOrder > 0) {
          p.spotlightOrder = 0;
          this.broadcastToConference(conf.id, 'participant_update', this.toClientParticipant(p));
        }
      }
      this.broadcastLayout(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/clearallbuzz') {
      for (const p of this.participantsInConference(conf.id)) {
        if (p.buzzTimeSec > 0) {
          p.buzzTimeSec = 0;
          this.broadcastToConference(conf.id, 'participant_update', this.toClientParticipant(p));
        }
      }
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && (action === '/lock' || action === '/unlock')) {
      conf.isLocked = action === '/lock';
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && (action === '/muteguests' || action === '/unmuteguests')) {
      const muted = action === '/muteguests';
      conf.guestsMuted = muted;
      for (const p of this.participantsInConference(conf.id)) {
        if (p.role !== 'chair') {
          p.isMuted = muted;
          if (muted) p.vad = 0;
          this.broadcastToConference(conf.id, 'participant_update', this.toClientParticipant(p));
        }
      }
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_guests_can_present') {
      conf.guestsCanPresent = Boolean(json.guests_can_present ?? true);
      this.broadcastConferenceUpdate(conf);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_message_text') {
      conf.bannerText = String(json.text ?? '');
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/set_clock') {
      this.clockByConf.set(conf.id, json);
      return jsonResponse(200, { status: 'success', result: true });
    }

    if (upperMethod === 'POST' && action === '/dial') {
      const dest = String(json.destination ?? '').trim();
      if (!dest) return jsonResponse(400, { status: 'failed', result: 'Thiếu destination' });
      const added = this.addSimulatedParticipant(conf, {
        destination: dest,
        displayName: typeof json.remote_display_name === 'string' ? json.remote_display_name : undefined,
        protocol: typeof json.protocol === 'string' ? json.protocol : undefined,
        role: typeof json.role === 'string' ? json.role : undefined,
      });
      return jsonResponse(200, { status: 'success', result: [added.uuid] });
    }

    if (upperMethod === 'POST' && action === '/disconnect') {
      for (const p of this.participantsInConference(conf.id)) {
        this.participants.delete(p.uuid);
        this.broadcastToConference(conf.id, 'participant_delete', { uuid: p.uuid });
      }
      conf.pinnedSlots = {};
      conf.isActive = false;
      this.broadcastConferenceUpdate(conf);
      this.broadcastToConference(conf.id, 'disconnect', { reason: 'Conference terminated' });
      return jsonResponse(200, { status: 'success', result: true });
    }

    // --- Participant-Level Controls ---
    const partMatch = action.match(/^\/participants\/([^/]+)(\/.*)$/);
    if (partMatch) {
      const targetUuid = decodeURIComponent(partMatch[1]);
      const pAction = partMatch[2];

      // WebRTC call stubs (tránh lỗi 404 nếu client gửi ack/disconnect/candidate)
      if (pAction === '/calls' || pAction.startsWith('/calls/')) {
        if (upperMethod === 'POST' && pAction === '/calls') {
          return jsonResponse(200, {
            status: 'success',
            result: { call_uuid: `sim-call-${randomUUID()}`, sdp: '', simulated: true },
          });
        }
        return jsonResponse(200, { status: 'success', result: true });
      }

      const p = this.participants.get(targetUuid);
      if (!p) {
        if (pAction === '/transfer') {
          return jsonResponse(404, { status: 'failed', result: `Không tìm thấy điểm cầu "${targetUuid}"` });
        }
        return jsonResponse(200, { status: 'success', result: true });
      }

      if (upperMethod === 'POST') {
        if (pAction === '/mute') {
          p.isMuted = true;
          p.vad = 0;
        } else if (pAction === '/unmute') {
          p.isMuted = false;
        } else if (pAction === '/video_muted') {
          p.isVideoMuted = true;
        } else if (pAction === '/video_unmuted') {
          p.isVideoMuted = false;
        } else if (pAction === '/spotlighton') {
          p.spotlightOrder = this.spotlightCounter++;
          this.broadcastLayout(conf);
        } else if (pAction === '/spotlightoff') {
          p.spotlightOrder = 0;
          this.broadcastLayout(conf);
        } else if (pAction === '/buzz') {
          p.buzzTimeSec = Math.floor(Date.now() / 1000);
        } else if (pAction === '/clearbuzz') {
          p.buzzTimeSec = 0;
        } else if (pAction === '/role') {
          p.role = json.role === 'chair' ? 'chair' : 'guest';
        } else if (pAction === '/layout_group') {
          const grp = String(json.layout_group ?? '').trim();
          if (grp) this.layoutGroupByParticipant.set(p.uuid, grp);
          else this.layoutGroupByParticipant.delete(p.uuid);
        } else if (pAction === '/overlaytext') {
          p.overlayText = String(json.text ?? p.displayName);
        } else if (
          pAction === '/allowrxpresentation' ||
          pAction === '/denyrxpresentation' ||
          pAction === '/show_live_captions' ||
          pAction === '/hide_live_captions' ||
          pAction === '/dtmf' ||
          pAction === '/message' ||
          pAction === '/fecc'
        ) {
          // Chấp nhận hợp lệ theo chuẩn Client REST API v2 (v42.a)
        } else if (pAction === '/unlock') {
          p.serviceType = 'conference';
          this.broadcastLayout(conf);
        } else if (pAction === '/disconnect') {
          this.removeParticipant(p.uuid);
          return jsonResponse(200, { status: 'success', result: true });
        } else if (pAction === '/transfer') {
          if (p.conferenceId !== conf.id) {
            return jsonResponse(404, { status: 'failed', result: `Điểm cầu không nằm trong phòng "${conf.alias}"` });
          }
          if (isInternalCallTag(p.callTag)) {
            return jsonResponse(400, { status: 'failed', result: 'Không thể chuyển phiên điều khiển hệ thống' });
          }
          const targetAlias = String(json.conference_alias ?? '').trim();
          if (!targetAlias) {
            return jsonResponse(400, { status: 'failed', result: 'Thiếu conference_alias phòng đích' });
          }
          const target = this.findConference(targetAlias);
          if (!target) {
            return jsonResponse(404, { status: 'failed', result: `Không tìm thấy phòng "${targetAlias}"` });
          }
          if (target.id === conf.id) {
            return jsonResponse(400, { status: 'failed', result: 'Điểm cầu đang ở trong phòng đích này' });
          }
          this.transferParticipant(
            p,
            conf,
            target,
            typeof json.role === 'string' ? json.role : undefined,
          );
          return jsonResponse(200, { status: 'success', result: true });
        }
        this.broadcastToConference(conf.id, 'participant_update', this.toClientParticipant(p));
      }
      return jsonResponse(200, { status: 'success', result: true });
    }

    return jsonResponse(200, { status: 'success', result: true });
  }

  // ============================================================================
  // 3. CLIENT API v2 STREAMING SSE (/api/client/v2/conferences/:alias/events)
  // ============================================================================
  handleClientSse(
    rawPath: string,
    headers: Record<string, string>,
    res: http.ServerResponse,
  ): void {
    const [pathOnly] = rawPath.split('?');
    const match = pathOnly.match(/^\/api\/client\/v2\/conferences\/([^/]+)\/events$/);
    if (!match) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'SSE path không hợp lệ' }));
      return;
    }

    let confAlias = match[1];
    try {
      confAlias = decodeURIComponent(match[1]);
    } catch {
      /* keep raw */
    }
    const conf = this.findConference(confAlias);
    if (!conf) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: `Không tìm thấy hội nghị "${confAlias}"` }));
      return;
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const clientId = randomUUID();
    const keepaliveTimer = setInterval(() => {
      if (!res.writableEnded && !res.destroyed) {
        res.write(': keepalive\n\n');
      }
    }, 20_000);
    keepaliveTimer.unref();

    const client: SimSseClient = {
      id: clientId,
      conferenceId: conf.id,
      token: headers.token ?? '',
      res,
      keepaliveTimer,
    };
    this.sseClients.set(clientId, client);

    res.on('close', () => {
      clearInterval(keepaliveTimer);
      this.sseClients.delete(clientId);
    });

    // Đẩy ngay snapshot đồng bộ đầy đủ theo đúng thứ tự chuẩn Pexip Infinity SSE
    this.writeSseEvent(res, 'participant_sync_begin', {});
    for (const p of this.participantsInConference(conf.id)) {
      this.writeSseEvent(res, 'participant_create', this.toClientParticipant(p));
    }
    this.writeSseEvent(res, 'participant_sync_end', {});
    this.writeSseEvent(res, 'conference_update', this.toConferenceStatusPayload(conf));
    this.writeSseEvent(res, 'layout', this.toLayoutEventPayload(conf));
    this.writeSseEvent(res, 'stage', this.toStageEventPayload(conf));
  }
}

export const pexipSimulator = new PexipSimulator();
