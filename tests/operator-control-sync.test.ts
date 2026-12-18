import assert from 'node:assert/strict';
import test from 'node:test';
import { ClusterQueryService } from '../server/src/application/clusterQueryService.ts';
import { ClusterSyncService } from '../server/src/application/clusterSyncService.ts';
import { ConferenceControlService } from '../server/src/application/conferenceControlService.ts';
import { ClusterRuntimeStore } from '../server/src/domain/clusterStore.ts';
import { DiffEmitter } from '../server/src/domain/diffEmitter.ts';
import type { OpsRepository } from '../server/src/domain/ports.ts';
import type { ControlSessions } from '../server/src/infra/pexip/clientApi.ts';
import { mgmt } from '../server/src/infra/pexip/mgmt.ts';
import type { OpsParticipant } from '../shared/cluster.ts';

function createControlHarness() {
  const store = new ClusterRuntimeStore({
    platformName: 'Pexip',
    managementNode: '198.51.100.11',
    fallbackNodes: ['198.51.100.13'],
    dialLocation: 'HA NOI',
  });
  store.conferences.set('conf-1', {
    id: 'conf-1',
    platformId: 'pexip',
    name: 'VMR_1',
    alias: '10001000',
    serviceType: 'conference',
    startTime: Date.now(),
    locked: false,
    guestsMuted: false,
    layout: '1:7',
    pins: [],
    recording: null,
  });
  store.confByName.set('VMR_1', store.conferences.get('conf-1')!);

  const droppedIds: string[] = [];
  const droppedAliases: string[] = [];
  const fakeSessions = {
    get: () => {
      throw new Error('not used');
    },
    drop: async (id: string) => {
      droppedIds.push(id);
      return true;
    },
    dropByAlias: async (alias: string) => {
      droppedAliases.push(alias);
      return true;
    },
    closeAll: async () => {},
  } as unknown as ControlSessions;

  const svc = new ConferenceControlService(
    {} as OpsRepository,
    store,
    new DiffEmitter(),
    fakeSessions,
    {
      refresh: async () => {},
      refreshSoon: () => {},
      endParticipant: () => {},
      startRecording: async () => {},
      stopRecording: async () => {},
    },
  );

  return { svc, store, droppedIds, droppedAliases };
}

test('noteOperatorSessionReleased drops Ops Control when the last Meeting_Operator disconnects', async () => {
  const { svc, droppedIds, droppedAliases } = createControlHarness();

  svc.noteOperatorSessionOpened('10001000', 'tok-op-1', 'uuid-op-1');
  await svc.noteOperatorSessionReleased('10001000', 'tok-op-1');

  assert.deepEqual(droppedIds, ['conf-1']);
  assert.ok(droppedAliases.includes('10001000'));
  assert.ok(droppedAliases.includes('VMR_1'));
});

function createSyncHarness() {
  const store = new ClusterRuntimeStore({
    platformName: 'Pexip',
    managementNode: '198.51.100.11',
    fallbackNodes: ['198.51.100.13'],
    dialLocation: 'HA NOI',
  });
  store.conferences.set('conf-1', {
    id: 'conf-1',
    platformId: 'pexip',
    name: 'VMR_1',
    alias: '1000',
    serviceType: 'conference',
    startTime: Date.now(),
    locked: false,
    guestsMuted: false,
    layout: '1:7',
    pins: [],
    recording: null,
  });
  store.confByName.set('VMR_1', store.conferences.get('conf-1')!);
  store.configCache.set('VMR_1', {
    id: 201,
    name: 'VMR_1',
    description: 'Primary room',
    service_type: 'conference',
    pin: '123456',
    guest_pin: '',
    allow_guests: true,
    host_view: 'one_main_seven_pips',
    guest_view: 'one_main_seven_pips',
    enable_chat: 'default',
    max_callrate_in: 4096,
    max_callrate_out: 4096,
    ivr_theme: null,
    tag: 'primary',
    aliases: [{ alias: '1000' }, { alias: 'main-room' }],
  });
  store.configCache.set('VMR_2_STANDBY', {
    id: 202,
    name: 'VMR_2_STANDBY',
    description: 'Standby room',
    service_type: 'conference',
    pin: '654321',
    guest_pin: '1122',
    allow_guests: true,
    host_view: 'one_main_seven_pips',
    guest_view: 'one_main_seven_pips',
    enable_chat: 'default',
    max_callrate_in: 4096,
    max_callrate_out: 4096,
    ivr_theme: null,
    tag: 'standby',
    aliases: [{ alias: '1001' }, { alias: 'duphong-tam' }],
  });

  const alerts: Array<{ level: string; message: string }> = [];
  const emitter = new DiffEmitter();
  emitter.setSink((ev) => {
    if (ev.type === 'alert') alerts.push({ level: ev.level, message: ev.message });
  });
  const sync = new ClusterSyncService(
    {} as OpsRepository,
    store,
    emitter,
    {} as ControlSessions,
    {
      onFirstConnected: async () => {},
      onConferenceEndedRecording: async () => {},
      onReconcileWowza: () => {},
    },
  );
  return { store, sync, alerts };
}

