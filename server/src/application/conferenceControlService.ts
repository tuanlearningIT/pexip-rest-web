// Dịch vụ điều khiển cuộc họp & điểm cầu: Dial, Invite, Disconnect, Reconnect, Transfer, Mute, Role, Lock, End, Template.

import type { Conference, DialTarget, OpsParticipant, Role } from '../../../shared/cluster.ts';
import { GUEST_GROUP_ID, isSameEndpointAlias, PEXIP_OPS_CALL_TAG } from '../../../shared/constants.ts';
import type { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { OpsError } from '../domain/errors.ts';
import type { OpsRepository } from '../domain/ports.ts';
import type { ControlSessions } from '../infra/pexip/clientApi.ts';
import { HttpError } from '../infra/pexip/https.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { dropControlSessionForConference } from './controlSessionHelper.ts';

export interface ConferenceControlDeps {
  refresh: () => Promise<void>;
  refreshSoon: (delayMs?: number) => void;
  endParticipant: (p: OpsParticipant) => void;
  startRecording: (idOrAlias: string, by: string, currentLayout?: string) => Promise<void>;
  stopRecording: (idOrAlias: string, currentLayout?: string) => Promise<void>;
  onConferenceEnded?: (conferenceId: string) => void;
}

const BULK_COMMAND_CONCURRENCY = 8;

async function runWithConcurrency<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  const concurrency = Math.max(1, Math.min(limit, items.length));
  let nextIndex = 0;
  const runWorker = async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      await worker(items[idx]);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, runWorker));
}

export class ConferenceControlService {
  private operatorSessions = new Map<string, { alias: string; participantUuid: string; createdAt: number }>();

  constructor(
    private readonly repo: OpsRepository,
    private readonly store: ClusterRuntimeStore,
    private readonly emitter: DiffEmitter,
    private readonly sessions: ControlSessions,
    private readonly deps: ConferenceControlDeps,
  ) { }

  control(c: Conference) {
    const cfg = this.store.configCache.get(c.name);
    return this.sessions.get(c.id, this.store.nodeForConference(c), c.alias, cfg?.pin || null);
  }

  private isSameConferenceAlias(aliasA: string, aliasB: string): boolean {
    const a = aliasA.trim().toLowerCase();
    const b = aliasB.trim().toLowerCase();
    if (!a || !b) return false;
    if (a === b) return true;
    const confA = this.store.findConference(aliasA);
    const confB = this.store.findConference(aliasB);
    return Boolean(confA && confB && confA.id === confB.id);
  }

  private pruneStaleOperatorSessions(now = Date.now()) {
    const hasLiveSnapshot = this.store.platform.connected && this.store.livePex.size > 0;
    for (const [tok, entry] of this.operatorSessions) {
      if (now - entry.createdAt > 12 * 3600_000) {
        this.operatorSessions.delete(tok);
        continue;
      }
      if (hasLiveSnapshot && now - entry.createdAt > 15_000 && entry.participantUuid && !this.store.livePex.has(entry.participantUuid)) {
        this.operatorSessions.delete(tok);
      }
    }
    if (this.operatorSessions.size > 500) {
      for (const tok of this.operatorSessions.keys()) {
        this.operatorSessions.delete(tok);
        if (this.operatorSessions.size <= 400) break;
      }
    }
  }

  noteOperatorSessionOpened(confAlias: string, token: string, participantUuid: string) {
    if (!token || !confAlias.trim()) return;
    this.pruneStaleOperatorSessions();
    this.operatorSessions.set(token, { alias: confAlias.trim(), participantUuid, createdAt: Date.now() });
  }

  noteOperatorSessionRefreshed(confAlias: string, oldToken: string, newToken: string) {
    if (!newToken) return;
    const prev = oldToken ? this.operatorSessions.get(oldToken) : undefined;
    if (oldToken) this.operatorSessions.delete(oldToken);
    this.operatorSessions.set(newToken, {
      alias: prev?.alias || confAlias.trim(),
      participantUuid: prev?.participantUuid || '',
      createdAt: Date.now(),
    });
  }

