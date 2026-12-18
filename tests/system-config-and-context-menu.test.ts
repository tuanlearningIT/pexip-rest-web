import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import {
  resolveBackendPort,
  resolveRecorderAssetPath,
  resolveTranscribeEngine,
} from '../recorder/src/configHelpers.ts';
import { buildSystemConfigSummary } from '../server/src/application/systemDiagnosticsService.ts';
import type { Config } from '../server/src/config.ts';
import {
  isReadOnlyAddressEntry,
  resolveCalendarEventMenuFlags,
  resolveParticipantSelectionFlags,
  resolveRightClickSelection,
} from '../src/components/context-menu/contextMenuActions.ts';
import { PEXIP_DEVICES_GROUP_ID } from '../shared/constants.ts';
import type { OpsParticipant } from '../shared/cluster.ts';
import {
  buildParticipantContextMenu,
  opsRowToFallbackParticipant,
} from '../src/features/participants/buildParticipantContextMenu.tsx';
import { Z_INDEX } from '../src/styles/zIndex.ts';
import type { PexipParticipant } from '../src/types/layout.ts';
import type { ClusterRoomOverview } from '../src/types/pexip.ts';
import { isPexipApiSuccess } from '../src/utils/formatters.ts';

function makeTestConfig(overrides: Partial<Config> = {}): Config {
  return {
    host: '0.0.0.0',
    port: 3000,
    dataDir: '/tmp/data',
    webDir: '/tmp/dist',
    security: {
      trustProxy: false,
      allowedOrigins: [],
    },
    pexip: {
      host: '198.51.100.11',
      scheme: 'https',
      name: 'Pexip Lab',
      verifyTls: false,
      caFile: '',
      nodeTlsMax: 'TLSv1.2',
      nodeHttpClient: 'auto',
      curlPath: 'curl',
      authMode: 'basic',
      oauthClientId: '',
      oauthPrivateKey: 'SUPER_SECRET_PRIVATE_KEY_VALUE',
      oauthScope: 'is_admin use_api',
      username: 'admin',
      password: 'SUPER_SECRET_PEXIP_PASSWORD',
      pollMs: 4000,
      dialLocation: '',
      systemLocations: [],
      fallbackNodes: ['198.51.100.13', '198.51.100.12'],
      eventSinkAutoSync: false,
      eventSinkName: 'Ops_Sink',
      eventSinkUsername: '',
      eventSinkPassword: 'SUPER_SECRET_EVENTSINK_PASSWORD',
    },
    auth: {
      disabled: false,
      adminInitialPassword: 'SUPER_SECRET_ADMIN_PASSWORD',
      sessionIdleHours: 8,
      cookieSecure: false,
    },
    recorder: {
      url: 'http://127.0.0.1:8090',
      port: 8090,
      token: 'test-recorder-token-fixture-000000000000000000000000000000000000',
      maxRedials: 3,
      maxMinutes: 480,
    },
    wowza: {
      restUrl: '',
      username: 'wowza_user',
      password: 'SUPER_SECRET_WOWZA_PASSWORD',
      application: 'live',
      rtmpBase: '',
    },
    ...overrides,
  };
}

test('resolveBackendPort inherits PORT when BACKEND_PORT is empty or auto, and honors explicit port', () => {
  assert.equal(resolveBackendPort('', '3000'), 3000);
  assert.equal(resolveBackendPort('auto', '4000'), 4000);
  assert.equal(resolveBackendPort('4000', '3000'), 4000);
  assert.equal(resolveBackendPort('', ''), 3000);
  assert.equal(resolveBackendPort('invalid', '3500'), 3500);
});