test('noteOperatorSessionReleased keeps Ops Control while another Meeting_Operator tab remains in the same room', async () => {
  const { svc, droppedIds, droppedAliases } = createControlHarness();

  svc.noteOperatorSessionOpened('10001000', 'tok-op-1', 'uuid-op-1');
  svc.noteOperatorSessionOpened('VMR_1', 'tok-op-2', 'uuid-op-2');

  svc.noteOperatorSessionRefreshed('VMR_1', 'tok-op-2', 'tok-op-2-new');

  await svc.noteOperatorSessionReleased('10001000', 'tok-op-1');
  assert.equal(droppedIds.length, 0);
  assert.equal(droppedAliases.length, 0);

  await svc.noteOperatorSessionReleased('VMR_1', 'tok-op-2-new');
  assert.deepEqual(droppedIds, ['conf-1']);
  assert.ok(droppedAliases.includes('VMR_1'));
});

test('ClusterStore resolves transfer targets by ID, alias, secondary alias, or name including standby VMR PINs', () => {
  const { store } = createSyncHarness();

  const bySecondary = store.resolveTransferTarget('main-room');
  assert.equal(bySecondary.alias, '1000');
  assert.equal(bySecondary.name, 'VMR_1');

  const byStandbyName = store.resolveTransferTarget('VMR_2_STANDBY');
  assert.equal(byStandbyName.alias, '1001');
  assert.equal(byStandbyName.name, 'VMR_2_STANDBY');
  assert.equal(byStandbyName.pin, '654321');
  assert.equal(byStandbyName.guestPin, '1122');

  const byStandbyAlias = store.resolveTransferTarget('duphong-tam');
  assert.equal(byStandbyAlias.alias, '1001');
  assert.equal(byStandbyAlias.pin, '654321');
});

test('ClusterSyncService does not mark recently transferred or transfer-reason disconnected participants as failed/kept', () => {
  const { store, sync, alerts } = createSyncHarness();

  const transferredParticipant: OpsParticipant = {
    id: 'p-xfer-1',
    conferenceId: 'conf-1',
    conferenceAlias: '1000',
    displayName: 'CN Hải Phòng',
    alias: 'sip:201@10.120.20.14',
    protocol: 'sip',
    role: 'guest',
    state: 'connected',
    direction: 'in',
    audioMuted: false,
    videoMuted: false,
    presenting: false,
    isStreaming: false,
    isControlSession: false,
    connectTime: Date.now() - 10_000,
    rxBitrate: 1500,
    txBitrate: 1800,
    packetLoss: 0,
  };

  store.markTransferred('p-xfer-1', transferredParticipant.alias, '1001');
  store.dialMeta.set('p-xfer-1', {
    alias: transferredParticipant.alias,
    protocol: 'sip',
    displayName: 'CN Hải Phòng',
    role: 'guest',
    source: 'alias',
    at: Date.now() - 1000,
    seen: false,
  });
  sync.endParticipant(transferredParticipant);
  assert.equal(store.kept.has('p-xfer-1'), false);
  assert.equal(alerts.length, 0);

  const eventSinkTransferred: OpsParticipant = {
    ...transferredParticipant,
    id: 'p-xfer-2',
    displayName: 'CN Quảng Ninh',
    alias: 'sip:2002@10.120.20.15',
  };
  sync.onEventSink({
    event: 'participant_disconnected',
    data: {
      uuid: 'p-xfer-2',
      remote_alias: eventSinkTransferred.alias,
      disconnect_reason: 'Participant transferred',
    },
  });
  sync.endParticipant(eventSinkTransferred);
  assert.equal(store.kept.has('p-xfer-2'), false);
  assert.equal(store.isRecentlyTransferred('p-xfer-2', '2002'), true);

  const ordinaryDrop: OpsParticipant = {
    ...transferredParticipant,
    id: 'p-drop-1',
    displayName: 'CN Nam Định',
    alias: 'sip:2006@10.120.20.16',
  };
  sync.endParticipant(ordinaryDrop);
  assert.equal(store.kept.has('p-drop-1'), true);
  assert.equal(store.kept.get('p-drop-1')?.state, 'disconnected');
});

