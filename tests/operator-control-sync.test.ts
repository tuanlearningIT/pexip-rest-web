import assert from 'node:assert/strict';
import test from 'node:test';
import { ConferenceControlService } from '../server/src/application/conferenceControlService.ts';
import { ClusterRuntimeStore } from '../server/src/domain/clusterStore.ts';
import { DiffEmitter } from '../server/src/domain/diffEmitter.ts';
import type { OpsRepository } from '../server/src/domain/ports.ts';
import type { ControlSessions } from '../server/src/infra/pexip/clientApi.ts';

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