test('resolveRecorderAssetPath checks root and recorder subdirectories and resolveTranscribeEngine validates existence in auto mode', () => {
  const root = '/workspace/pexip';
  const expected = resolve(root, 'recorder', 'tools/whisper/models/ggml-PhoWhisper-medium-q5_0.bin');
  const existingSet = new Set([expected]);

  const resolved = resolveRecorderAssetPath(
    'tools/whisper/models/ggml-PhoWhisper-medium-q5_0.bin',
    root,
    (p) => existingSet.has(p),
  );
  assert.equal(resolved, expected);
  assert.equal(
    resolveTranscribeEngine('auto', resolved, (p) => existingSet.has(p)),
    'whisper-cpp',
  );
  assert.equal(
    resolveTranscribeEngine('auto', 'tools/whisper/models/missing.bin', () => false),
    'none',
  );
  assert.equal(
    resolveTranscribeEngine('openai', '', () => false),
    'openai',
  );
});

test('buildSystemConfigSummary never leaks secrets and reports port mismatch & TLS advisories', () => {
  const cfg = makeTestConfig();
  const summary = buildSystemConfigSummary(cfg, {
    backendPort: '4000',
    allowExternalAi: 'false',
    transcribeEngine: 'auto',
    transcribeLanguage: 'vi',
    liveTranscribe: 'auto',
    summaryProvider: 'ollama',
    summaryModel: 'qwen2.5:7b',
  });

  const serialized = JSON.stringify(summary);
  assert.ok(!serialized.includes('SUPER_SECRET_PEXIP_PASSWORD'));
  assert.ok(!serialized.includes('SUPER_SECRET_PRIVATE_KEY_VALUE'));
  assert.ok(!serialized.includes('SUPER_SECRET_ADMIN_PASSWORD'));
  assert.ok(!serialized.includes('SUPER_SECRET_EVENTSINK_PASSWORD'));
  assert.ok(!serialized.includes('SUPER_SECRET_WOWZA_PASSWORD'));
  assert.ok(!serialized.includes(cfg.recorder.token));

  assert.equal(summary.network.portsAligned, false);
  assert.equal(summary.recorder.tokenConfigured, true);
  assert.equal(summary.recorder.tokenLength, 64);
  assert.equal(summary.securityAndAi.allowExternalAi, false);

  const advisoryIds = new Set(summary.advisories.map((a) => a.id));
  assert.ok(advisoryIds.has('port-mismatch'));
  assert.ok(advisoryIds.has('tls-verify-disabled'));
  assert.ok(advisoryIds.has('cookie-http-mode'));
  assert.ok(!advisoryIds.has('weak-admin-password'));

  const weakCfg = makeTestConfig({
    auth: {
      disabled: false,
      adminInitialPassword: 'admin',
      sessionIdleHours: 8,
      cookieSecure: true,
    },
  });
  const weakSummary = buildSystemConfigSummary(weakCfg, { backendPort: '3000' });
  assert.ok(weakSummary.advisories.some((a) => a.id === 'weak-admin-password' && a.level === 'warning'));
});

test('resolveParticipantSelectionFlags computes unified toolbar/context-menu state for mixed multi-selection', () => {
  const p1: PexipParticipant = {
    uuid: 'u1',
    display_name: 'Host A',
    role: 'chair',
    is_muted: 'NO',
    is_video_muted: false,
    rx_presentation_policy: 'ALLOW',
    buzz_time: 0,
    spotlight: 1,
    service_type: 'conference',
  };
  const p2: PexipParticipant = {
    uuid: 'u2',
    display_name: 'Guest B',
    role: 'guest',
    is_muted: 'YES',
    is_video_muted: true,
    rx_presentation_policy: 'DENY',
    buzz_time: 123456,
    spotlight: 0,
    service_type: 'waiting_room',
  };

  const singleHost = resolveParticipantSelectionFlags([p1]);
  assert.equal(singleHost.count, 1);
  assert.equal(singleHost.canMute, true);
  assert.equal(singleHost.canUnmute, false);
  assert.equal(singleHost.canDemoteGuest, true);
  assert.equal(singleHost.canPromoteHost, false);
  assert.equal(singleHost.hasWaiting, false);
  assert.equal(singleHost.anySpotlighted, true);
  assert.equal(singleHost.anyUnspotlighted, false);

  const mixed = resolveParticipantSelectionFlags([p1, p2]);
  assert.equal(mixed.count, 2);
  assert.equal(mixed.canMute, true);
  assert.equal(mixed.canUnmute, true);
  assert.equal(mixed.canMuteVideo, true);
  assert.equal(mixed.canUnmuteVideo, true);
  assert.equal(mixed.canAllowRxPresentation, true);
  assert.equal(mixed.canDenyRxPresentation, true);
  assert.equal(mixed.canPromoteHost, true);
  assert.equal(mixed.canDemoteGuest, true);
  assert.equal(mixed.hasRaisedHand, true);
  assert.equal(mixed.hasWaiting, true);
  assert.equal(mixed.anySpotlighted, true);
  assert.equal(mixed.anyUnspotlighted, true);
});

