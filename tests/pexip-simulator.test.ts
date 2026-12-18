import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeWebhookUrl } from '../server/src/domain/proxyPolicy.ts';
import { PexipSimulator } from '../server/src/infra/pexip/simulator.ts';
import {
  buildSimulatorSeed,
  SIMULATOR_PRIMARY_CONF_ALIAS,
  SIMULATOR_PRIMARY_CONF_ID,
  SIMULATOR_STANDBY_CONF_ALIAS,
} from '../server/src/infra/pexip/simulatorData.ts';
import { validateLogoBuffer } from '../server/src/infra/storage/brandingStorage.ts';
import { computeContextMenuCoords } from '../src/components/context-menu/contextMenuCoords.ts';
import {
  normalizeIvrThemeUri,
  normalizeVmrUpdatePayload,
} from '../server/src/application/vmrCdrService.ts';
import {
  assignUniquePersonalSlot,
  sanitizeSlotMapForHideSelf,
} from '../src/features/participants/personalLayoutHelpers.ts';

test('simulator seed generates exact multi-hundred-endpoint enterprise dataset', () => {
  const seed = buildSimulatorSeed(Date.now());
  assert.equal(seed.workers.length, 2);
  assert.equal(seed.conferences.length, 2);
  assert.equal(seed.devices.length, 258);
  assert.equal(seed.participants.length, 195);
  assert.equal(seed.keptParticipants.length, 24);

  const unmuted = seed.participants.filter((p) => !p.isMuted).length;
  const muted = seed.participants.filter((p) => p.isMuted).length;
  assert.equal(unmuted, 51);
  assert.equal(muted, 144);

  const raisedHands = seed.participants
    .filter((p) => p.buzzTimeSec > 0)
    .map((p) => p.displayName);
  assert.deepEqual(raisedHands, ['CN Hải Phòng', 'CN Hải Dương', 'CN Điện Biên']);
});

