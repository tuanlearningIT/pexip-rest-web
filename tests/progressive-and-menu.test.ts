import test from 'node:test';
import assert from 'node:assert/strict';
import type { TFunction } from 'i18next';
import { computeProgressiveSlice } from '../src/hooks/useProgressiveList';
import { buildParticipantContextMenu } from '../src/features/participants/buildParticipantContextMenu';
import { resolveParticipantSelectionFlags } from '../src/components/context-menu/contextMenuActions';
import type { PexipParticipant } from '../src/types/layout';

const mockT = ((key: string) => key) as unknown as TFunction;

function makeParticipant(overrides: Partial<PexipParticipant> = {}): PexipParticipant {
    return {
        uuid: 'p-1',
        display_name: 'CN Hà Nội',
        uri: 'sip:hanoi@corp.local',
        role: 'guest',
        is_muted: 'YES',
        is_video_muted: false,
        rx_presentation_policy: 'ALLOW',
        is_presenting: 'NO',
        spotlight: 0,
        call_direction: 'in',
        protocol: 'sip',
        service_type: 'conference',
        buzz_time: 0,
        is_waiting: false,
        ...overrides,
    };
}

test('computeProgressiveSlice handles pagination boundaries accurately', () => {
    assert.deepEqual(computeProgressiveSlice(0, 50, 50), {
        visibleCount: 0,
        totalCount: 0,
        remainingCount: 0,
        nextBatchSize: 0,
        hasMore: false,
    });

    assert.deepEqual(computeProgressiveSlice(35, 50, 50), {
        visibleCount: 35,
        totalCount: 35,
        remainingCount: 0,
        nextBatchSize: 0,
        hasMore: false,
    });

    assert.deepEqual(computeProgressiveSlice(120, 50, 50), {
        visibleCount: 50,
        totalCount: 120,
        remainingCount: 70,
        nextBatchSize: 50,
        hasMore: true,
    });

    assert.deepEqual(computeProgressiveSlice(120, 100, 50), {
        visibleCount: 100,
        totalCount: 120,
        remainingCount: 20,
        nextBatchSize: 20,
        hasMore: true,
    });

    assert.deepEqual(computeProgressiveSlice(120, Number.MAX_SAFE_INTEGER, 50), {
        visibleCount: 120,
        totalCount: 120,
        remainingCount: 0,
        nextBatchSize: 0,
        hasMore: false,
    });
});

test('buildParticipantContextMenu merges toggle pairs for single participant and omits dead items', () => {
    const p = makeParticipant({
        uuid: 'p-1',
        is_muted: 'YES',
        is_video_muted: false,
        rx_presentation_policy: 'ALLOW',
        role: 'guest',
    });
    const flags = resolveParticipantSelectionFlags([p]);
    const items = buildParticipantContextMenu({
        target: { kind: 'live', clickedUuid: 'p-1' },
        selectedParticipants: [p],
        flags,
        canControl: true,
        canDragToSlot: true,
        totalSlots: 8,
        busy: false,
        otherRooms: [],
        t: mockT,
        onBatchAction: () => undefined,
        onRequestDisconnect: () => undefined,
        onBatchTransfer: () => undefined,
        onSetRoleParticipants: () => undefined,
        onToggleSpotlight: () => undefined,
        onQuickPinSlot: () => undefined,
        onOpenProperties: () => undefined,
    });

    const ids = items.map((i) => i.id);
    assert.ok(ids.includes('unmute-audio'), 'muted single participant shows unmute-audio');
    assert.ok(!ids.includes('mute-audio'), 'muted single participant hides mute-audio');
    assert.ok(ids.includes('suspend-video'), 'live-video single participant shows suspend-video');
    assert.ok(!ids.includes('resume-video'), 'live-video single participant hides resume-video');
    assert.ok(ids.includes('deny-rx-pres'), 'allowed rx presentation shows deny-rx-pres');
    assert.ok(!ids.includes('allow-rx-pres'), 'allowed rx presentation hides allow-rx-pres');
    assert.ok(ids.includes('role-chair'), 'guest single participant shows role-chair');
    assert.ok(!ids.includes('role-guest'), 'guest single participant hides role-guest');
    assert.ok(!ids.includes('block-audio'), 'dead block-audio item must not exist');
    assert.ok(!ids.includes('send-dm'), 'dead send-dm item must not exist');
});

test('buildParticipantContextMenu shows both toggle states for mixed multi-selection', () => {
    const p1 = makeParticipant({ uuid: 'p-1', is_muted: 'YES', is_video_muted: true, role: 'guest' });
    const p2 = makeParticipant({ uuid: 'p-2', is_muted: 'NO', is_video_muted: false, role: 'chair' });
    const flags = resolveParticipantSelectionFlags([p1, p2]);
    const items = buildParticipantContextMenu({
        target: { kind: 'live', clickedUuid: 'p-1' },
        selectedParticipants: [p1, p2],
        flags,
        canControl: true,
        canDragToSlot: true,
        totalSlots: 8,
        busy: false,
        otherRooms: [],
        t: mockT,
        onBatchAction: () => undefined,
        onRequestDisconnect: () => undefined,
        onBatchTransfer: () => undefined,
        onSetRoleParticipants: () => undefined,
        onOpenProperties: () => undefined,
    });

    const ids = items.map((i) => i.id);
    assert.ok(ids.includes('mute-audio') && ids.includes('unmute-audio'));
    assert.ok(ids.includes('suspend-video') && ids.includes('resume-video'));
    assert.ok(ids.includes('role-chair') && ids.includes('role-guest'));
});

test('buildParticipantContextMenu omits invite-more on live row and includes new-participant on empty area', () => {
    const p = makeParticipant({ uuid: 'p-1' });
    const flags = resolveParticipantSelectionFlags([p]);
    const liveItems = buildParticipantContextMenu({
        target: { kind: 'live', clickedUuid: 'p-1' },
        selectedParticipants: [p],
        flags,
        canControl: true,
        canDragToSlot: true,
        totalSlots: 8,
        busy: false,
        otherRooms: [],
        t: mockT,
        onBatchAction: () => undefined,
        onRequestDisconnect: () => undefined,
        onBatchTransfer: () => undefined,
        onSetRoleParticipants: () => undefined,
        onOpenProperties: () => undefined,
        onOpenInvite: () => undefined,
    });
    assert.ok(
        !liveItems.some((i) => i.id === 'invite-more' || i.id === 'new-participant'),
        'live participant context menu must not include invite-more or new-participant'
    );

    const emptyItems = buildParticipantContextMenu({
        target: { kind: 'empty' },
        selectedParticipants: [],
        flags: resolveParticipantSelectionFlags([]),
        canControl: true,
        canDragToSlot: true,
        totalSlots: 8,
        busy: false,
        otherRooms: [],
        t: mockT,
        onBatchAction: () => undefined,
        onRequestDisconnect: () => undefined,
        onBatchTransfer: () => undefined,
        onSetRoleParticipants: () => undefined,
        onOpenProperties: () => undefined,
        onOpenInvite: () => undefined,
    });
    assert.ok(
        emptyItems.some((i) => i.id === 'new-participant'),
        'empty area context menu must include new-participant when onOpenInvite is provided'
    );
});
