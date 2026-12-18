// Facade hợp nhất điều phối 6 Application Service trên cùng ClusterRuntimeStore + DiffEmitter.
// Giữ nguyên toàn bộ public contract để tầng HTTP Routes và MeetingScheduler gọi sạch sẽ, không circular dependency.

import type {
  AddressEntry,
  AddressGroup,
  Alert,
  Conference,
  ConferenceTemplate,
  DialTarget,
  LiveCaptionOptions,
  OpsSettings,
  Role,
  ServerEvent,
} from '../../../shared/cluster.ts';
import type { RecorderEvent } from '../../../shared/recording.ts';
import { LiveCaptionService } from './liveCaptionService.ts';
import { config } from '../config.ts';
import { ClusterRuntimeStore } from '../domain/clusterStore.ts';
import { DiffEmitter } from '../domain/diffEmitter.ts';
import { OpsError } from '../domain/errors.ts';
import type { BrandingLogoStore, OpsRepository } from '../domain/ports.ts';
import { isAllowedProxyNode } from '../domain/proxyPolicy.ts';
import { ControlSessions } from '../infra/pexip/clientApi.ts';
import { mgmt } from '../infra/pexip/mgmt.ts';
import { ClusterQueryService, type ServerClusterRoomOverview, type ServerQosSummary } from './clusterQueryService.ts';
import { ClusterSyncService } from './clusterSyncService.ts';
import { ConferenceControlService } from './conferenceControlService.ts';
import { CustomLayoutService } from './customLayoutService.ts';
import { LocalDirectoryService } from './localDirectoryService.ts';
import { RecordingOrchestrator } from './recordingOrchestrator.ts';
import { VmrCdrService } from './vmrCdrService.ts';

export { OpsError, type ServerClusterRoomOverview, type ServerQosSummary };

export class OpsState {
  private readonly store: ClusterRuntimeStore;
  private readonly emitter = new DiffEmitter();
  private readonly sessions = new ControlSessions();

  readonly sync: ClusterSyncService;
  readonly query: ClusterQueryService;
  readonly controlSvc: ConferenceControlService;
  readonly recording: RecordingOrchestrator;
  readonly captions: LiveCaptionService;
  readonly vmrCdr: VmrCdrService;
  readonly directory: LocalDirectoryService;
  readonly customLayouts = new CustomLayoutService();

  constructor(repo: OpsRepository, logoStore: BrandingLogoStore) {
    this.store = new ClusterRuntimeStore({
      platformName: config.pexip.name,
      managementNode: config.pexip.host,
      fallbackNodes: config.pexip.fallbackNodes,
      dialLocation: config.pexip.dialLocation,
    });

    this.recording = new RecordingOrchestrator(this.store, this.emitter, {
      dialOne: (alias, name, target, extra) => this.controlSvc.dialOne(alias, name, target, extra),
      postControl: (c, path, body) => this.controlSvc.control(c).post(path, body),
      refreshSoon: (delayMs) => this.sync.refreshSoon(delayMs),
      onLiveCue: (c, text) => this.captions.onCue(c, text),
    });

    this.captions = new LiveCaptionService(
      this.emitter,
      {
        post: (c, path, body) => this.controlSvc.control(c).post(path, body),
        get: (c, path) => this.controlSvc.control(c).get(path),
      },
      (id) => this.store.conferences.has(id),
      (c) => {
        const vadSpeaker = this.recording.resolveRecentSpeaker(c.id);
        if (vadSpeaker) return vadSpeaker;
        const unmuted: string[] = [];
        for (const p of this.store.live.values()) {
          if (
            p.conferenceId === c.id &&
            p.state === 'connected' &&
            !p.isControlSession &&
            !p.isStreaming &&
            !p.audioMuted &&
            p.displayName
          ) {
            unmuted.push(p.displayName);
          }
        }
        return unmuted.length === 1 ? unmuted[0] : undefined;
      },
    );

    this.sync = new ClusterSyncService(repo, this.store, this.emitter, this.sessions, {
      onFirstConnected: () => this.recording.recoverRecordings(),
      onConferenceEndedRecording: (sessionId) => this.recording.finishRecorder(sessionId, 'cuộc họp kết thúc'),
      onConferenceEnded: (conferenceId) => {
        this.captions.cleanupConference(conferenceId);
        this.recording.cleanupConference(conferenceId);
      },
      onReconcileWowza: () => this.recording.reconcileWowzaRecordings(),
    });

    this.controlSvc = new ConferenceControlService(repo, this.store, this.emitter, this.sessions, {
      refresh: () => this.sync.refresh(),
      refreshSoon: (delayMs) => this.sync.refreshSoon(delayMs),
      endParticipant: (p) => this.sync.endParticipant(p),
      startRecording: (id, by, layout) => this.recording.startRecording(id, by, layout),
      stopRecording: (id, layout) => this.recording.stopRecording(id, layout),
      onConferenceEnded: (conferenceId) => {
        this.captions.cleanupConference(conferenceId);
        this.recording.cleanupConference(conferenceId);
      },
    });

    this.query = new ClusterQueryService(repo, this.store, () => this.sync.refresh());
    this.vmrCdr = new VmrCdrService(this.store, (delayMs) => this.sync.refreshSoon(delayMs));
    this.directory = new LocalDirectoryService(repo, this.emitter, logoStore);
  }

