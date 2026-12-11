import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedProxyNode, shouldAuditProxyAction } from '../server/src/domain/proxyPolicy.ts';

test('isAllowedProxyNode permits configured management, fallback, and worker hosts', () => {
  const base = {
    managementHost: '10.10.0.10',
    fallbackNodes: ['10.10.0.20', 'pexip.internal.local'],
    knownWorkerIps: ['10.10.0.30'],
    workers: [{ name: 'w1', address: '10.10.0.31' }],
    mgmtConfigured: true,
  };

  assert.equal(isAllowedProxyNode({ ...base, host: '10.10.0.10' }), true);
  assert.equal(isAllowedProxyNode({ ...base, host: '10.10.0.20' }), true);
  assert.equal(isAllowedProxyNode({ ...base, host: 'PEXIP.INTERNAL.LOCAL' }), true);
  assert.equal(isAllowedProxyNode({ ...base, host: '10.10.0.30' }), true);
  assert.equal(isAllowedProxyNode({ ...base, host: '10.10.0.31' }), true);
  assert.equal(isAllowedProxyNode({ ...base, host: '10.10.0.99' }), false);
});

test('isAllowedProxyNode blocks SSRF targets, octal/hex IPs, metadata, IPv6 loopback, and bad ports in standalone fallback mode', () => {
  const standalone = {
    managementHost: '',
    fallbackNodes: [],
    knownWorkerIps: [],
    workers: [],
    mgmtConfigured: false,
    allowFallback: true,
  };

  const blocked = [
    '127.0.0.1',
    '127.0.0.1:443',
    'localhost',
    'foo.localhost',
    '169.254.169.254',
    '0.0.0.0',
    '2130706433',
    '0x7f000001',
    '0177.0.0.1',
    '[::1]',
    '[::ffff:127.0.0.1]',
    '[::ffff:169.254.169.254]',
    '[fe80::1]',
    '[fc00::1]',
    '10.10.0.50:22',
    '10.10.0.50:6379',
    '10.10.0.50/../evil',
    '10.10.0.50@evil.com',
  ];

  for (const host of blocked) {
    assert.equal(isAllowedProxyNode({ ...standalone, host }), false, `expected ${host} to be blocked`);
  }

  assert.equal(isAllowedProxyNode({ ...standalone, host: '10.10.0.50' }), true);
  assert.equal(isAllowedProxyNode({ ...standalone, host: '10.10.0.50:443' }), true);
  assert.equal(isAllowedProxyNode({ ...standalone, host: '10.10.0.50:8443' }), true);
  assert.equal(isAllowedProxyNode({ ...standalone, host: '10.10.0.50', allowFallback: false }), false);
});

test('shouldAuditProxyAction filters silent WebRTC/token paths but audits control actions', () => {
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/request_token'), false);
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/refresh_token'), false);
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/calls/123/ack'), false);
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/participants/abc/disconnect'), true);
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/transform_layout'), true);
  assert.equal(shouldAuditProxyAction('/api/client/v2/conferences/room1/lock'), true);
});
