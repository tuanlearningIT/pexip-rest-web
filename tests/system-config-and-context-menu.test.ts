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
import type { PexipParticipant } from '../src/types/layout.ts';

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