  async dropControlForConference(idOrAlias: string): Promise<void> {
    const c = this.store.findConference(idOrAlias);
    if (!c) {
      await this.sessions.dropByAlias(idOrAlias);
      return;
    }
    const disconnectedAny = await dropControlSessionForConference(
      this.sessions,
      this.store.livePex.values(),
      c,
      idOrAlias,
    );
    if (disconnectedAny) this.deps.refreshSoon(300);
  }

  async noteOperatorSessionReleased(confAlias: string, releasedToken?: string): Promise<void> {
    this.pruneStaleOperatorSessions();
    const released = releasedToken ? this.operatorSessions.get(releasedToken) : undefined;
    if (releasedToken) {
      this.operatorSessions.delete(releasedToken);
    }

    for (const entry of this.operatorSessions.values()) {
      if (this.isSameConferenceAlias(entry.alias, confAlias)) {
        return;
      }
    }

    const c = this.store.findConference(confAlias);
    if (c) {
      let otherOperatorsInPex = 0;
      for (const p of this.store.livePex.values()) {
        if (p.conference === c.name && p.call_tag?.trim().toLowerCase() === PEXIP_OPS_CALL_TAG) {
          if (!released?.participantUuid || p.id !== released.participantUuid) {
            otherOperatorsInPex += 1;
          }
        }
      }
      if (released ? otherOperatorsInPex > 0 : otherOperatorsInPex > 1) {
        return;
      }
    }

    await this.dropControlForConference(confAlias);
  }

  /** Cập nhật cache layout hiện tại khi frontend pexip-rest-web đổi layout qua proxy để REC không bao giờ ghi đè nhầm. */
  noteProxyLayoutChange(alias: string, layout: string) {
    const c = this.store.findConference(alias);
    if (!c) return;
    const ex = this.store.extra(c.name);
    ex.layout = layout;
    c.layout = layout;
    this.emitter.sendDiff({ type: 'conference_upsert', conference: structuredClone(c) }, `c:${c.id}`, c);
  }

  noteProxyParticipantTransferred(participantId: string, targetConferenceAlias: string) {
    const live = this.store.live.get(participantId);
    const resolvedTarget = this.store.resolveTransferTarget(targetConferenceAlias).alias;
    this.store.markTransferred(participantId, live?.alias ?? '', resolvedTarget);
    this.deps.refreshSoon(150);
  }

  async dialOne(conferenceAlias: string, conferenceName: string, t: DialTarget, extra: Record<string, unknown> = {}): Promise<string> {
    const auto = t.protocol === 'auto' || (t.source === 'registered' && t.protocol === 'webrtc');
    const body: Record<string, unknown> = {
      conference_alias: conferenceAlias,
      destination: t.alias,
      role: t.role === 'chair' ? 'chair' : 'guest',
      remote_display_name: t.displayName || t.alias,
      call_type: t.callType === 'audio' ? 'audio' : 'video',
      routing: auto ? 'routing_rule' : 'manual',
      system_location: this.store.dialLocation(conferenceName),
      ...(auto ? {} : { protocol: t.protocol }),
      ...(t.dtmf ? { dtmf_sequence: t.dtmf } : {}),
      ...extra,
    };
    const data = await mgmt.command<{
      participant_id?: string;
      participant_ids?: string[];
      participant_uuid?: string | string[];
    }>('participant/dial', body);
    const id =
      data?.participant_id ??
      data?.participant_ids?.[0] ??
      (Array.isArray(data?.participant_uuid) ? data.participant_uuid[0] : data?.participant_uuid);
    if (!id) throw new Error('Pexip không trả về participant_id');
    return id;
  }

