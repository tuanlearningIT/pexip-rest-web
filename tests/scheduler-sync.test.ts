import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScheduledMeeting } from '../shared/cluster.ts';
import { formatScheduleDateKey, resolveOccurrenceWindow } from '../server/src/application/scheduler.ts';
import { DiffEmitter } from '../server/src/domain/diffEmitter.ts';

function makeSchedule(overrides: Partial<ScheduledMeeting> = {}): ScheduledMeeting {
  // Base: Monday 2026-06-01 09:00:00 -> 10:00:00 local time
  const start = new Date(2026, 5, 1, 9, 0, 0, 0).getTime();
  const end = new Date(2026, 5, 1, 10, 0, 0, 0).getTime();
  return {
    id: 'sched-1',
    title: 'Weekly Ops',
    vmrAlias: 'ops-room',
    autoCreateVmr: false,
    startAt: start,
    endAt: end,
    autoEnd: true,
    autoRecord: false,
    inviteTargets: [],
    status: 'scheduled',
    createdBy: 'admin',
    createdAt: start - 3_600_000,
    ...overrides,
  };
}

test('resolveOccurrenceWindow handles single meeting, excludedDates, extendedMinutes, and lifecycle offsets', () => {
  const item = makeSchedule({
    extendedMinutes: 15,
    lifecycle: { autoOpenBeforeMinutes: 5, autoCloseAfterMinutes: 10 },
  });
  const baseStart = item.startAt;
  const occ = resolveOccurrenceWindow(item, baseStart);
  assert.ok(occ);
  assert.equal(occ.dateKey, formatScheduleDateKey(baseStart));
  assert.equal(occ.endAt - occ.startAt, 75 * 60_000);

  const excluded = makeSchedule({ excludedDates: [formatScheduleDateKey(baseStart)] });
  assert.equal(resolveOccurrenceWindow(excluded, baseStart), null);
});

test('resolveOccurrenceWindow evaluates daily, weekdays, weekly, custom, monthly, and until boundaries', () => {
  // Daily every 2 days: June 1 -> June 3 -> June 5
  const daily = makeSchedule({ recurrence: { frequency: 'daily', interval: 2, until: '2026-06-05' } });
  const june3At910 = new Date(2026, 5, 3, 9, 10, 0, 0).getTime();
  const occDaily = resolveOccurrenceWindow(daily, june3At910);
  assert.equal(occDaily?.dateKey, '2026-06-03');

  // After until date -> stops at 2026-06-05
  const june10 = new Date(2026, 5, 10, 9, 10, 0, 0).getTime();
  assert.equal(resolveOccurrenceWindow(daily, june10)?.dateKey, '2026-06-05');

  // Weekdays: Saturday 2026-06-06 should NOT trigger new occurrence (returns Friday 2026-06-05 as last candidate)
  const weekdays = makeSchedule({ recurrence: { frequency: 'weekdays', interval: 1 } });
  const saturday = new Date(2026, 5, 6, 9, 15, 0, 0).getTime();
  assert.equal(resolveOccurrenceWindow(weekdays, saturday)?.dateKey, '2026-06-05');

  // Custom: Mon(1) & Wed(3) every 1 week -> Wednesday 2026-06-03 active
  const custom = makeSchedule({ recurrence: { frequency: 'custom', interval: 1, byWeekDays: [1, 3] } });
  const wed = new Date(2026, 5, 3, 9, 5, 0, 0).getTime();
  assert.equal(resolveOccurrenceWindow(custom, wed)?.dateKey, '2026-06-03');

  // Monthly: July 1 2026 active
  const monthly = makeSchedule({ recurrence: { frequency: 'monthly', interval: 1 } });
  const july1 = new Date(2026, 6, 1, 9, 5, 0, 0).getTime();
  assert.equal(resolveOccurrenceWindow(monthly, july1)?.dateKey, '2026-07-01');

  // Excluded date on recurring series skips that date
  const dailyWithExclusion = makeSchedule({
    recurrence: { frequency: 'daily', interval: 1 },
    excludedDates: ['2026-06-02'],
  });
  const june2 = new Date(2026, 5, 2, 9, 10, 0, 0).getTime();
  assert.equal(resolveOccurrenceWindow(dailyWithExclusion, june2)?.dateKey, '2026-06-01');
});

test('DiffEmitter suppresses identical payloads and emits on change or key reset', () => {
  const emitter = new DiffEmitter();
  const events: unknown[] = [];
  emitter.setSink((e) => events.push(e));

  const ev1 = { type: 'alert' as const, alert: { id: '1', time: 1, level: 'info' as const, text: 'a' } };
  emitter.sendDiff(ev1, 'room:1', { count: 2 });
  emitter.sendDiff(ev1, 'room:1', { count: 2 });
  assert.equal(events.length, 1);

  emitter.sendDiff(ev1, 'room:1', { count: 3 });
  assert.equal(events.length, 2);

  emitter.deleteKey('room:1');
  emitter.sendDiff(ev1, 'room:1', { count: 3 });
  assert.equal(events.length, 3);
});
