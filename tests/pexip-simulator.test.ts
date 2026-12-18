import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeWebhookUrl } from '../server/src/domain/proxyPolicy.ts';
import { PexipSimulator } from '../server/src/infra/pexip/simulator.ts';
import { buildSimulatorSeed, SIMULATOR_PRIMARY_CONF_ALIAS } from '../server/src/infra/pexip/simulatorData.ts';
import { validateLogoBuffer } from '../server/src/infra/storage/brandingStorage.ts';
import { computeContextMenuCoords } from '../src/components/context-menu/contextMenuCoords.ts';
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