  private findActiveByAlias(confId: string, alias: string): OpsParticipant | undefined {
    for (const p of this.store.live.values()) {
      if (p.conferenceId === confId && !p.isControlSession && !p.isStreaming && isSameEndpointAlias(p.alias, alias)) {
        return p;
      }
    }
    for (const p of this.store.pending.values()) {
      if (p.conferenceId === confId && !p.isControlSession && !p.isStreaming && isSameEndpointAlias(p.alias, alias)) {
        return p;
      }
    }
    return undefined;
  }

  private clearStaleKeptByAlias(confId: string, alias: string) {
    for (const [id, kept] of this.store.kept) {
      if (kept.conferenceId === confId && isSameEndpointAlias(kept.alias, alias)) {
        this.store.kept.delete(id);
        this.store.dialMeta.delete(id);
        this.emitter.deleteKey(`p:${id}`);
        this.emitter.emit({ type: 'participant_remove', id });
      }
    }
  }

  private track(id: string, conf: Conference | undefined, conferenceName: string, t: DialTarget) {
    if (conf) this.clearStaleKeptByAlias(conf.id, t.alias);
    this.store.dialMeta.set(id, {
      conferenceName,
      alias: t.alias,
      protocol: t.protocol,
      displayName: t.displayName || t.alias,
      role: t.role,
      dtmf: t.dtmf,
      source: t.source,
      callType: t.callType,
      createdAt: Date.now(),
      seen: false,
    });
    if (conf && !this.store.live.has(id)) {
      const p: OpsParticipant = {
        id,
        conferenceId: conf.id,
        displayName: t.displayName || t.alias,
        alias: t.alias,
        protocol: t.protocol === 'auto' ? 'sip' : t.protocol,
        role: t.role,
        state: 'connecting',
        direction: 'out',
        audioMuted: false,
        videoMuted: false,
        presenting: false,
        isStreaming: false,
        connectTime: Date.now(),
        rxBitrate: 0,
        txBitrate: 0,
        packetLoss: 0,
        vendor: '',
        node: '',
        dtmf: t.dtmf,
      };
      this.store.pending.set(id, p);
      this.emitter.sendDiff({ type: 'participant_upsert', participant: structuredClone(p) }, `p:${id}`, p);
    }
  }

  async dial(conferenceIdOrAlias: string, targets: DialTarget[]): Promise<string[]> {
    const active = this.store.findConference(conferenceIdOrAlias);
    const cfg = active ? this.store.configCache.get(active.name) : this.store.findConfigByAliasOrName(conferenceIdOrAlias);
    const alias = active?.alias ?? (cfg ? this.store.primaryAlias(cfg) : undefined) ?? conferenceIdOrAlias;
    const confName = active?.name ?? cfg?.name ?? conferenceIdOrAlias;
    const ids: string[] = [];
    const errors: string[] = [];
    const skipped: string[] = [];
    for (const t of targets) {
      if (active && this.findActiveByAlias(active.id, t.alias)) {
        skipped.push(t.displayName || t.alias);
        continue;
      }
      try {
        const id = await this.dialOne(alias, confName, t);
        this.track(id, active, confName, t);
        ids.push(id);
      } catch (e) {
        errors.push(`${t.displayName || t.alias}: ${(e as Error).message}`);
      }
    }
    if (ids.length > 0) this.deps.refreshSoon(500);
    if (errors.length) throw new Error(errors.join('; '));
    if (ids.length === 0 && skipped.length > 0) {
      throw new OpsError(`Đầu cuối đã có mặt hoặc đang được gọi trong phòng: ${skipped.join(', ')}`);
    }
    return ids;
  }