test('ClusterQueryService coalesces concurrent and burst QoS media_stream queries within 2s cache window', async (t) => {
  const { store } = createSyncHarness();
  const query = new ClusterQueryService({} as OpsRepository, store, async () => {});
  let listCalls = 0;

  t.mock.method(mgmt, 'configured', () => true);
  t.mock.method(mgmt, 'list', async () => {
    listCalls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return [
      {
        participant: '/api/admin/status/v1/participant/uuid-1/',
        stream_type: 'video',
        tx_bitrate: 1500,
        rx_bitrate: 1400,
        tx_packet_loss: 0.2,
        rx_packet_loss: 0.1,
        tx_jitter: 2,
        rx_jitter: 3,
        rx_resolution: '1920x1080',
        rx_codec: 'H264',
      },
      {
        participant: '/api/admin/status/v1/participant/uuid-2/',
        stream_type: 'video',
        tx_bitrate: 900,
        rx_bitrate: 850,
        tx_packet_loss: 4.5,
        rx_packet_loss: 1.0,
        tx_jitter: 5,
        rx_jitter: 4,
        rx_resolution: '1280x720',
        rx_codec: 'VP8',
      },
    ];
  });

  const [a, b] = await Promise.all([
    query.fetchConferenceQos(['uuid-1']),
    query.fetchConferenceQos(['uuid-2']),
  ]);
  const c = await query.fetchConferenceQos(['uuid-1', 'uuid-2']);

  assert.equal(listCalls, 1);
  assert.equal(a['uuid-1']?.quality, 'good');
  assert.equal(b['uuid-2']?.quality, 'bad');
  assert.equal(c['uuid-1']?.txBitrateKbps, 1500);
  assert.equal(c['uuid-2']?.rxBitrateKbps, 850);
});

test('ConferenceControlService executes bulk setAudioMute and transfer concurrently up to bounded limit', async (t) => {
  const { svc, store } = createControlHarness();
  store.conferences.set('conf-2', {
    id: 'conf-2',
    platformId: 'pexip',
    name: 'VMR_2',
    alias: '10002000',
    serviceType: 'conference',
    startTime: Date.now(),
    locked: false,
    guestsMuted: false,
    layout: '1:7',
    pins: [],
    recording: null,
  });
  store.confByName.set('VMR_2', store.conferences.get('conf-2')!);

  for (let i = 0; i < 12; i++) {
    const id = `p-${i}`;
    store.live.set(id, {
      id,
      conferenceId: 'conf-1',
      conferenceAlias: '10001000',
      displayName: `EP ${i}`,
      alias: `sip:ep${i}@lab`,
      protocol: 'sip',
      role: 'guest',
      state: 'connected',
      direction: 'out',
      audioMuted: false,
      videoMuted: false,
      presenting: false,
      isStreaming: false,
      connectTime: Date.now(),
      rxBitrate: 1000,
      txBitrate: 1000,
      packetLoss: 0,
    });
  }

  let inFlight = 0;
  let maxInFlight = 0;
  const commands: string[] = [];
  t.mock.method(mgmt, 'command', async (path: string, body: Record<string, unknown>) => {
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 10));
    commands.push(`${path}:${String(body.participant_id)}`);
    inFlight -= 1;
    return {};
  });

  const ids = Array.from({ length: 12 }, (_, i) => `p-${i}`);
  await svc.setAudioMute(ids, true);
  assert.equal(commands.length, 12);
  assert.ok(maxInFlight > 1 && maxInFlight <= 8);

  commands.length = 0;
  maxInFlight = 0;
  await svc.transfer(ids, '10002000');
  assert.equal(commands.length, 12);
  assert.ok(maxInFlight > 1 && maxInFlight <= 8);
});