  // --- Lifecycle & Sync ---
  start(emit: (e: ServerEvent) => void) { return this.sync.start(emit); }
  stop() {
    this.recording.stop();
    this.captions.stop();
    return this.sync.stop();
  }
  refresh() { return this.sync.refresh(); }
  onEventSink(body: unknown) { return this.sync.onEventSink(body); }
  snapshot() { return this.sync.snapshot(); }
  stats() { return this.sync.stats(); }
  alert(level: Alert['level'], text: string, extra: Partial<Alert> = {}) { return this.emitter.alert(level, text, extra); }

  // --- Lookups & Proxy Policy ---
  findConference(idOrAlias: string) { return this.store.findConference(idOrAlias); }
  nodeForConference(c?: Conference) { return this.store.nodeForConference(c); }
  control(c: Conference) { return this.controlSvc.control(c); }
  noteProxyLayoutChange(alias: string, layout: string) { return this.controlSvc.noteProxyLayoutChange(alias, layout); }
  resolveTransferTarget(targetAliasOrName: string) { return this.store.resolveTransferTarget(targetAliasOrName); }
  noteProxyParticipantTransferred(participantId: string, targetAlias: string) {
    return this.controlSvc.noteProxyParticipantTransferred(participantId, targetAlias);
  }
  noteOperatorSessionOpened(confAlias: string, token: string, participantUuid: string) {
    return this.controlSvc.noteOperatorSessionOpened(confAlias, token, participantUuid);
  }
  noteOperatorSessionRefreshed(confAlias: string, oldToken: string, newToken: string) {
    return this.controlSvc.noteOperatorSessionRefreshed(confAlias, oldToken, newToken);
  }
  noteOperatorSessionReleased(confAlias: string, releasedToken?: string) {
    return this.controlSvc.noteOperatorSessionReleased(confAlias, releasedToken);
  }
  isAllowedProxyNode(host: string, allowFallback = true): boolean {
    return isAllowedProxyNode({
      host,
      managementHost: config.pexip.host,
      fallbackNodes: config.pexip.fallbackNodes,
      knownWorkerIps: this.store.workerIps.values(),
      workers: this.store.workers,
      mgmtConfigured: mgmt.configured(),
      allowFallback,
    });
  }

  // --- Cluster Queries ---
  fetchClusterRoomsOverview() { return this.query.fetchClusterRoomsOverview(); }
  listSystemLocations() { return this.query.listSystemLocations(); }
  fetchConferenceQos(participantUuids: string[]) { return this.query.fetchConferenceQos(participantUuids); }
  fetchCustomLayouts(forceRefresh = false) { return this.customLayouts.getCustomLayouts({ forceRefresh }); }
  saveCustomLayout(payload: unknown) { return this.customLayouts.saveCustomLayout(payload); }
  deleteCustomLayout(name: string) { return this.customLayouts.deleteCustomLayout(name); }
  monitorTicket(conferenceIdOrAlias: string, role: 'host' | 'guest') { return this.query.monitorTicket(conferenceIdOrAlias, role); }
  auditTarget(params: Record<string, string>, body: Record<string, unknown>) { return this.query.auditTarget(params, body); }

