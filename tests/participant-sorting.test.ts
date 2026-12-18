import test from 'node:test';
import assert from 'node:assert/strict';
import type { OpsParticipant } from '../shared/cluster.ts';
import type { ActiveSlotItem, PexipParticipant } from '../src/types/layout.ts';
import type { ParticipantQosSummary } from '../src/types/pexip.ts';
import {
  computeParticipantCounts,
  filterAndSortLiveParticipants,
} from '../src/features/participants/participantSorting.ts';

function makeParticipant(
  uuid: string,
  displayName: string,
  overrides: Partial<PexipParticipant> = {}
): PexipParticipant {
  return {
    uuid,
    display_name: displayName,
    role: 'guest',
    spotlight: 0,
    ...overrides,
  };
}

function makeSlot(uuid: string, slot: number, overrides: Partial<ActiveSlotItem> = {}): ActiveSlotItem {
  return {
    slot,
    slot_type: 'main',
    uuid,
    name: uuid,
    address: null,
    protocol: 'sip',
    role: 'guest',
    reason: 'active_speaker',
    is_speaking: false,
    is_muted: false,
    is_video_muted: false,
    is_spotlighted: false,
    spotlight_state: 'none',
    is_presenting: false,
    hand_raised: false,
    ...overrides,
  };
}

test('filterAndSortLiveParticipants orders on-stage slots first, then waiting room, chair, speaking, and alphabetical', () => {
  const participants: PexipParticipant[] = [
    makeParticipant('z-guest', 'Zebra Room'),
    makeParticipant('a-guest', 'Alpha Room'),
    makeParticipant('off-speaker', 'Speaking Offstage', { vad: 1 }),
    makeParticipant('chair-1', 'Chair Host', { role: 'chair' }),
    makeParticipant('waiting-1', 'Lobby Guest', { service_type: 'waiting_room' }),
    makeParticipant('slot-2', 'Slot Two'),
    makeParticipant('slot-1', 'Slot One'),
  ];

  const slotByUuid = new Map<string, ActiveSlotItem>([
    ['slot-2', makeSlot('slot-2', 2, { reason: 'pinned' })],
    ['slot-1', makeSlot('slot-1', 1, { reason: 'spotlight', is_speaking: true })],
  ]);

  const sorted = filterAndSortLiveParticipants({
    participants,
    filterChip: 'all',
    searchText: '',
    selectedSet: new Set(),
    slotByUuid,
    qosByUuid: {},
    opsMetaById: new Map<string, OpsParticipant>(),
  });

  assert.deepEqual(
    sorted.map((p) => p.uuid),
    ['slot-1', 'slot-2', 'waiting-1', 'chair-1', 'off-speaker', 'a-guest', 'z-guest']
  );
});

test('computeParticipantCounts and filter chips match onstage, speaking, unmuted, muted, poor, and selected', () => {
  const participants: PexipParticipant[] = [
    makeParticipant('p1', 'Stage Mic On', { is_muted: 'NO', vad: 1 }),
    makeParticipant('p2', 'Offstage Muted', { is_muted: 'YES', vad: 1 }),
    makeParticipant('p3', 'Offstage Unmuted Bad', { is_muted: 'NO' }),
  ];

  const slotByUuid = new Map<string, ActiveSlotItem>([
    ['p1', makeSlot('p1', 1, { is_speaking: true })],
  ]);

  const qosByUuid: Record<string, ParticipantQosSummary> = {
    p3: {
      uuid: 'p3',
      quality: 'bad',
      worstPacketLossPct: 4.2,
      avgPacketLossPct: 4.2,
      avgJitterMs: 12,
      maxJitterMs: 25,
      avgRttMs: 40,
      audioCodec: 'opus',
      videoCodec: 'H264',
      videoResolution: '1920x1080',
      txBitrateKbps: 1024,
      rxBitrateKbps: 1024,
      updatedAt: 1000,
    },
  };

  const selectedSet = new Set(['p2']);

  const counts = computeParticipantCounts({
    participants,
    connectingCount: 1,
    disconnectedCount: 2,
    slotByUuid,
    qosByUuid,
    opsMetaById: new Map(),
    selectedSet,
  });

  assert.deepEqual(counts, {
    all: 6,
    connected: 3,
    onstage: 1,
    speaking: 1,
    unmuted: 2,
    disconnected: 2,
    muted: 1,
    poor: 1,
    selected: 1,
  });

  const onstage = filterAndSortLiveParticipants({
    participants,
    filterChip: 'onstage',
    searchText: '',
    selectedSet,
    slotByUuid,
    qosByUuid,
    opsMetaById: new Map(),
  });
  assert.deepEqual(onstage.map((p) => p.uuid), ['p1']);

  const speaking = filterAndSortLiveParticipants({
    participants,
    filterChip: 'speaking',
    searchText: '',
    selectedSet,
    slotByUuid,
    qosByUuid,
    opsMetaById: new Map(),
  });
  assert.deepEqual(speaking.map((p) => p.uuid), ['p1']);

  const unmuted = filterAndSortLiveParticipants({
    participants,
    filterChip: 'unmuted',
    searchText: '',
    selectedSet,
    slotByUuid,
    qosByUuid,
    opsMetaById: new Map(),
  });
  assert.deepEqual(unmuted.map((p) => p.uuid), ['p1', 'p3']);

  const poor = filterAndSortLiveParticipants({
    participants,
    filterChip: 'poor',
    searchText: '',
    selectedSet,
    slotByUuid,
    qosByUuid,
    opsMetaById: new Map(),
  });
  assert.deepEqual(poor.map((p) => p.uuid), ['p3']);
});