  async invite(conferenceIdOrAlias: string, targets: DialTarget[], saveToGuests: boolean) {
    if (saveToGuests) {
      const saved = this.repo.read();
      for (const t of targets) {
        const existing = saved.addressEntries.find((a) => a.groupId === GUEST_GROUP_ID && a.alias === t.alias);
        const entry = this.repo.upsertAddress({
          id: existing?.id ?? '',
          groupId: GUEST_GROUP_ID,
          name: t.displayName || t.alias,
          alias: t.alias,
          protocol: t.protocol,
          defaultRole: t.role,
          source: 'guest',
          lastInvited: Date.now(),
          dtmf: t.dtmf,
        });
        this.emitter.emit({ type: 'address_upsert', entry });
      }
    }
    await this.dial(conferenceIdOrAlias, targets);
  }

  async disconnect(ids: string[]) {
    for (const id of ids) {
      const pendingP = this.store.pending.get(id);
      const liveP = this.store.live.get(id);
      if (pendingP) {
        this.store.pending.delete(id);
        this.store.operatorDisconnected.add(id);
        this.deps.endParticipant(pendingP);
        const kept = this.store.kept.get(id);
        if (kept) {
          this.emitter.sendDiff({ type: 'participant_upsert', participant: structuredClone(kept) }, `p:${id}`, kept);
        }
      } else if (liveP && liveP.state === 'connecting') {
        this.store.live.delete(id);
        this.store.livePex.delete(id);
        this.store.operatorDisconnected.add(id);
        this.deps.endParticipant(liveP);
        const kept = this.store.kept.get(id);
        if (kept) {
          this.emitter.sendDiff({ type: 'participant_upsert', participant: structuredClone(kept) }, `p:${id}`, kept);
        }
      }
      if (!pendingP && !liveP) continue;
      this.store.operatorDisconnected.add(id);
      try {
        await mgmt.command('participant/disconnect', { participant_id: id });
      } catch (err) {
        if (liveP && liveP.state !== 'connecting') throw err;
      }
    }
    this.deps.refreshSoon(300);
  }

  async reconnect(ids: string[]) {
    const errors: string[] = [];
    for (const id of ids) {
      const old = this.store.kept.get(id);
      if (!old) continue;
      const meta = this.store.dialMeta.get(id);
      const conf =
        this.store.conferences.get(old.conferenceId) ??
        (old.conferenceAlias ? this.store.findConference(old.conferenceAlias) : undefined);
      const targetAlias = conf?.alias ?? old.conferenceAlias;
      const targetName = conf?.name ?? old.conferenceAlias;
      if (!targetAlias || !targetName) { errors.push(`${old.displayName}: cuộc họp đã kết thúc`); continue; }
      if (!meta && old.protocol === 'webrtc') { errors.push(`${old.displayName}: điểm gọi vào bằng WebRTC, không gọi lại được`); continue; }
      const t: DialTarget = meta
        ? { alias: meta.alias, protocol: meta.protocol, displayName: meta.displayName, role: meta.role, dtmf: meta.dtmf, source: meta.source, callType: meta.callType }
        : { alias: old.alias, protocol: old.protocol, displayName: old.displayName, role: old.role, source: 'alias' };
      if (conf && this.findActiveByAlias(conf.id, t.alias)) {
        this.store.kept.delete(id);
        this.store.dialMeta.delete(id);
        this.emitter.deleteKey(`p:${id}`);
        this.emitter.emit({ type: 'participant_remove', id });
        continue;
      }
      try {
        const newId = await this.dialOne(targetAlias, targetName, t);
        this.store.kept.delete(id);
        this.store.dialMeta.delete(id);
        this.emitter.deleteKey(`p:${id}`);
        this.emitter.emit({ type: 'participant_remove', id });
        if (conf) {
          this.track(newId, conf, conf.name, t);
        }
      } catch (e) {
        errors.push(`${old.displayName}: ${(e as Error).message}`);
      }
    }
    this.deps.refreshSoon(500);
    if (errors.length) throw new Error(errors.join('; '));
  }

  removeFromList(ids: string[]) {
    for (const id of ids) {
      if (!this.store.kept.delete(id)) continue;
      this.store.dialMeta.delete(id);
      this.emitter.deleteKey(`p:${id}`);
      this.emitter.emit({ type: 'participant_remove', id });
    }
  }

