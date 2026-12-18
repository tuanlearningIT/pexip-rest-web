// Dịch vụ đồng bộ cụm Pexip định kỳ (polling + Event Sink + diff broadcast + snapshot + stats).

import type { Conference, OpsParticipant, ServerEvent, Snapshot } from '../../../shared/cluster.ts';
import {
  addAliasToIndex,
  createAliasIndex,
  isInternalCallTag,
  matchesAliasIndex,
  PEXIP_OPS_CALL_TAG,
  type AliasIndex,
} from '../../../shared/constants.ts';
import { config, detectLocalIpv4 } from '../config.ts';
import { DEVICES_GROUP, PLATFORM_ID, type ClusterRuntimeStore } from '../domain/clusterStore.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { dropControlSessionForConference } from './controlSessionHelper.ts';
import {
  layoutFromHostView,
  mapDevice,
  mapLicense,
  mapNode,
  mapParticipant,
  mapRegistration,
  pexTime,
  workerIp,
  type PexConference,
  type PexConferenceConfig,
  type PexDevice,
  type PexParticipant,
  type PexRegistration,
  type PexWorker,
} from '../domain/pexipMapping.ts';
import type { OpsRepository } from '../domain/ports.ts';
import { recorder } from '../infra/gateways/recorderClient.ts';
import type { ControlSessions } from '../infra/pexip/clientApi.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { pexipSimulator } from '../infra/pexip/simulator.ts';

export interface ClusterSyncHooks {
  onFirstConnected: () => Promise<void>;
  onConferenceEndedRecording: (sessionId: string) => Promise<void>;
  onConferenceEnded?: (conferenceId: string) => void;
  onReconcileWowza: () => void;
}

export class ClusterSyncService {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private soonTimer: ReturnType<typeof setTimeout> | undefined;
  private refreshing: Promise<void> | null = null;
  private again = false;
  private stopped = false;
  private reclaimRoleAt = new Map<string, number>();

  constructor(
    private readonly repo: OpsRepository,
    private readonly store: ClusterRuntimeStore,
    private readonly emitter: DiffEmitter,
    private readonly sessions: ControlSessions,
    private readonly hooks: ClusterSyncHooks,
  ) {}

