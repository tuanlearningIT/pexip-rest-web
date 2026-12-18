import test from 'node:test';
import assert from 'node:assert/strict';
import { computeVirtualWindow } from '../src/utils/virtualWindow';
import { mergeQosMaps } from '../src/utils/qosMerge';
import type { ParticipantQosSummary } from '../src/types/pexip';

function makeQos(overrides: Partial<ParticipantQosSummary> = {}): ParticipantQosSummary {
    return {
        uuid: 'u-1',
        quality: 'good',
        txBitrateKbps: 1850,
        rxBitrateKbps: 1620,
        maxPacketLossPct: 0,
        maxJitterMs: 3,
        videoResolution: '1920x1080',
        videoCodec: 'H264',
        streamCount: 2,
        ...overrides,
    };
}

test('computeVirtualWindow reuses previous range within hysteresis buffer', () => {
    const initial = computeVirtualWindow({
        total: 300,
        scrollTop: 0,
        viewportHeight: 330, // 10 rows at 33px
        rowHeight: 33,
        overscan: 14,
        hysteresis: 6,
    });
    assert.deepEqual(initial, { start: 0, end: 24 });

    // Scroll down by 5 rows (165px) -> visible [5, 15], still >= 6 rows away from end=24
    const smallScroll = computeVirtualWindow({
        total: 300,
        scrollTop: 165,
        viewportHeight: 330,
        rowHeight: 33,
        overscan: 14,
        hysteresis: 6,
        prevRange: initial,
    });
    assert.equal(smallScroll, initial);

    // Scroll down by 10 rows (330px) -> visible [10, 20], within 4 rows of end=24 -> shifts window
    const largeScroll = computeVirtualWindow({
        total: 300,
        scrollTop: 330,
        viewportHeight: 330,
        rowHeight: 33,
        overscan: 14,
        hysteresis: 6,
        prevRange: initial,
    });
    assert.notEqual(largeScroll, initial);
    assert.equal(largeScroll.start, 0);
    assert.equal(largeScroll.end, 34);
});

test('computeVirtualWindow preserves zebra parity when top spacer is active and clamps bounds', () => {
    // Scroll to row 50 -> raw start = 50 - 14 = 36 (even, > 0), adjusted to 35 (odd) so spacer + odd start keeps zebra parity
    const mid = computeVirtualWindow({
        total: 300,
        scrollTop: 50 * 33,
        viewportHeight: 330,
        rowHeight: 33,
        overscan: 14,
    });
    assert.equal(mid.start % 2, 1);
    assert.equal(mid.start, 35);
    assert.equal(mid.end, 74);

    // Clamping past the bottom
    const bottom = computeVirtualWindow({
        total: 200,
        scrollTop: 999_999,
        viewportHeight: 330,
        rowHeight: 33,
        overscan: 14,
    });
    assert.equal(bottom.end, 200);
    assert.ok(bottom.start >= 0 && bottom.start < bottom.end);

    // Empty list
    assert.deepEqual(
        computeVirtualWindow({
            total: 0,
            scrollTop: 100,
            viewportHeight: 330,
            rowHeight: 33,
            overscan: 14,
        }),
        { start: 0, end: 0 }
    );
});

test('mergeQosMaps preserves identity when unchanged and shares unchanged entry references', () => {
    const p1 = makeQos({ uuid: 'u-1', txBitrateKbps: 1900 });
    const p2 = makeQos({ uuid: 'u-2', txBitrateKbps: 1200, quality: 'ok' });
    const prev = { 'u-1': p1, 'u-2': p2 };

    // Identical values with freshly allocated objects -> exact same prev map reference
    const samePoll = mergeQosMaps(prev, {
        'u-1': makeQos({ uuid: 'u-1', txBitrateKbps: 1900 }),
        'u-2': makeQos({ uuid: 'u-2', txBitrateKbps: 1200, quality: 'ok' }),
    });
    assert.equal(samePoll, prev);

    // Only u-2 changes -> u-1 retains exact object identity while u-2 updates
    const partialPoll = mergeQosMaps(prev, {
        'u-1': makeQos({ uuid: 'u-1', txBitrateKbps: 1900 }),
        'u-2': makeQos({ uuid: 'u-2', txBitrateKbps: 1450, quality: 'good' }),
    });
    assert.notEqual(partialPoll, prev);
    assert.equal(partialPoll['u-1'], p1);
    assert.notEqual(partialPoll['u-2'], p2);
    assert.equal(partialPoll['u-2'].txBitrateKbps, 1450);

    // Participant leaves -> map updates, remaining entry keeps identity
    const removedPoll = mergeQosMaps(prev, {
        'u-1': makeQos({ uuid: 'u-1', txBitrateKbps: 1900 }),
    });
    assert.notEqual(removedPoll, prev);
    assert.equal(removedPoll['u-1'], p1);
    assert.equal('u-2' in removedPoll, false);
});