  // --- Conference & Participant Control ---
  dialOne(conferenceAlias: string, conferenceName: string, t: DialTarget, extra: Record<string, unknown> = {}) {
    return this.controlSvc.dialOne(conferenceAlias, conferenceName, t, extra);
  }
  dial(conferenceIdOrAlias: string, targets: DialTarget[]) { return this.controlSvc.dial(conferenceIdOrAlias, targets); }
  invite(conferenceIdOrAlias: string, targets: DialTarget[], saveToGuests: boolean) {
    return this.controlSvc.invite(conferenceIdOrAlias, targets, saveToGuests);
  }
  disconnect(ids: string[]) { return this.controlSvc.disconnect(ids); }
  reconnect(ids: string[]) { return this.controlSvc.reconnect(ids); }
  removeFromList(ids: string[]) { return this.controlSvc.removeFromList(ids); }
  transfer(ids: string[], targetConferenceIdOrAlias: string, role?: Role) {
    return this.controlSvc.transfer(ids, targetConferenceIdOrAlias, role);
  }
  setAudioMute(ids: string[], muted: boolean) { return this.controlSvc.setAudioMute(ids, muted); }
  setVideoMute(ids: string[], muted: boolean) { return this.controlSvc.setVideoMute(ids, muted); }
  setRole(ids: string[], role: Role) { return this.controlSvc.setRole(ids, role); }
  setLocked(idOrAlias: string, locked: boolean) { return this.controlSvc.setLocked(idOrAlias, locked); }
  setGuestsMuted(idOrAlias: string, muted: boolean) { return this.controlSvc.setGuestsMuted(idOrAlias, muted); }
  setBannerMessage(idOrAlias: string, text: string) { return this.controlSvc.setBannerMessage(idOrAlias, text); }
  endConference(idOrAlias: string) { return this.controlSvc.endConference(idOrAlias); }
  startFromTemplate(templateId: string, actorName = 'operator') { return this.controlSvc.startFromTemplate(templateId, actorName); }

  // --- Recording ---
  startRecording(idOrAlias: string, by: string, currentLayout?: string) { return this.recording.startRecording(idOrAlias, by, currentLayout); }
  stopRecording(idOrAlias: string, currentLayout?: string) { return this.recording.stopRecording(idOrAlias, currentLayout); }
  onRecorderEvent(e: RecorderEvent) { return this.recording.onRecorderEvent(e); }
  liveTranscript(idOrAlias: string) {
    const c = this.store.findConference(idOrAlias);
    const id = c?.id ?? idOrAlias;
    return { ...this.recording.liveTranscript(id), captions: this.captions.state(id, c?.name) };
  }
  configureCaptions(idOrAlias: string, enabled: boolean, options: Partial<LiveCaptionOptions> | undefined, actor: string) {
    const c = this.store.findConference(idOrAlias);
    if (!c) throw new OpsError(`Cuộc họp "${idOrAlias}" hiện chưa hoạt động`);
    return this.captions.configure(c, enabled, options, actor);
  }
  recordSpeakerActivity(idOrAlias: string, speakers: string[], at?: number) {
    const c = this.store.findConference(idOrAlias);
    if (!c) return { ok: false };
    this.recording.recordSpeakerActivity(c.id, speakers, at);
    return { ok: true };
  }

  // --- Local Directory / Settings / Branding ---
  saveSettings(s: OpsSettings) { return this.directory.saveSettings(s); }
  getBranding() { return this.directory.getBranding(); }
  updateBrandingFromPayload(body: Record<string, unknown>) { return this.directory.updateBrandingFromPayload(body); }
  resolveBrandingLogoPath(filename: string) { return this.directory.resolveBrandingLogoPath(filename); }
  upsertAddressGroup(g: AddressGroup) { return this.directory.upsertAddressGroup(g); }
  deleteAddressGroup(id: string) { return this.directory.deleteAddressGroup(id); }
  upsertAddressEntry(e: AddressEntry) { return this.directory.upsertAddressEntry(e); }
  deleteAddressEntry(id: string) { return this.directory.deleteAddressEntry(id); }
  listTemplates() { return this.directory.listTemplates(); }
  upsertTemplate(t: ConferenceTemplate) { return this.directory.upsertTemplate(t); }
  deleteTemplate(id: string) { return this.directory.deleteTemplate(id); }

  // --- VMR CRUD & CDR ---
  listVmrs() { return this.vmrCdr.listVmrs(); }
  createVmr(payload: Record<string, unknown>) { return this.vmrCdr.createVmr(payload); }
  updateVmr(id: string, payload: Record<string, unknown>) { return this.vmrCdr.updateVmr(id, payload); }
  deleteVmr(id: string) { return this.vmrCdr.deleteVmr(id); }
  listIvrThemes() { return this.vmrCdr.listIvrThemes(); }
  publishIvrTheme(payload: Record<string, unknown>) { return this.vmrCdr.publishIvrTheme(payload); }
  queryCdrConferences(params: { from?: string; to?: string; q?: string; limit?: number }) { return this.vmrCdr.queryCdrConferences(params); }
  queryCdrParticipants(params: { conferenceName?: string; from?: string; to?: string; limit?: number }) { return this.vmrCdr.queryCdrParticipants(params); }
}