test('resolveRightClickSelection preserves multi-selection if target is already selected and resets otherwise', () => {
  const selected = new Set(['u1', 'u2']);
  assert.deepEqual(resolveRightClickSelection(selected, 'u2'), ['u1', 'u2']);
  assert.deepEqual(resolveRightClickSelection(selected, 'u3'), ['u3']);
});

test('resolveCalendarEventMenuFlags enables and disables calendar actions consistently by lifecycle status', () => {
  assert.deepEqual(resolveCalendarEventMenuFlags('scheduled', '10001000'), {
    isCompleted: false,
    canOpenNow: true,
    canExtend: true,
    canOpenOpsConsole: true,
  });
  assert.deepEqual(resolveCalendarEventMenuFlags('ready', '10001000'), {
    isCompleted: false,
    canOpenNow: true,
    canExtend: true,
    canOpenOpsConsole: true,
  });
  assert.deepEqual(resolveCalendarEventMenuFlags('live', '10001000'), {
    isCompleted: false,
    canOpenNow: false,
    canExtend: true,
    canOpenOpsConsole: true,
  });
  assert.deepEqual(resolveCalendarEventMenuFlags('ended', '10001000'), {
    isCompleted: true,
    canOpenNow: false,
    canExtend: false,
    canOpenOpsConsole: true,
  });
  assert.deepEqual(resolveCalendarEventMenuFlags('cancelled', '10001000'), {
    isCompleted: true,
    canOpenNow: false,
    canExtend: false,
    canOpenOpsConsole: false,
  });
  assert.deepEqual(resolveCalendarEventMenuFlags('scheduled', '   '), {
    isCompleted: false,
    canOpenNow: true,
    canExtend: true,
    canOpenOpsConsole: false,
  });
});

test('isReadOnlyAddressEntry identifies Pexip-synced read-only directory entries', () => {
  assert.equal(isReadOnlyAddressEntry({ source: 'pexip', groupId: 'custom-group' }), true);
  assert.equal(isReadOnlyAddressEntry({ source: 'local', groupId: PEXIP_DEVICES_GROUP_ID }), true);
  assert.equal(isReadOnlyAddressEntry({ source: 'local', groupId: 'grp-1' }), false);
  assert.equal(isReadOnlyAddressEntry({ source: 'guest', groupId: 'grp-guest' }), false);
});

