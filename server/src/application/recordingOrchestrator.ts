// Điều phối Ghi hình Dual-Stream (SIP/BFCP Recorder + auto-redial + crash recovery + Wowza fallback).
// Không ghi đè layout của pexip-rest-web khi bật/tắt biểu tượng REC.

import { randomUUID } from 'node:crypto';
import type { Conference, ConferenceRecordingState, DialTarget, LiveTranscriptSnapshot } from '../../../shared/cluster.ts';
import type { LiveCue, LiveTranscriptStatus, RecorderEvent, SpeakerTimelineSample } from '../../../shared/recording.ts';
import { config } from '../config.ts';
import type { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import type { DiffEmitter } from '../domain/diffEmitter.ts';
import { OpsError } from '../domain/errors.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { recorder } from '../infra/gateways/recorderClient.ts';
import { wowza } from '../infra/gateways/wowzaClient.ts';
import { audit } from './auditService.ts';

interface RecCtl {
  sessionId: string;
  confName: string;
  dialUri: string;
  attempts: number;
  connected: boolean;
  stopping: boolean;
  preferredLayout?: string;
  watchdog?: ReturnType<typeof setTimeout>;
  redialTimer?: ReturnType<typeof setTimeout>;
}

export interface RecordingOrchestratorDeps {
  dialOne: (conferenceAlias: string, conferenceName: string, t: DialTarget, extra?: Record<string, unknown>) => Promise<string>;
  postControl: (c: Conference, path: string, body: unknown) => Promise<unknown>;
  refreshSoon: (delayMs?: number) => void;
  /** Có câu transcript trực tiếp mới (để đưa lên layout nếu người vận hành bật phụ đề). */
  onLiveCue?: (c: Conference, text: string) => void;
}

export class RecordingOrchestrator {
  private recCtl = new Map<string, RecCtl>();
  /** Tránh báo trùng khi recorder gửi tiến độ transcript liên tục. */
  private lastTranscriptNotice = new Map<string, string>();
  private startingConfs = new Set<string>();
  /** Transcript trực tiếp theo cuộc họp (giữ tối đa LIVE_KEEP câu gần nhất). */
  private live = new Map<string, { sessionId: string; status: LiveTranscriptStatus; cues: LiveCue[]; skew: number }>();
  private static readonly LIVE_KEEP = 1000;
  /** Timeline người đang nói (từ stage VAD của giao diện điều hành) cho phụ đề layout & transcript offline. */
  private speakerTimelines = new Map<string, SpeakerTimelineSample[]>();
  private static readonly MAX_SPEAKER_SAMPLES = 20_000;
  private disconnectTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly store: ClusterRuntimeStore,
    private readonly emitter: DiffEmitter,
    private readonly deps: RecordingOrchestratorDeps,
  ) {}

  stop() {
    for (const ctl of this.recCtl.values()) {
      ctl.stopping = true;
      clearTimeout(ctl.watchdog);
      clearTimeout(ctl.redialTimer);
    }
    this.recCtl.clear();
    for (const t of this.disconnectTimers) clearTimeout(t);
    this.disconnectTimers.clear();
    this.startingConfs.clear();
  }

  setRecording(name: string, rec: ConferenceRecordingState | null) {
    this.store.extra(name).recording = rec;
    const c = this.store.confByName.get(name);
    if (c) {
      c.recording = rec;
      this.emitter.sendDiff({ type: 'conference_upsert', conference: structuredClone(c) }, `c:${c.id}`, c);
    }
  }

  private updateRecording(confName: string, patch: Partial<ConferenceRecordingState>) {
    const rec = this.store.extra(confName).recording;
    if (rec) this.setRecording(confName, { ...rec, ...patch });
  }

  /** Bật/tắt biểu tượng REC mà KHÔNG ghi đè layout hiện tại của pexip-rest-web. */
  async setRecIndicator(c: Conference, on: boolean, preferredLayout?: string) {
    const activeLayout = preferredLayout || this.store.extras.get(c.name)?.layout;
    const transforms: Record<string, unknown> = { recording_indicator: on };
    if (activeLayout) transforms.layout = activeLayout;
    try {
      await this.deps.postControl(c, 'transform_layout', { transforms });
    } catch (e) {
      this.emitter.alert('warning', `Không ${on ? 'bật' : 'tắt'} được biểu tượng REC trên ${c.name}: ${(e as Error).message}`, {
        conferenceId: c.id,
      });
    }
  }

  async startRecording(idOrAlias: string, by: string, currentLayout?: string) {
    const c = this.store.requireConference(idOrAlias);
    if (c.recording || this.startingConfs.has(c.name)) throw new OpsError('Cuộc họp đang được ghi');
    if (currentLayout) this.store.extra(c.name).layout = currentLayout;
    this.startingConfs.add(c.name);
    try {
      if (recorder.enabled()) return await this.startRecorder(c, by, currentLayout);
      if (config.wowza.rtmpBase) return await this.startWowza(c, by, currentLayout);
      throw new OpsError('Chưa cấu hình ghi hình (RECORDER_URL + RECORDER_API_TOKEN trong server/.env)');
    } finally {
      this.startingConfs.delete(c.name);
    }
  }

  private async startRecorder(c: Conference, by: string, preferredLayout?: string) {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const sessionId = `${stamp}-${randomUUID().slice(0, 8)}`;
    const { dialUri } = await recorder.createSession({
      sessionId,
      conferenceName: c.name,
      startedBy: by,
      maxMinutes: config.recorder.maxMinutes,
    });
    const ctl: RecCtl = { sessionId, confName: c.name, dialUri, attempts: 0, connected: false, stopping: false, preferredLayout };
    this.recCtl.set(sessionId, ctl);
    this.speakerTimelines.set(c.id, []);
    this.setRecording(c.name, { sessionId, participantId: '', startedAt: Date.now(), startedBy: by, status: 'starting', mode: 'recorder' });
    try {
      await this.dialRecorder(ctl);
    } catch (e) {
      this.recCtl.delete(sessionId);
      this.setRecording(c.name, null);
      await recorder.stopSession(sessionId).catch(() => {});
      throw e;
    }
    void this.setRecIndicator(c, true, preferredLayout);
    this.emitter.alert('info', `Đang gọi máy chủ Recording để ghi: ${c.name}`, { conferenceId: c.id });
    this.deps.refreshSoon(500);
  }

  private async dialRecorder(ctl: RecCtl) {
    const c = this.store.confByName.get(ctl.confName);
    if (!c) throw new OpsError('Cuộc họp không còn tồn tại');
    ctl.connected = false;
    const pid = await this.deps.dialOne(
      c.alias,
      c.name,
      { alias: ctl.dialUri, protocol: 'sip', displayName: 'Ghi hình', role: 'guest', source: 'alias' },
      { routing: 'manual', protocol: 'sip', streaming: 'yes' },
    );
    if (ctl.stopping || !this.recCtl.has(ctl.sessionId)) {
      if (pid) {
        void mgmt.command('participant/disconnect', { participant_id: pid }).catch(() => {});
      }
      return;
    }
    this.updateRecording(ctl.confName, { participantId: pid });
    clearTimeout(ctl.watchdog);
    if (!ctl.connected) {
      ctl.watchdog = setTimeout(() => {
        if (!ctl.connected && !ctl.stopping) this.recorderDropped(ctl, 'Pexip không kết nối được tới máy chủ Recording');
      }, 45_000);
      ctl.watchdog.unref();
    }
  }

  private recorderDropped(ctl: RecCtl, reason: string) {
    if (ctl.stopping || !this.recCtl.has(ctl.sessionId)) return;
    clearTimeout(ctl.watchdog);
    const c = this.store.confByName.get(ctl.confName);
    if (!c) { void this.finishRecorder(ctl.sessionId, 'cuộc họp kết thúc'); return; }
    if (ctl.attempts >= config.recorder.maxRedials) {
      this.emitter.alert('error', `Ghi hình ${c.name} dừng: ${reason} (đã gọi lại ${ctl.attempts} lần)`, { conferenceId: c.id });
      audit({ user: 'system', action: 'recording.failed', target: c.name, detail: `${ctl.sessionId}: ${reason}` });
      void this.finishRecorder(ctl.sessionId, reason);
      return;
    }
    ctl.attempts++;
    this.updateRecording(ctl.confName, { status: 'reconnecting', participantId: '' });
    this.emitter.alert(
      'warning',
      `Ghi hình ${c.name} gián đoạn (${reason}) — gọi lại lần ${ctl.attempts}/${config.recorder.maxRedials}`,
      { conferenceId: c.id },
    );
    clearTimeout(ctl.redialTimer);
    ctl.redialTimer = setTimeout(() => {
      this.dialRecorder(ctl).catch((e) => this.recorderDropped(ctl, (e as Error).message));
    }, 5000);
    ctl.redialTimer.unref();
  }

  async finishRecorder(sessionId: string, reason: string, currentLayout?: string) {
    const ctl = this.recCtl.get(sessionId);
    if (ctl) {
      ctl.stopping = true;
      clearTimeout(ctl.watchdog);
      clearTimeout(ctl.redialTimer);
      this.recCtl.delete(sessionId);
    }
    const confName = ctl?.confName;
    const c = confName ? this.store.confByName.get(confName) : undefined;
    const rec = confName ? this.store.extras.get(confName)?.recording : undefined;
    if (confName && rec?.sessionId === sessionId) this.setRecording(confName, null);
    if (c) await this.setRecIndicator(c, false, currentLayout);
    // Đẩy timeline người nói (speakers.json) sang recorder TRƯỚC khi stopSession chốt bản ghi & chạy transcript offline.
    const samples = c ? this.speakerTimelines.get(c.id) : undefined;
    if (c) this.speakerTimelines.delete(c.id);
    if (samples?.length) {
      await recorder.saveSpeakers(sessionId, samples).catch(() => {});
    }
    await recorder.stopSession(sessionId).catch((e) => this.emitter.alert('error', `Recorder: ${(e as Error).message}`));
    if (c && rec?.participantId && this.store.live.has(rec.participantId)) {
      const pid = rec.participantId;
      const t = setTimeout(() => {
        this.disconnectTimers.delete(t);
        if (this.store.live.has(pid)) {
          void mgmt.command('participant/disconnect', { participant_id: pid }).catch(() => {});
        }
      }, 3000);
      t.unref();
      this.disconnectTimers.add(t);
    }
    console.log(`[ghi hình] dừng ${sessionId}: ${reason}`);
    this.deps.refreshSoon(500);
  }

  /** Dọn dẹp bộ nhớ của cuộc họp đã kết thúc (nếu không còn phiên ghi đang chốt). */
  cleanupConference(conferenceId: string) {
    this.live.delete(conferenceId);
    const hasActiveRec = [...this.recCtl.values()].some((ctl) => {
      const conf = this.store.confByName.get(ctl.confName);
      return conf?.id === conferenceId;
    });
    if (!hasActiveRec) {
      this.speakerTimelines.delete(conferenceId);
    }
  }

  /** Ghi nhận mốc người đang nói (VAD) cho cuộc họp đang ghi hình / bật phụ đề. */
  recordSpeakerActivity(conferenceId: string, speakers: string[], at = Date.now()) {
    const clean = speakers
      .filter((s) => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim().slice(0, 120))
      .slice(0, 16);
    const t = Number.isFinite(at) ? Math.round(at) : Date.now();
    let list = this.speakerTimelines.get(conferenceId);
    if (!list) {
      list = [];
      this.speakerTimelines.set(conferenceId, list);
      if (this.speakerTimelines.size > 100) {
        for (const id of this.speakerTimelines.keys()) {
          if (id !== conferenceId && !this.store.conferences.has(id)) {
            this.speakerTimelines.delete(id);
          }
        }
      }
    }
    const last = list[list.length - 1];
    if (last && last.speakers.join('\0') === clean.join('\0')) return;
    list.push({ t, speakers: clean });
    if (list.length > RecordingOrchestrator.MAX_SPEAKER_SAMPLES) {
      list.splice(0, list.length - RecordingOrchestrator.MAX_SPEAKER_SAMPLES);
    }
  }

  /** Người đang nói gần nhất từ timeline VAD (dùng cho LiveCaptionService ngay cả khi nhiều mic cùng mở). */
  resolveRecentSpeaker(conferenceId: string, now = Date.now()): string | undefined {
    const list = this.speakerTimelines.get(conferenceId);
    if (!list?.length) return undefined;
    const latest = list[list.length - 1];
    if (latest.speakers.length > 0 && now - latest.t <= 15_000) return latest.speakers[0];
    for (let i = list.length - 1; i >= 0; i--) {
      if (now - list[i].t > 4_000) break;
      if (list[i].speakers.length > 0) return list[i].speakers[0];
    }
    return undefined;
  }

  /** Lịch sử transcript trực tiếp của cuộc họp. */
  liveTranscript(conferenceId: string): Omit<LiveTranscriptSnapshot, 'captions'> {
    const l = this.live.get(conferenceId);
    return {
      conferenceId,
      sessionId: l?.sessionId ?? null,
      status: l?.status ?? { state: 'off' },
      cues: l?.cues ?? [],
      serverSkewMs: l?.skew ?? 0,
    };
  }

  /** Cuộc họp của phiên ghi: theo bộ điều khiển đang chạy, hoặc theo trạng thái REC của các cuộc họp. */
  private confOfSession(sessionId: string): Conference | undefined {
    const ctl = this.recCtl.get(sessionId);
    if (ctl) return this.store.confByName.get(ctl.confName);
    for (const c of this.store.confByName.values()) if (c.recording?.sessionId === sessionId) return c;
    for (const [confId, l] of this.live) {
      if (l.sessionId === sessionId) for (const c of this.store.confByName.values()) if (c.id === confId) return c;
    }
    return undefined;
  }

  private liveEntry(confId: string, sessionId: string) {
    let l = this.live.get(confId);
    if (!l || l.sessionId !== sessionId) {
      l = { sessionId, status: { state: 'starting' }, cues: [], skew: 0 };
      this.live.set(confId, l);
      const activeIds = new Set([...this.store.confByName.values()].map((c) => c.id));
      for (const id of this.live.keys()) if (!activeIds.has(id)) this.live.delete(id);
    }
    return l;
  }

  onRecorderEvent(e: RecorderEvent) {
    if (e.type === 'live_transcript' || e.type === 'live_status') {
      const conf = this.confOfSession(e.sessionId);
      if (!conf) return;
      const l = this.liveEntry(conf.id, e.sessionId);
      if (e.type === 'live_transcript') {
        l.skew = Date.now() - e.emittedAt;
        if (!l.cues.some((x) => x.id === e.cue.id)) {
          l.cues.push(e.cue);
          if (l.cues.length > RecordingOrchestrator.LIVE_KEEP) {
            l.cues.splice(0, l.cues.length - RecordingOrchestrator.LIVE_KEEP);
          }
        }
        this.emitter.emit({ type: 'live_transcript', conferenceId: conf.id, sessionId: e.sessionId, cue: e.cue, serverSkewMs: l.skew });
        this.deps.onLiveCue?.(conf, e.cue.text);
      } else {
        l.status = e.status;
        this.emitter.emit({ type: 'live_transcript_status', conferenceId: conf.id, sessionId: e.sessionId, status: e.status });
        if (e.status.state === 'error') {
          this.emitter.alert('warning', `Transcript trực tiếp "${conf.name}": ${e.status.message ?? 'lỗi'}`, { conferenceId: conf.id });
        }
      }
      return;
    }
    const ctl = this.recCtl.get(e.sessionId);
    const c = ctl ? this.store.confByName.get(ctl.confName) : undefined;
    switch (e.type) {
      case 'call_connected':
        if (ctl) { ctl.connected = true; clearTimeout(ctl.watchdog); }
        break;
      case 'media_started':
        if (!ctl || !c) break;
        if (e.stream === 'main') {
          const wasRecording = c.recording?.status === 'recording';
          ctl.attempts = 0;
          this.updateRecording(ctl.confName, { status: 'recording' });
          void this.setRecIndicator(c, true);
          if (!wasRecording) this.emitter.alert('info', `Đang ghi hình Dual-Stream: ${c.name}`, { conferenceId: c.id });
        } else {
          this.updateRecording(ctl.confName, { hasSlides: true });
        }
        break;
      case 'call_ended':
        if (ctl && !ctl.stopping) this.recorderDropped(ctl, e.reason);
        break;
      case 'finalized': {
        if (ctl) void this.finishRecorder(e.sessionId, 'recorder tự dừng');
        const r = e.recording;
        const mins = Math.round(r.durationSec / 60);
        this.emitter.alert(
          r.state === 'error' ? 'error' : 'info',
          `Đã lưu bản ghi "${r.title}" (${mins} phút${r.hasSlides ? ', có trình chiếu riêng' : ''})${r.error ? ` — ${r.error}` : ''}`,
        );
        audit({ user: 'system', action: 'recording.saved', target: r.id, detail: `${r.conferenceName}, ${r.durationSec}s, ${r.segments.length} đoạn` });
        break;
      }
      case 'transcript_state': {
        // Chỉ báo khi xong / lỗi — tiến độ được giao diện đọc trực tiếp từ danh sách bản ghi.
        const t = e.transcript;
        const s = e.summary;
        const key = `${e.sessionId}:${t.state}:${s?.state ?? ''}`;
        if (this.lastTranscriptNotice.get(e.sessionId) === key) break;
        this.lastTranscriptNotice.set(e.sessionId, key);
        if (t.state === 'error') {
          this.emitter.alert('error', `Không tạo được transcript "${e.title}": ${t.error ?? ''}`);
          audit({ user: 'system', action: 'recording.transcript_failed', target: e.sessionId, detail: t.error ?? '' });
        } else if (t.state === 'done' && (!s || s.state === 'pending' || s.state === 'running')) {
          if (t.progress === 100 && s?.state !== 'running') {
            this.emitter.alert('info', `Đã có transcript "${e.title}" (${t.cues ?? 0} câu)${s?.state === 'pending' ? ' — đang tóm tắt…' : ''}`);
            audit({ user: 'system', action: 'recording.transcribed', target: e.sessionId, detail: `${t.cues ?? 0} câu, ${t.engine ?? ''}` });
          }
        } else if (t.state === 'done' && s?.state === 'done') {
          this.emitter.alert('info', `Đã tóm tắt cuộc họp "${e.title}"`);
          audit({ user: 'system', action: 'recording.summarized', target: e.sessionId, detail: s.engine ?? '' });
        } else if (t.state === 'done' && s?.state === 'error') {
          this.emitter.alert('warning', `Không tóm tắt được "${e.title}": ${s.error ?? ''}`);
          audit({ user: 'system', action: 'recording.summary_failed', target: e.sessionId, detail: s.error ?? '' });
        } else if (t.state === 'done' && (!s || s.state === 'disabled')) {
          this.emitter.alert('info', `Đã có transcript "${e.title}" (${t.cues ?? 0} câu)`);
          audit({ user: 'system', action: 'recording.transcribed', target: e.sessionId, detail: `${t.cues ?? 0} câu, ${t.engine ?? ''}` });
        }
        if (this.lastTranscriptNotice.size > 500) this.lastTranscriptNotice.clear();
        break;
      }
      case 'error':
        this.emitter.alert('error', `Recorder: ${e.message}`, c ? { conferenceId: c.id } : {});
        break;
    }
  }

  private async startWowza(c: Conference, by: string, preferredLayout?: string) {
    const stream = `rec_${c.name.replace(/[^a-zA-Z0-9]+/g, '_')}_${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}`;
    if (wowza.enabled()) await wowza.startRecorder(stream);
    const base: ConferenceRecordingState = {
      sessionId: stream,
      participantId: '',
      streamName: stream,
      startedAt: Date.now(),
      startedBy: by,
      status: 'starting',
      mode: 'wowza',
    };
    this.setRecording(c.name, base);
    try {
      const pid = await this.deps.dialOne(
        c.alias,
        c.name,
        { alias: wowza.rtmpUrl(stream), protocol: 'rtmp', displayName: 'Ghi hình', role: 'guest', source: 'alias' },
        { routing: 'manual', protocol: 'rtmp', streaming: 'yes' },
      );
      this.setRecording(c.name, { ...base, participantId: pid });
      await this.setRecIndicator(c, true, preferredLayout);
    } catch (e) {
      this.setRecording(c.name, null);
      if (wowza.enabled()) await wowza.stopRecorder(stream).catch(() => {});
      throw e;
    }
    this.deps.refreshSoon(500);
  }

  async stopRecording(idOrAlias: string, currentLayout?: string) {
    const c = this.store.requireConference(idOrAlias);
    const rec = c.recording;
    if (!rec) return;
    if (rec.mode === 'recorder') {
      await this.finishRecorder(rec.sessionId, 'operator dừng', currentLayout);
      return;
    }
    this.setRecording(c.name, null);
    if (wowza.enabled() && rec.streamName) {
      await wowza.stopRecorder(rec.streamName).catch((e) => this.emitter.alert('warning', `Wowza: ${(e as Error).message}`));
    }
    if (rec.participantId && this.store.live.has(rec.participantId)) {
      await mgmt.command('participant/disconnect', { participant_id: rec.participantId });
    }
    await this.setRecIndicator(c, false, currentLayout);
    this.emitter.alert('info', `Dừng ghi: ${c.name} — file ${rec.streamName}.mp4 trên Wowza`, { conferenceId: c.id });
    this.deps.refreshSoon(300);
  }

  async recoverRecordings() {
    if (!recorder.enabled()) return;
    let h;
    try { h = await recorder.health(); } catch (e) {
      this.emitter.alert('warning', `Không kết nối được recorder: ${(e as Error).message}`);
      return;
    }
    for (const a of h.activeSessions) {
      if (this.recCtl.has(a.id)) continue;
      const c = this.store.confByName.get(a.conferenceName);
      if (!c) { await recorder.stopSession(a.id).catch(() => {}); continue; }
      const ctl: RecCtl = { sessionId: a.id, confName: c.name, dialUri: a.dialUri, attempts: 0, connected: a.inCall, stopping: false };
      this.recCtl.set(a.id, ctl);
      const pid = [...this.store.livePex.values()].find((p) => p.conference === c.name && (p.destination_alias ?? '').includes(`rec-${a.id}@`))?.id ?? '';
      this.setRecording(c.name, {
        sessionId: a.id,
        participantId: pid,
        startedAt: a.createdAt,
        startedBy: a.startedBy,
        status: a.inCall ? 'recording' : 'reconnecting',
        mode: 'recorder',
      });
      if (!a.inCall) this.recorderDropped(ctl, 'backend khởi động lại');
      console.log(`[ghi hình] nhận lại phiên ${a.id} (${c.name})`);
    }
  }

  reconcileWowzaRecordings() {
    for (const c of this.store.conferences.values()) {
      const rec = c.recording;
      if (!rec || !rec.participantId || rec.mode !== 'wowza') continue;
      const p = this.store.live.get(rec.participantId);
      if (p?.state === 'connected' && rec.status === 'starting') this.setRecording(c.name, { ...rec, status: 'recording' });
      else if (!p && !this.store.pending.has(rec.participantId)) {
        this.emitter.alert('error', `Mất kết nối ghi hình Wowza: ${c.name}`, { conferenceId: c.id });
        this.setRecording(c.name, null);
        void this.setRecIndicator(c, false);
      }
    }
  }
}