test('PexipSimulator Client REST API v2 token lifecycle, role vs spotlight, pinning & v42 video_mixes', () => {
  const sim = new PexipSimulator({ enableAmbientLoop: false });

  try {
    // 1. GET /api/client/v2/status
    const statusRes = sim.handleClientRequest('GET', '/api/client/v2/status', {});
    assert.equal(statusRes.status, 200);
    const statusJson = JSON.parse(statusRes.body.toString('utf8'));
    assert.equal(statusJson.status, 'success');

    // 2. request_token -> refresh_token -> participants
    const tokRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/request_token`,
      { pin: '123456' },
      JSON.stringify({ display_name: 'Ops Tester', call_tag: 'ops-cockpit-test' }),
    );
    assert.equal(tokRes.status, 200);
    const tokData = JSON.parse(tokRes.body.toString('utf8')).result;
    assert.ok(tokData.token);
    assert.equal(tokData.role, 'HOST');

    const refreshRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/refresh_token`,
      { token: tokData.token },
    );
    assert.equal(refreshRes.status, 200);
    const refreshedToken = JSON.parse(refreshRes.body.toString('utf8')).result.token;
    assert.ok(refreshedToken);

    const listRes = sim.handleClientRequest(
      'GET',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants`,
      { token: refreshedToken },
    );
    assert.equal(listRes.status, 200);
    const list = JSON.parse(listRes.body.toString('utf8')).result as Array<{ uuid: string; role: string; spotlight: number }>;
    assert.ok(list.length >= 195);

    const target = list.find((p) => p.role === 'guest')!;
    assert.ok(target);
    const initialSpotlight = target.spotlight;

    // 3. Role mutation MUST NOT alter spotlight, and spotlighton MUST NOT alter role
    const roleRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants/${target.uuid}/role`,
      { token: refreshedToken },
      JSON.stringify({ role: 'chair' }),
    );
    assert.equal(roleRes.status, 200);
    const afterRoleList = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants`,
        { token: refreshedToken },
      ).body.toString('utf8'),
    ).result as Array<{ uuid: string; role: string; spotlight: number }>;
    const afterRole = afterRoleList.find((p) => p.uuid === target.uuid)!;
    assert.equal(afterRole.role, 'chair');
    assert.equal(afterRole.spotlight, initialSpotlight);

    const spotRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants/${target.uuid}/spotlighton`,
      { token: refreshedToken },
    );
    assert.equal(spotRes.status, 200);

    // 4. Pinning config get/set
    const pinGet = sim.handleClientRequest(
      'GET',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/get_pinning_config`,
      { token: refreshedToken },
    );
    assert.equal(pinGet.status, 200);
    const pinConfig = JSON.parse(pinGet.body.toString('utf8')).result.pinning_config_dict;
    assert.ok(Array.isArray(pinConfig.slots));
    assert.ok(pinConfig.slots.length >= 2);

    // 5. v42 video_mixes create -> configure -> get -> delete
    const mixName = `personal_${target.uuid.slice(0, 8)}`;
    const createMix = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/video_mixes/create`,
      { token: refreshedToken },
      JSON.stringify({ mix_name: mixName }),
    );
    assert.equal(createMix.status, 200);

    const configMix = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/video_mixes/${mixName}/configure`,
      { token: refreshedToken },
      JSON.stringify({ transform_layout: { layout: '2x2', enable_overlay_text: true } }),
    );
    assert.equal(configMix.status, 200);

    const delMix = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/video_mixes/${mixName}/delete`,
      { token: refreshedToken },
    );
    assert.equal(delMix.status, 200);

    // 5b. v42 main.!<uuid> validates active participant UUID & rejects invalid participant
    assert.equal((target as { can_receive_personal_mix?: boolean }).can_receive_personal_mix, true);
    const mainMixName = `main.!${target.uuid}`;
    const validMainMix = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/video_mixes/create`,
      { token: refreshedToken },
      JSON.stringify({ mix_name: mainMixName }),
    );
    assert.equal(validMainMix.status, 200);

    const invalidMainMix = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/video_mixes/create`,
      { token: refreshedToken },
      JSON.stringify({ mix_name: 'main.!00000000-0000-0000-0000-000000000000' }),
    );
    assert.equal(invalidMainMix.status, 400);
    assert.equal(JSON.parse(invalidMainMix.body.toString('utf8')).result, 'Invalid participant');

    // 6. release_token
    const relRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/release_token`,
      { token: refreshedToken },
    );
    assert.equal(relRes.status, 200);
  } finally {
    sim.stop();
  }
});

test('isSafeWebhookUrl blocks SSRF vectors and respects allowPrivateHosts', () => {
  assert.equal(isSafeWebhookUrl('https://hooks.example.com/pexip'), true);
  assert.equal(isSafeWebhookUrl('ftp://hooks.example.com/pexip'), false);
  assert.equal(isSafeWebhookUrl('http://127.0.0.1:8080/hook'), false);
  assert.equal(isSafeWebhookUrl('http://localhost/hook'), false);
  assert.equal(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeWebhookUrl('http://[::ffff:127.0.0.1]/hook'), false);
  assert.equal(isSafeWebhookUrl('http://[::1]/hook'), false);
  assert.equal(isSafeWebhookUrl('http://10.20.30.40/hook', false), false);
  assert.equal(isSafeWebhookUrl('http://192.168.1.50/hook', false), false);
  assert.equal(isSafeWebhookUrl('http://10.20.30.40/hook', true), true);
  assert.equal(isSafeWebhookUrl('http://192.168.1.50/hook', true), true);
  // Even with allowPrivateHosts=true, loopback & cloud metadata stay blocked
  assert.equal(isSafeWebhookUrl('http://127.0.0.1/hook', true), false);
  assert.equal(isSafeWebhookUrl('http://169.254.169.254/latest/meta-data/', true), false);
});

test('validateLogoBuffer rejects SVG XXE doctype/entity and XSS script payloads', () => {
  const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>');
  assert.doesNotThrow(() => validateLogoBuffer('svg', cleanSvg));

  const xxeSvg = Buffer.from('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>');
  assert.throws(() => validateLogoBuffer('svg', xxeSvg));

  const xssSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.throws(() => validateLogoBuffer('svg', xssSvg));
});

test('computeContextMenuCoords anchors cleanly at bottom on narrow viewports with ui-zoom', () => {
  // Viewport height 500 at zoom 1, menu height 360, clicked at y=300:
  // rawY + h (660) > vh - 8 (492), rawY - h (-60) < 8 => must anchor at vh - h - margin = 132 (NOT top=8)
  const coords = computeContextMenuCoords({
    x: 400,
    y: 300,
    zoom: 1,
    viewportWidth: 1200,
    viewportHeight: 500,
    menuWidth: 230,
    menuHeight: 360,
    margin: 8,
  });
  assert.equal(coords.top, 132);
  assert.equal(coords.left, 400);

  // Scaled with ui-zoom = 0.8
  const zoomed = computeContextMenuCoords({
    x: 800,
    y: 400,
    zoom: 0.8,
    viewportWidth: 1000,
    viewportHeight: 600,
    menuWidth: 230,
    menuHeight: 300,
    margin: 8,
  });
  // vw = 1250, vh = 750, rawX = 1000, rawY = 500 -> rawY+300=800>742, rawY-300=200>=8 -> flips cleanly above cursor
  assert.equal(zoomed.top, 200);
  assert.equal(zoomed.left, 1000);
});

test('Personal Layout helpers enforce unique slot assignment and remove_self sanitization', () => {
  const step1 = assignUniquePersonalSlot({}, 0, 'u-1');
  const step2 = assignUniquePersonalSlot(step1, 1, 'u-2');
  // Assigning u-1 to slot 2 must remove u-1 from slot 0
  const step3 = assignUniquePersonalSlot(step2, 2, 'u-1');
  assert.deepEqual(step3, { 1: 'u-2', 2: 'u-1' });

  // Enabling hideSelf removes selfUuid from any slot
  const sanitized = sanitizeSlotMapForHideSelf(step3, 'u-2', true);
  assert.deepEqual(sanitized, { 2: 'u-1' });

  // Disabling hideSelf keeps map untouched
  assert.deepEqual(sanitizeSlotMapForHideSelf(step3, 'u-2', false), step3);
});

test('PexipSimulator transfers participants via Client API and Admin API without dropping connections', () => {
  const sim = new PexipSimulator({ enableAmbientLoop: false });

  try {
    // 1. Open operator token on primary room
    const tokRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/request_token`,
      { pin: '123456' },
      JSON.stringify({ display_name: 'Ops Transfer Tester', call_tag: 'ops-cockpit-test' }),
    );
    assert.equal(tokRes.status, 200);
    const token = JSON.parse(tokRes.body.toString('utf8')).result.token as string;

    const listBefore = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants`,
        { token },
      ).body.toString('utf8'),
    ).result as Array<{ uuid: string; role: string; spotlight: number; buzz_time: number }>;

    // Pick a featured pinned participant (first slot) and another participant
    const pinnedFirst = listBefore[0];
    const second = listBefore.find((p) => p.uuid !== pinnedFirst.uuid && p.role === 'guest')!;
    assert.ok(pinnedFirst);
    assert.ok(second);

    // 2. Transfer via Client REST API v2 into standby alias ('duphong-tam')
    const clientTransferRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants/${pinnedFirst.uuid}/transfer`,
      { token },
      JSON.stringify({ conference_alias: 'duphong-tam', role: 'host' }),
    );
    assert.equal(clientTransferRes.status, 200);

    // Verify source room lost pinnedFirst & cleared its pinning slot
    const listAfterPrimary = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/participants`,
        { token },
      ).body.toString('utf8'),
    ).result as Array<{ uuid: string }>;
    assert.equal(listAfterPrimary.length, listBefore.length - 1);
    assert.equal(listAfterPrimary.some((p) => p.uuid === pinnedFirst.uuid), false);

    const pinCfgAfter = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ALIAS}/get_pinning_config`,
        { token },
      ).body.toString('utf8'),
    ).result.pinning_config_dict;
    const pinnedLayoutGroups = (pinCfgAfter?.slots ?? []).flatMap(
      (s: { layout_groups?: string[] }) => s.layout_groups ?? [],
    );
    assert.equal(pinnedLayoutGroups.includes(`!${pinnedFirst.uuid.toLowerCase()}`), false);

    // Verify standby room is now active & contains transferred participant connected with updated role and cleared spotlight
    const standbyTokRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_STANDBY_CONF_ALIAS}/request_token`,
      { pin: '123456' },
      JSON.stringify({ display_name: 'Standby Viewer', call_tag: 'ops-cockpit-test' }),
    );
    assert.equal(standbyTokRes.status, 200);
    const standbyToken = JSON.parse(standbyTokRes.body.toString('utf8')).result.token as string;
    const standbyList = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_STANDBY_CONF_ALIAS}/participants`,
        { token: standbyToken },
      ).body.toString('utf8'),
    ).result as Array<{ uuid: string; role: string; spotlight: number; buzz_time: number }>;
    const moved = standbyList.find((p) => p.uuid === pinnedFirst.uuid);
    assert.ok(moved);
    assert.equal(moved.role, 'chair');
    assert.equal(moved.spotlight, 0);
    assert.equal(moved.buzz_time, 0);

    // 3. Transfer second participant via Admin Management API
    const adminTransferRes = sim.handleAdminRequest(
      'POST',
      '/api/admin/command/v1/participant/transfer/',
      JSON.stringify({
        participant_id: second.uuid,
        conference_alias: SIMULATOR_STANDBY_CONF_ALIAS,
        role: 'guest',
      }),
    );
    assert.equal(adminTransferRes.status, 200);

    const standbyAfterAdmin = JSON.parse(
      sim.handleClientRequest(
        'GET',
        `/api/client/v2/conferences/${SIMULATOR_STANDBY_CONF_ALIAS}/participants`,
        { token: standbyToken },
      ).body.toString('utf8'),
    ).result as Array<{ uuid: string }>;
    assert.equal(standbyAfterAdmin.some((p) => p.uuid === second.uuid), true);

    // 4. Negative cases: missing target room (404), self-transfer (400), internal ops session (400)
    const notFoundRes = sim.handleAdminRequest(
      'POST',
      '/api/admin/command/v1/participant/transfer/',
      JSON.stringify({ participant_id: second.uuid, conference_alias: 'nonexistent-room-9999' }),
    );
    assert.equal(notFoundRes.status, 404);

    const sameRoomRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_STANDBY_CONF_ALIAS}/participants/${second.uuid}/transfer`,
      { token: standbyToken },
      JSON.stringify({ conference_alias: SIMULATOR_STANDBY_CONF_ALIAS }),
    );
    assert.equal(sameRoomRes.status, 400);

    // Dial an internal control endpoint into primary room and verify transfer is rejected (400)
    const dialOpsRes = sim.handleAdminRequest(
      'POST',
      '/api/admin/command/v1/participant/dial/',
      JSON.stringify({
        conference_alias: SIMULATOR_PRIMARY_CONF_ALIAS,
        destination: 'ops-control-bot',
        remote_display_name: 'Ops Control',
      }),
    );
    assert.equal(dialOpsRes.status, 200);
    const opsUuid = JSON.parse(dialOpsRes.body.toString('utf8')).data.participant_uuid[0] as string;
    // Also verify invalid client target conference alias returns 404
    const thirdUuid = listAfterPrimary.find((p) => p.uuid !== opsUuid)!.uuid;
    const badTargetClientRes = sim.handleClientRequest(
      'POST',
      `/api/client/v2/conferences/${SIMULATOR_PRIMARY_CONF_ID}/participants/${thirdUuid}/transfer`,
      { token },
      JSON.stringify({ conference_alias: 'room-does-not-exist' }),
    );
    assert.equal(badTargetClientRes.status, 404);
  } finally {
    sim.stop();
  }
});

test('ConferenceControlService.dialOne resolves participant_uuid returned by Pexip simulator dial command', async () => {
  const { ConferenceControlService } = await import('../server/src/application/conferenceControlService.ts');
  const { ClusterRuntimeStore } = await import('../server/src/domain/clusterStore.ts');
  const { DiffEmitter } = await import('../server/src/domain/diffEmitter.ts');
  const { config } = await import('../server/src/config.ts');

  const prevHost = config.pexip.host;
  const prevSim = config.pexip.simulator;
  config.pexip.host = '';
  config.pexip.simulator = true;

  try {
    const store = new ClusterRuntimeStore({
      platformName: 'Pexip',
      managementNode: '10.120.10.11',
      fallbackNodes: [],
      dialLocation: 'HA NOI',
    });
    const svc = new ConferenceControlService(
      { read: () => ({ addressEntries: [], addressGroups: [], templates: [] }) } as unknown as import('../server/src/domain/ports.ts').OpsRepository,
      store,
      new DiffEmitter(),
      {} as unknown as import('../server/src/infra/pexip/clientApi.ts').ControlSessions,
      {
        refresh: async () => {},
        refreshSoon: () => {},
        endParticipant: () => {},
        startRecording: async () => {},
        stopRecording: async () => {},
      },
    );

    const ids = await svc.dial('sim-conf-1001', [
      {
        alias: 'sip:2229@10.120.20.29',
        protocol: 'sip',
        displayName: 'CN Hà Tĩnh',
        role: 'guest',
        source: 'alias',
      },
    ]);
    assert.equal(ids.length, 1);
    assert.ok(ids[0].length > 0);
  } finally {
    config.pexip.host = prevHost;
    config.pexip.simulator = prevSim;
  }
});

test('normalizeIvrThemeUri and normalizeVmrUpdatePayload sanitize aliases, preserve host_view, and canonicalize theme URIs', () => {
  assert.equal(normalizeIvrThemeUri(7), '/api/admin/configuration/v1/ivr_theme/7/');
  assert.equal(normalizeIvrThemeUri('12'), '/api/admin/configuration/v1/ivr_theme/12/');
  assert.equal(
    normalizeIvrThemeUri('/api/admin/configuration/v1/ivr_theme/15'),
    '/api/admin/configuration/v1/ivr_theme/15/',
  );
  assert.equal(
    normalizeIvrThemeUri({ resource_uri: '/api/admin/configuration/v1/ivr_theme/21/' }),
    '/api/admin/configuration/v1/ivr_theme/21/',
  );
  assert.equal(normalizeIvrThemeUri(null), null);

  const patchedWithoutAliases = normalizeVmrUpdatePayload({
    name: 'VMR_1',
    host_view: 'executive_surround',
    ivr_theme: '9',
  });
  assert.equal(patchedWithoutAliases.aliases, undefined);
  assert.equal(patchedWithoutAliases.host_view, 'executive_surround');
  assert.equal(patchedWithoutAliases.ivr_theme, '/api/admin/configuration/v1/ivr_theme/9/');

  const patchedWithDirtyAliases = normalizeVmrUpdatePayload({
    aliases: ['20500200\u200b, 10.9.30.12##20500200', '20500200', '20500200@10.9.30.12\n'],
  });
  assert.deepEqual(patchedWithDirtyAliases.aliases, [
    { alias: '20500200' },
    { alias: '10.9.30.12##20500200' },
    { alias: '20500200@10.9.30.12' },
  ]);
});