test('disconnected and connecting participant context menus include properties inspection and Z_INDEX orders confirm above modal', () => {
  assert.ok(Z_INDEX.modal < Z_INDEX.dialog);
  assert.ok(Z_INDEX.dialog < Z_INDEX.confirm);
  assert.ok(Z_INDEX.confirm < Z_INDEX.popover);

  const row: OpsParticipant = {
    id: 'disc-uuid-1',
    conferenceId: 'conf-1',
    displayName: 'TUANNV',
    alias: '192.168.100.64',
    protocol: 'h323',
    role: 'guest',
    state: 'disconnected',
    direction: 'in',
    audioMuted: false,
    videoMuted: false,
    presenting: false,
    isStreaming: false,
    connectTime: 1_700_000_000_000,
    endedAt: 1_700_000_300_000,
    failReason: 'Rời cuộc họp',
    rxBitrate: 1024,
    txBitrate: 1024,
    packetLoss: 0.2,
    vendor: 'Polycom Group 500',
    node: 'MCU_1',
  };

  const noopT = ((key: string) => key) as unknown as import('i18next').TFunction;

  for (const kind of ['disconnected', 'connecting'] as const) {
    let opened: PexipParticipant | null = null;
    const entries = buildParticipantContextMenu({
      target: { kind, row: { ...row, state: kind === 'connecting' ? 'connecting' : 'disconnected' } },
      selectedParticipants: [],
      flags: resolveParticipantSelectionFlags([]),
      canControl: true,
      canDragToSlot: false,
      totalSlots: 8,
      busy: false,
      otherRooms: [],
      t: noopT,
      onBatchAction: () => {},
      onRequestDisconnect: () => {},
      onBatchTransfer: () => {},
      onOpenProperties: (p) => {
        opened = p;
      },
    });
    const propItem = entries.find((e) => e.id === 'participant-props');
    assert.ok(propItem && propItem.kind !== 'header' && propItem.kind !== 'divider');
    assert.equal(propItem.disabled, undefined);
    propItem.onSelect();
    assert.equal(opened?.uuid, row.id);
    assert.equal(opened?.uri, row.alias);
    assert.equal(opened?.vendor, row.vendor);
  }

  const fallback = opsRowToFallbackParticipant(row);
  assert.equal(fallback.service_type, 'disconnected');
  assert.equal(fallback.display_name, 'TUANNV');
});

test('isPexipApiSuccess rejects result=false and transfer submenu sorts active rooms first with chair fallback for host-only rooms', () => {
  assert.equal(
    isPexipApiSuccess({ status: 200, isJson: true, data: { status: 'success', result: false } }),
    false,
  );
  assert.equal(
    isPexipApiSuccess({ status: 200, isJson: true, data: { status: 'success', result: true } }),
    true,
  );

  const liveP: PexipParticipant = {
    uuid: 'u-live-1',
    display_name: 'TUANNV',
    role: 'guest',
    spotlight: 0,
    is_muted: 'NO',
    is_video_muted: false,
  };
  const rooms: ClusterRoomOverview[] = [
    {
      key: 'standby-1',
      name: 'VMR_3',
      primaryAlias: '20500202',
      aliases: ['20500202'],
      serviceType: 'conference',
      isActive: false,
      participantCount: 0,
      isLocked: false,
      hostPin: '',
      allowGuests: true,
    },
    {
      key: 'active-hostonly',
      name: 'VMR_2',
      primaryAlias: '20500201',
      aliases: ['20500201'],
      serviceType: 'conference',
      isActive: true,
      participantCount: 2,
      isLocked: false,
      hostPin: '',
      allowGuests: false,
    },
  ];

  const transfers: Array<{ uuids: string[]; alias: string; role: string }> = [];
  const noopT = ((key: string) => key) as unknown as import('i18next').TFunction;
  const entries = buildParticipantContextMenu({
    target: { kind: 'live', clickedUuid: liveP.uuid },
    selectedParticipants: [liveP],
    flags: resolveParticipantSelectionFlags([liveP]),
    canControl: true,
    canDragToSlot: false,
    totalSlots: 8,
    busy: false,
    otherRooms: rooms,
    t: noopT,
    onBatchAction: () => {},
    onRequestDisconnect: () => {},
    onBatchTransfer: (uuids, alias, role) => {
      transfers.push({ uuids, alias, role });
    },
    onOpenProperties: () => {},
  });

  const moveSub = entries.find((e) => e.id === 'move-conf-sub');
  assert.ok(moveSub && moveSub.kind !== 'header' && moveSub.kind !== 'divider');
  assert.equal(moveSub.children?.length, 2);

  const firstChild = moveSub.children![0];
  assert.ok(firstChild && firstChild.kind !== 'header' && firstChild.kind !== 'divider');
  // Active room VMR_2 must sort ahead of standby VMR_3
  assert.equal(firstChild.id, 'tx-active-hostonly');
  assert.ok(firstChild.hint?.includes('participants.ctx.roomStatusLive'));
  assert.ok(firstChild.hint?.includes('2'));
  firstChild.onSelect?.();
  assert.deepEqual(transfers[0], { uuids: ['u-live-1'], alias: '20500201', role: 'chair' });
});