  start(emit: (e: ServerEvent) => void) {
    this.stopped = false;
    this.emitter.setSink(emit);
    if (!mgmt.configured()) {
      console.log('[state] Chưa cấu hình PEXIP_HOST — chạy ở chế độ proxy + lưu trữ cục bộ.');
      return;
    }
    let first = true;
    const loop = async () => {
      if (this.stopped) return;
      await this.refresh();
      if (this.stopped) return;
      if (first && this.store.platform.connected) {
        first = false;
        void this.hooks.onFirstConnected();
        if (config.pexip.eventSinkAutoSync) void this.syncEventSink();
      }
      if (!this.stopped) {
        this.timer = setTimeout(loop, config.pexip.pollMs);
        this.timer.unref();
      }
    };
    void loop();
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.soonTimer);
    await this.sessions.closeAll();
  }

  refreshSoon(delayMs = 200) {
    if (this.stopped || !mgmt.configured()) return;
    clearTimeout(this.soonTimer);
    this.soonTimer = setTimeout(() => {
      if (!this.stopped) void this.refresh();
    }, delayMs);
    this.soonTimer.unref();
  }

  onEventSink(body: unknown) {
    const events = (Array.isArray(body) ? body : [body]) as { event?: string; data?: unknown }[];
    for (const ev of events) {
      if (ev?.event === 'eventsink_bulk' && Array.isArray(ev.data)) {
        this.onEventSink(ev.data);
        continue;
      }
      const d = (ev?.data ?? {}) as Record<string, unknown>;
      if (ev?.event === 'participant_disconnected' && typeof d.uuid === 'string') {
        const reason = d.disconnect_reason;
        if (typeof reason === 'string' && reason) {
          this.store.disconnectReasons.set(d.uuid, reason);
          if (/transfer|chuyển/i.test(reason)) {
            this.store.markTransferred(
              d.uuid,
              typeof d.remote_alias === 'string' ? d.remote_alias : '',
              '',
            );
          }
        }
      }
    }
    this.refreshSoon();
  }

  snapshot(): Snapshot {
    const saved = this.repo.read();
    return {
      platforms: [structuredClone(this.store.platform)],
      conferences: [...this.store.conferences.values()].map((c) => structuredClone(c)),
      participants: this.store.allParticipants().map((p) => structuredClone(p)),
      addressGroups: [...saved.addressGroups, DEVICES_GROUP],
      addressEntries: [...saved.addressEntries, ...this.store.devices],
      templates: saved.templates,
      registrations: structuredClone(this.store.registrations),
      settings: saved.settings,
      branding: saved.branding,
      license: { ...this.store.license },
    };
  }

  refresh(): Promise<void> {
    if (this.stopped || !mgmt.configured()) return Promise.resolve();
    if (this.refreshing) {
      this.again = true;
      return this.refreshing;
    }
    this.refreshing = this.doRefresh()
      .catch((e) => this.onRefreshError(e as Error))
      .finally(() => {
        this.refreshing = null;
        if (this.again && !this.stopped) {
          this.again = false;
          void this.refresh();
        }
      });
    return this.refreshing;
  }

  endParticipant(p: OpsParticipant) {
    this.store.videoMuted.delete(p.id);
    if (p.isControlSession || p.isStreaming) return;
    const meta = this.store.dialMeta.get(p.id);
    const reason = this.store.disconnectReasons.get(p.id);
    const byOperator = this.store.operatorDisconnected.delete(p.id);
    const wasTransferred =
      this.store.isRecentlyTransferred(p.id, p.alias) ||
      Boolean(reason && /transfer|chuyển/i.test(reason));
    this.store.disconnectReasons.delete(p.id);
    if (wasTransferred && !byOperator) {
      this.store.dialMeta.delete(p.id);
      return;
    }
    const failed = !!meta && !meta.seen && !byOperator;
    const conf = this.store.conferences.get(p.conferenceId);
    this.store.kept.set(p.id, {
      ...p,
      conferenceAlias: p.conferenceAlias || conf?.alias,
      state: failed ? 'failed' : 'disconnected',
      endedAt: Date.now(),
      failReason: byOperator ? 'Operator ngắt' : reason ?? (failed ? 'Không trả lời' : 'Rời cuộc họp'),
      rxBitrate: 0,
      txBitrate: 0,
      packetLoss: 0,
      presenting: false,
    });
    if (failed) {
      this.emitter.alert('error', `Gọi ${p.displayName} thất bại${reason ? `: ${reason}` : ''}`, {
        conferenceId: p.conferenceId,
        participantId: p.id,
      });
    }
  }

  stats() {
    return {
      pexipConnected: this.store.platform.connected,
      lastError: this.store.lastError || null,
      managementRequestsLastMinute: mgmt.requestsLastMinute(),
      conferences: this.store.conferences.size,
      participants: this.store.live.size,
      kept: this.store.kept.size,
      recorderEnabled: recorder.enabled(),
      authDisabled: config.auth.disabled,
    };
  }

  private onRefreshError(e: Error) {
    if (this.store.platform.connected || this.store.lastError !== e.message) {
      this.emitter.alert('error', `Không đọc được trạng thái Pexip: ${e.message}`);
    }
    this.store.lastError = e.message;
    if (this.store.platform.connected) {
      this.store.platform = { ...this.store.platform, connected: false };
      this.emitter.sendDiff({ type: 'platform_upsert', platform: structuredClone(this.store.platform) }, 'platform', this.store.platform);
    }
  }

  private async doRefresh() {
    const now = Date.now();
    const slow = now - this.store.workersAt > 60_000;
    const slowStatus = this.store.slowStatusAt === 0 || now - this.store.slowStatusAt >= 15_000;
    const [confs, parts, workers, lic, regs, mgr, workerCfg] = await Promise.all([
      mgmt.list<PexConference>('/api/admin/status/v1/conference/'),
      mgmt.list<PexParticipant>('/api/admin/status/v1/participant/'),
      mgmt.list<PexWorker>('/api/admin/status/v1/worker_vm/'),
      slowStatus
        ? mgmt.request<Record<string, unknown>>('GET', '/api/admin/status/v1/licensing/').catch(() => null)
        : Promise.resolve(null),
      slowStatus
        ? mgmt.list<PexRegistration>('/api/admin/status/v1/registration_alias/').catch(() => null)
        : Promise.resolve(null),
      slow ? mgmt.list<Record<string, unknown>>('/api/admin/status/v1/management_vm/').catch(() => []) : Promise.resolve(null),
      slow ? mgmt.list<{ name: string; address?: string }>('/api/admin/configuration/v1/worker_vm/').catch(() => []) : Promise.resolve(null),
    ]);
    if (slowStatus) this.store.slowStatusAt = now;

    if (workerCfg) {
      for (const w of workerCfg) if (w.address) this.store.workerIps.set(w.name, w.address);
      this.store.workersAt = now;
    }
    for (const w of workers) {
      const ip = workerIp(w);
      if (ip) this.store.workerIps.set(w.name, ip);
    }
    this.store.workers = workers;

    const unknown = confs.some((c) => !this.store.configCache.has(c.name));
    let devices: PexDevice[] | null = null;
    if (unknown || now - this.store.configAt > 60_000) {
      const [cfg, dev] = await Promise.all([
        mgmt.list<PexConferenceConfig>('/api/admin/configuration/v1/conference/'),
        mgmt.list<PexDevice>('/api/admin/configuration/v1/device/').catch((e) => {
          if (!this.store.devicesWarned) this.emitter.alert('warning', `Không đọc được Device aliases: ${(e as Error).message}`);
          this.store.devicesWarned = true;
          return null;
        }),
      ]);
      this.store.configCache = new Map(cfg.map((c) => [c.name, c]));
      this.store.configAt = now;
      devices = dev;
    }

    const version = mgr?.[0]?.version;
    this.store.platform = {
      ...this.store.platform,
      connected: true,
      version: typeof version === 'string' ? version : this.store.platform.version,
      nodes: workers.map((w) => mapNode(w, this.store.workerIps.get(w.name))),
    };
    this.store.lastError = '';
    if (this.emitter.hasChanged('platform', this.store.platform)) {
      this.emitter.emit({ type: 'platform_upsert', platform: structuredClone(this.store.platform) });
    }

    const nextConfs = new Map<string, Conference>();
    for (const c of confs) {
      if (c.service_type !== 'conference' && c.service_type !== 'lecture') continue;
      const cfg = this.store.configCache.get(c.name);
      const ex = this.store.extra(c.name);
      nextConfs.set(c.id, {
        id: c.id,
        platformId: PLATFORM_ID,
        name: c.name,
        alias: this.store.primaryAlias(cfg) ?? c.name,
        serviceType: c.service_type === 'lecture' ? 'lecture' : 'conference',
        startTime: pexTime(c.start_time),
        locked: !!c.is_locked,
        guestsMuted: !!c.guests_muted,
        layout: ex.layout ?? layoutFromHostView(cfg?.host_view),
        pins: ex.pins,
        recording: ex.recording,
        tag: c.tag,
      });
    }
    for (const [id, c] of this.store.conferences) {
      if (!nextConfs.has(id)) {
        this.emitter.sendDiff({ type: 'conference_remove', id }, `c:${id}`, null);
        void this.sessions.drop(id);
        void this.sessions.dropByAlias(c.alias);
        void this.sessions.dropByAlias(c.name);
        this.hooks.onConferenceEnded?.(id);
        if (![...nextConfs.values()].some((n) => n.name === c.name)) {
          const rec = this.store.extras.get(c.name)?.recording;
          if (rec?.mode === 'recorder') void this.hooks.onConferenceEndedRecording(rec.sessionId);
          this.store.extras.delete(c.name);
        }
      }
    }
    this.store.conferences = nextConfs;
    this.store.confByName = new Map([...nextConfs.values()].map((c) => [c.name, c]));

    const nextLive = new Map<string, OpsParticipant>();
    const nextPex = new Map<string, PexParticipant>();
    const seenConnectingIds = new Set<string>();
    for (const p of parts) {
      const conf = this.store.confByName.get(p.conference);
      if (!conf) continue;
      if (p.service_type === 'connecting') {
        seenConnectingIds.add(p.id);
        if (this.store.operatorDisconnected.has(p.id)) continue;
      }
      const mapped = mapParticipant(p, conf.id, this.store.nodeName, this.store.videoMuted.has(p.id));
      nextLive.set(p.id, mapped);
      nextPex.set(p.id, p);
      this.store.pending.delete(p.id);
      const meta = this.store.dialMeta.get(p.id);
      if (meta && mapped.state === 'connected') meta.seen = true;
      const old = this.store.live.get(p.id);
      if (old && old.packetLoss < 6 && mapped.packetLoss >= 6) {
        this.emitter.alert('warning', `${mapped.displayName}: chất lượng cuộc gọi kém`, { conferenceId: conf.id, participantId: p.id });
      }
      // Tự khôi phục quyền Host (chair) CHỈ KHI phiên điều khiển nội bộ (pexip-ops-console / ops-control) bị hạ xuống guest
      if (isInternalCallTag(p.call_tag) && mapped.role !== 'chair') {
        const lastTry = this.reclaimRoleAt.get(p.id) ?? 0;
        if (now - lastTry >= 5_000) {
          this.reclaimRoleAt.set(p.id, now);
          void mgmt
            .command('participant/role', { participant_id: p.id, role: 'chair' })
            .then(() => {
              this.emitter.alert(
                'warning',
                `Phiên điều khiển "${mapped.displayName}" bị hạ quyền — đã tự động khôi phục Host`,
                { conferenceId: conf.id, participantId: p.id },
              );
              this.refreshSoon(250);
            })
            .catch(() => {});
        }
      }
    }
    for (const [id, old] of this.store.live) {
      if (!nextLive.has(id)) {
        this.reclaimRoleAt.delete(id);
        this.endParticipant(old);
      }
    }
    for (const [id, p] of this.store.pending) {
      if (now - (this.store.dialMeta.get(id)?.createdAt ?? now) > 45_000) {
        this.store.pending.delete(id);
        this.endParticipant(p);
      }
    }
    const prevOperatorsByConf = new Set<string>();
    for (const prevP of this.store.livePex.values()) {
      if (prevP.call_tag?.trim().toLowerCase() === PEXIP_OPS_CALL_TAG) {
        const conf = this.store.confByName.get(prevP.conference);
        if (conf) prevOperatorsByConf.add(conf.id);
      }
    }
    const nextOperatorsByConf = new Set<string>();
    for (const nextP of nextPex.values()) {
      if (nextP.call_tag?.trim().toLowerCase() === PEXIP_OPS_CALL_TAG) {
        const conf = this.store.confByName.get(nextP.conference);
        if (conf) nextOperatorsByConf.add(conf.id);
      }
    }
    for (const confId of prevOperatorsByConf) {
      if (!nextOperatorsByConf.has(confId)) {
        const conf = nextConfs.get(confId);
        if (conf) {
          void dropControlSessionForConference(this.sessions, nextPex.values(), conf);
        }
      }
    }

    this.store.live = nextLive;
    this.store.livePex = nextPex;
    if (config.pexip.simulator && !config.pexip.host) {
      const initialKept = pexipSimulator.consumeInitialKeptParticipants();
      for (const keptRow of initialKept) {
        if (!this.store.live.has(keptRow.id) && !this.store.kept.has(keptRow.id)) {
          const confAlias = keptRow.conferenceAlias || this.store.conferences.get(keptRow.conferenceId)?.alias;
          this.store.kept.set(keptRow.id, confAlias ? { ...keptRow, conferenceAlias: confAlias } : keptRow);
        }
      }
    }
    for (const id of [...this.store.operatorDisconnected]) {
      if (!nextLive.has(id) && !seenConnectingIds.has(id)) {
        this.store.operatorDisconnected.delete(id);
      }
    }

    const activeAliasesByConf = new Map<string, AliasIndex>();
    const activeAliasesByRoomAlias = new Map<string, AliasIndex>();
    const addActiveAlias = (p: OpsParticipant) => {
      if (p.isControlSession || p.isStreaming) return;
      let idx = activeAliasesByConf.get(p.conferenceId);
      if (!idx) {
        idx = createAliasIndex();
        activeAliasesByConf.set(p.conferenceId, idx);
      }
      addAliasToIndex(idx, p.alias);
      const roomAlias = (p.conferenceAlias || this.store.conferences.get(p.conferenceId)?.alias || '').trim().toLowerCase();
      if (roomAlias) {
        let aliasIdx = activeAliasesByRoomAlias.get(roomAlias);
        if (!aliasIdx) {
          aliasIdx = createAliasIndex();
          activeAliasesByRoomAlias.set(roomAlias, aliasIdx);
        }
        addAliasToIndex(aliasIdx, p.alias);
      }
    };
    for (const liveP of this.store.live.values()) addActiveAlias(liveP);
    for (const pendP of this.store.pending.values()) addActiveAlias(pendP);

    // Giữ nguyên các điểm đã ngắt kết nối hoặc gọi lỗi trong bảng cho đến khi operator chủ động xóa
    // hoặc chính điểm cầu đó kết nối lại vào phòng / vừa được chuyển phòng.
    for (const [id, p] of this.store.kept) {
      const confIdx = activeAliasesByConf.get(p.conferenceId);
      const roomAlias = (p.conferenceAlias || this.store.conferences.get(p.conferenceId)?.alias || '').trim().toLowerCase();
      const aliasIdx = roomAlias ? activeAliasesByRoomAlias.get(roomAlias) : undefined;
      const reconnected = Boolean(
        (confIdx && matchesAliasIndex(p.alias, confIdx)) ||
        (aliasIdx && matchesAliasIndex(p.alias, aliasIdx))
      );
      const transferred = this.store.isRecentlyTransferred(id, p.alias, now);
      if (reconnected || transferred) {
        this.store.kept.delete(id);
        this.store.dialMeta.delete(id);
      }
    }
    this.store.pruneRecentlyTransferred(now);
    if (this.store.kept.size > 5000) {
      for (const id of this.store.kept.keys()) {
        this.store.kept.delete(id);
        this.store.dialMeta.delete(id);
        if (this.store.kept.size <= 4500) break;
      }
    }

    this.hooks.onReconcileWowza();

    for (const c of this.store.conferences.values()) {
      if (this.emitter.hasChanged(`c:${c.id}`, c)) {
        this.emitter.emit({ type: 'conference_upsert', conference: structuredClone(c) });
      }
    }
    const liveIds = new Set<string>();
    const changedUpserts: OpsParticipant[] = [];
    for (const p of this.store.allParticipants()) {
      liveIds.add(p.id);
      if (this.emitter.hasChanged(`p:${p.id}`, p)) {
        changedUpserts.push(structuredClone(p));
      }
    }
    const removedIds: string[] = [];
    for (const key of this.emitter.keys()) {
      if (key.startsWith('p:') && !liveIds.has(key.slice(2))) {
        this.emitter.deleteKey(key);
        removedIds.push(key.slice(2));
      }
    }
    const WS_BATCH_SIZE = 500;
    if (changedUpserts.length > 0 || removedIds.length > 0) {
      if (changedUpserts.length === 1 && removedIds.length === 0) {
        this.emitter.emit({ type: 'participant_upsert', participant: changedUpserts[0] });
      } else if (changedUpserts.length === 0 && removedIds.length === 1) {
        this.emitter.emit({ type: 'participant_remove', id: removedIds[0] });
      } else {
        for (let i = 0; i < changedUpserts.length; i += WS_BATCH_SIZE) {
          this.emitter.emit({
            type: 'participant_batch',
            upserts: changedUpserts.slice(i, i + WS_BATCH_SIZE),
            removes: i === 0 ? removedIds : [],
          });
        }
        if (changedUpserts.length === 0) {
          this.emitter.emit({ type: 'participant_batch', upserts: [], removes: removedIds });
        }
      }
    }

    // Dọn dẹp định kỳ các Map/Set runtime để chạy 24/7 ở quy mô 1.000–3.000+ điểm cầu không phình RAM
    if (this.store.disconnectReasons.size > 4000) {
      for (const id of this.store.disconnectReasons.keys()) {
        if (!liveIds.has(id)) this.store.disconnectReasons.delete(id);
      }
    }
    if (this.store.operatorDisconnected.size > 4000) {
      for (const id of this.store.operatorDisconnected) {
        if (!liveIds.has(id)) this.store.operatorDisconnected.delete(id);
      }
    }
    if (this.store.dialMeta.size > 4000) {
      for (const [id, meta] of this.store.dialMeta) {
        if (!liveIds.has(id) && now - meta.createdAt > 10 * 60_000) {
          this.store.dialMeta.delete(id);
        }
      }
    }
    if (this.store.videoMuted.size > 4000) {
      for (const id of this.store.videoMuted) {
        if (!liveIds.has(id)) this.store.videoMuted.delete(id);
      }
    }

    if (regs !== null) {
      this.store.registrations = regs.map((r) => mapRegistration(r, this.store.nodeName));
      this.emitter.sendDiff({ type: 'registrations', registrations: this.store.registrations }, 'registrations', this.store.registrations);
    }

    if (devices) {
      const byAlias = new Map(this.store.registrations.map((r) => [r.alias, r]));
      const next = devices.map((d) => mapDevice(d, byAlias));
      const devIds = new Set(next.map((d) => d.id));
      for (const old of this.store.devices) {
        if (!devIds.has(old.id)) {
          this.emitter.deleteKey(`a:${old.id}`);
          this.emitter.emit({ type: 'address_remove', id: old.id });
        }
      }
      for (const d of next) this.emitter.sendDiff({ type: 'address_upsert', entry: d }, `a:${d.id}`, d);
      this.store.devices = next;
    }
    if (lic) {
      this.store.license = mapLicense(lic);
      this.emitter.sendDiff({ type: 'license', license: this.store.license }, 'license', this.store.license);
    }
  }

  /** Tự tạo/cập nhật Event Sink động theo IP LAN của máy hiện tại trên Pexip Management Node. */
  private async syncEventSink() {
    const lanIp = detectLocalIpv4(config.pexip.host);
    const url = `http://${lanIp}:${config.port}/pexip/events`;
    const name = config.pexip.eventSinkName.slice(0, 100);
    try {
      const existing = await mgmt.list<{ id: number; name: string; url?: string }>('/api/admin/configuration/v1/event_sink/');
      const found = existing.find((s) => s.name === name);
      const body: Record<string, unknown> = {
        name,
        url,
        ...(config.pexip.eventSinkUsername ? { username: config.pexip.eventSinkUsername, password: config.pexip.eventSinkPassword } : {}),
      };
      if (found) {
        if (found.url !== url) {
          await mgmt.request('PATCH', `/api/admin/configuration/v1/event_sink/${found.id}/`, body);
          console.log(`[event-sink] Đã cập nhật "${name}" → ${url}`);
        } else {
          console.log(`[event-sink] Đã đồng bộ "${name}" (${url})`);
        }
      } else {
        await mgmt.request('POST', '/api/admin/configuration/v1/event_sink/', body);
        console.log(`[event-sink] Đã tạo mới "${name}" → ${url}`);
      }
    } catch (e) {
      console.warn(`[event-sink] Không tự đồng bộ được "${name}": ${(e as Error).message}`);
    }
  }
}
