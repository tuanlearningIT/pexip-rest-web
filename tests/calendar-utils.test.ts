import assert from 'node:assert/strict';
import test from 'node:test';
import type { EndpointResource, PexipMeetingEvent, VmrResource } from '../src/types/pexipCalendar.ts';
import type { LayoutGeometry, PexipParticipant } from '../src/types/layout.ts';
import { checkResourceConflicts } from '../src/utils/conflictChecker.ts';
import { buildDefaultEmptyStageGeometry } from '../src/utils/layout/layoutMetadata.ts';
import { calculateRoomSlots } from '../src/utils/layout/slotAssignment.ts';
import { expandEventsInRange } from '../src/utils/recurrence.ts';

function makeEvent(overrides: Partial<PexipMeetingEvent> = {}): PexipMeetingEvent {
  const startAt = new Date(2026, 5, 1, 9, 0, 0, 0).getTime(); // Mon June 1 2026 09:00
  const endAt = new Date(2026, 5, 1, 10, 0, 0, 0).getTime();
  return {
    id: 'evt-1',
    title: 'Standup',
    description: '',
    startAt,
    endAt,
    organizer: 'admin',
    vmrMode: 'static',
    vmrId: 'vmr-1',
    vmrAlias: 'room-1',
    vmrName: 'Room 1',
    endpointIds: ['ep-1'],
    externalParticipants: [],
    hostPin: '',
    guestPin: '',
    autoDialOnStart: false,
    autoRecord: false,
    status: 'scheduled',
    recurrence: { frequency: 'none', interval: 1 },
    lifecycle: { autoOpenBeforeMinutes: 5, autoCloseAfterMinutes: 5 },
    extendedMinutes: 0,
    cancelled: false,
    ...overrides,
  };
}

test('expandEventsInRange expands daily/weekdays recurrence and respects excludedDates', () => {
  const ev = makeEvent({
    recurrence: { frequency: 'daily', interval: 1, until: '2026-06-04' },
    excludedDates: ['2026-06-02'],
  });
  const rangeStart = new Date(2026, 5, 1, 0, 0, 0, 0).getTime();
  const rangeEnd = new Date(2026, 5, 10, 23, 59, 59, 999).getTime();
  const expanded = expandEventsInRange([ev], rangeStart, rangeEnd);

  assert.deepEqual(
    expanded.map((e) => e.occurrenceDate),
    ['2026-06-01', '2026-06-03', '2026-06-04'],
  );
});

test('checkResourceConflicts detects direct and buffer overlaps on Static VMR and Hardware Endpoints', () => {
  const existing = makeEvent();
  const vmrs: VmrResource[] = [
    {
      id: 'vmr-1',
      name: 'Room 1',
      alias: 'room-1',
      color: '#1A73E8',
      hostPin: '',
      guestPin: '',
      defaultLayout: 'one_main_seven_pips',
      location: 'HQ',
      enabled: true,
    },
  ];
  const endpoints: EndpointResource[] = [
    {
      id: 'ep-1',
      name: 'Poly Studio',
      address: 'poly@corp.local',
      protocol: 'sip',
      location: 'HQ',
      status: 'idle',
    },
  ];

  // Direct overlap on same VMR & endpoint
  const direct = checkResourceConflicts(
    {
      startAt: existing.startAt + 30 * 60_000,
      endAt: existing.endAt + 30 * 60_000,
      vmrMode: 'static',
      vmrId: 'vmr-1',
      endpointIds: ['ep-1'],
    },
    [existing],
    vmrs,
    endpoints,
    10,
  );
  assert.equal(direct.length, 2);
  assert.ok(direct.every((c) => c.reason === 'direct'));

  // Buffer overlap (starts 5 minutes after existing ends, buffer = 10 min)
  const buffered = checkResourceConflicts(
    {
      startAt: existing.endAt + 5 * 60_000,
      endAt: existing.endAt + 65 * 60_000,
      vmrMode: 'static',
      vmrId: 'vmr-1',
      endpointIds: [],
    },
    [existing],
    vmrs,
    endpoints,
    10,
  );
  assert.equal(buffered.length, 1);
  assert.equal(buffered[0].reason, 'buffer');
  assert.equal(buffered[0].resourceType, 'vmr');

  // Dynamic VMR does not conflict on VMR
  const dynamic = checkResourceConflicts(
    {
      startAt: existing.startAt,
      endAt: existing.endAt,
      vmrMode: 'dynamic',
      vmrId: 'vmr-1',
      endpointIds: [],
    },
    [existing],
    vmrs,
    endpoints,
    10,
  );
  assert.equal(dynamic.length, 0);
});

test('calculateRoomSlots respects pinnedSlotMap, main/pip split, and queued spotlights', () => {
  const geometry: LayoutGeometry = {
    layoutKey: 'one_main_seven_pips',
    label: '1+7',
    maxSlots: 8,
    mainSlotCount: 1,
    slots: [],
  };
  const mkParticipant = (uuid: string, name: string, spotlight = 0): PexipParticipant => ({
    uuid,
    display_name: name,
    role: 'chair',
    service_type: 'conference',
    has_media: true,
    is_video_call: 'YES',
    is_muted: 'NO',
    spotlight,
    start_time: 1000,
  });

  const p1 = mkParticipant('u1', 'Alice', 100);
  const p2 = mkParticipant('u2', 'Bob', 200);
  const p3 = mkParticipant('u3', 'Carol', 0);

  // Without pinning: u1 takes main slot (earliest spotlight), u2 goes to queued_pip
  const snap = calculateRoomSlots({
    conferenceAlias: 'room-1',
    participants: [p3, p2, p1],
    stageList: [],
    currentView: 'one_main_seven_pips',
    geometry,
  });
  assert.equal(snap.main_slots.length, 1);
  assert.equal(snap.main_slots[0].uuid, 'u1');
  assert.equal(snap.main_slots[0].spotlight_state, 'active_main');
  assert.deepEqual(snap.queued_spotlight_uuids, ['u2']);
  const pipU2 = snap.pip_slots.find((s) => s.uuid === 'u2');
  assert.equal(pipU2?.spotlight_state, 'queued_pip');
  assert.equal(pipU2?.spotlight_queue_position, 1);

  // With pinning: slot 0 pinned to Carol -> Carol is in slot 0 with reason 'pinned'
  const pinnedSnap = calculateRoomSlots({
    conferenceAlias: 'room-1',
    participants: [p1, p2, p3],
    stageList: [],
    currentView: 'one_main_seven_pips',
    geometry,
    pinnedSlotMap: { 0: 'u3' },
  });
  assert.equal(pinnedSnap.main_slots[0].uuid, 'u3');
  assert.equal(pinnedSnap.main_slots[0].reason, 'pinned');
});

test('buildDefaultEmptyStageGeometry produces balanced 3-slot pyramid (#1/#2 top, #3 centered bottom)', () => {
  const geom = buildDefaultEmptyStageGeometry();
  assert.equal(geom.maxSlots, 3);
  assert.equal(geom.canvasWidth, 1600);
  assert.equal(geom.canvasHeight, 900);
  assert.equal(geom.rects.length, 3);

  const [r1, r2, r3] = geom.rects;
  assert.equal(r1.width, r2.width);
  assert.equal(r2.width, r3.width);
  assert.equal(r1.height, r2.height);
  assert.equal(r2.height, r3.height);
  assert.equal(r1.y, r2.y);
  assert.ok(r3.y > r1.y + r1.height);
  assert.ok(r1.x < r3.x && r3.x < r2.x);
  assert.equal(Math.round(r3.x + r3.width / 2), geom.canvasWidth / 2);
});