  async transfer(ids: string[], targetConferenceIdOrAlias: string, requestedRole?: Role) {
    const target = this.store.resolveTransferTarget(targetConferenceIdOrAlias);
    if (!target.alias) {
      throw new OpsError('Thiếu alias hoặc tên phòng đích để chuyển');
    }
    const resolvedRole = requestedRole === 'chair' || requestedRole === 'guest' ? requestedRole : undefined;
    let transferredCount = 0;
    await runWithConcurrency(ids, BULK_COMMAND_CONCURRENCY, async (id) => {
      const p = this.store.live.get(id);
      if (p) {
        if (p.isControlSession || p.isStreaming) return;
        const sourceConf = this.store.conferences.get(p.conferenceId);
        if (sourceConf && this.isSameConferenceAlias(sourceConf.alias, target.alias)) {
          return;
        }
        this.store.markTransferred(id, p.alias, target.alias);
      } else {
        this.store.markTransferred(id, '', target.alias);
      }
      const baseRole: Role = resolvedRole ?? (p?.role === 'chair' ? 'chair' : 'guest');
      const nextRole: Role = target.allowGuests === false ? 'chair' : baseRole;
      await mgmt.command('participant/transfer', {
        participant_id: id,
        conference_alias: target.alias,
        role: nextRole,
      });
      transferredCount += 1;
    });
    if (transferredCount === 0) {
      throw new OpsError('Không có điểm cầu hợp lệ nào để chuyển sang phòng đích');
    }
    this.deps.refreshSoon(150);
  }

  async setAudioMute(ids: string[], muted: boolean) {
    const validIds = ids.filter((id) => this.store.live.has(id));
    await runWithConcurrency(validIds, BULK_COMMAND_CONCURRENCY, async (id) => {
      await mgmt.command(`participant/${muted ? 'mute' : 'unmute'}`, { participant_id: id });
    });
    if (validIds.length > 0) this.deps.refreshSoon(200);
  }

  async setVideoMute(ids: string[], muted: boolean) {
    const targets = ids
      .map((id) => ({ id, p: this.store.live.get(id) }))
      .filter((x): x is { id: string; p: OpsParticipant } => Boolean(x.p));
    await runWithConcurrency(targets, BULK_COMMAND_CONCURRENCY, async ({ id, p }) => {
      await this.control(this.store.requireConference(p.conferenceId)).post(
        `participants/${id}/${muted ? 'video_muted' : 'video_unmuted'}`,
      );
      if (muted) this.store.videoMuted.add(id);
      else this.store.videoMuted.delete(id);
      p.videoMuted = muted;
      this.emitter.sendDiff({ type: 'participant_upsert', participant: structuredClone(p) }, `p:${id}`, p);
    });
  }

  async setRole(ids: string[], role: Role) {
    const validIds = ids.filter((id) => this.store.live.has(id));
    const targetRole = role === 'chair' ? 'chair' : 'guest';
    await runWithConcurrency(validIds, BULK_COMMAND_CONCURRENCY, async (id) => {
      await mgmt.command('participant/role', { participant_id: id, role: targetRole });
    });
    if (validIds.length > 0) this.deps.refreshSoon(200);
  }

  async setLocked(idOrAlias: string, locked: boolean) {
    await mgmt.command(`conference/${locked ? 'lock' : 'unlock'}`, { conference_id: this.store.requireConference(idOrAlias).id });
    this.deps.refreshSoon(200);
  }

  async setGuestsMuted(idOrAlias: string, muted: boolean) {
    await mgmt.command(`conference/${muted ? 'mute_guests' : 'unmute_guests'}`, { conference_id: this.store.requireConference(idOrAlias).id });
    this.deps.refreshSoon(200);
  }

  async setBannerMessage(idOrAlias: string, text: string) {
    const c = this.store.requireConference(idOrAlias);
    await this.control(c).post('set_message_text', { text: text.slice(0, 500) });
    return { ok: true };
  }

  async endConference(idOrAlias: string) {
    const c = this.store.requireConference(idOrAlias);
    if (c.recording) await this.deps.stopRecording(c.id).catch(() => { });
    for (const [tok, entry] of this.operatorSessions) {
      if (this.isSameConferenceAlias(entry.alias, c.alias) || this.isSameConferenceAlias(entry.alias, c.name)) {
        this.operatorSessions.delete(tok);
      }
    }
    await Promise.all([
      this.sessions.dropByAlias(c.alias),
      this.sessions.dropByAlias(c.name),
      this.sessions.dropByAlias(idOrAlias),
      this.sessions.drop(c.id),
    ]);
    try {
      await mgmt.command('conference/disconnect', { conference_id: c.id });
    } catch (e) {
      // Phòng có thể đã tự kết thúc trên MCU ngay sau khi ngắt ghi hình / ops-control
      if (!(e instanceof HttpError && e.status === 404)) throw e;
    }
    // Cập nhật ngay trạng thái nội bộ & đẩy diff WS để giao diện tắt chấm xanh lập tức (không phải chờ poll kế tiếp)
    this.store.conferences.delete(c.id);
    if (this.store.confByName.get(c.name)?.id === c.id) {
      this.store.confByName.delete(c.name);
    }
    this.store.extras.delete(c.name);
    for (const [pid, p] of this.store.live) {
      if (p.conferenceId === c.id) {
        this.store.live.delete(pid);
        this.store.livePex.delete(pid);
      }
    }
    this.emitter.sendDiff({ type: 'conference_remove', id: c.id }, `c:${c.id}`, null);
    this.deps.onConferenceEnded?.(c.id);
    this.deps.refreshSoon(3000);
  }

  async startFromTemplate(templateId: string, actorName = 'operator') {
    const saved = this.repo.read();
    const t = saved.templates.find((x) => x.id === templateId);
    if (!t) throw new OpsError('Không tìm thấy mẫu cuộc họp');
    const allEntries = [...saved.addressEntries, ...this.store.devices];
    const entries = allEntries.filter((a) => t.participantIds.includes(a.id));
    const cfg = this.store.findConfigByAliasOrName(t.vmrAlias);
    const cfgName = cfg?.name ?? t.vmrAlias;
    const activeConf = this.store.findConference(t.vmrAlias);
    const errors: string[] = [];
    for (const a of entries) {
      if (activeConf && this.findActiveByAlias(activeConf.id, a.alias)) continue;
      const target: DialTarget = { alias: a.alias, protocol: a.protocol, displayName: a.name, role: a.defaultRole, dtmf: a.dtmf, source: 'addressbook' };
      try {
        const id = await this.dialOne(t.vmrAlias, cfgName, target);
        this.track(id, this.store.confByName.get(cfgName), cfgName, target);
      } catch (e) {
        errors.push(`${a.name}: ${(e as Error).message}`);
      }
    }
    this.deps.refreshSoon(800);
    if (t.layout || t.bannerText || t.record) {
      const timer = setTimeout(() => {
        void (async () => {
          await this.deps.refresh().catch(() => { });
          const active = this.store.findConference(t.vmrAlias);
          if (!active) return;
          if (t.layout) {
            await this.control(active)
              .post('transform_layout', { transforms: { layout: t.layout, enable_overlay_text: true } })
              .catch(() => { });
            this.noteProxyLayoutChange(active.alias, t.layout);
          }
          if (t.bannerText) {
            await this.control(active)
              .post('set_message_text', { text: t.bannerText })
              .catch(() => { });
          }
          if (t.record && !active.recording) {
            await this.deps.startRecording(active.id, actorName, t.layout).catch(() => { });
          }
        })();
      }, 2500);
      timer.unref();
    }
    if (errors.length) throw new Error(errors.join('; '));
  }
}
