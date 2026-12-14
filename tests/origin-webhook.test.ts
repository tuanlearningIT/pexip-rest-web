import assert from 'node:assert/strict';
import type http from 'node:http';
import test from 'node:test';
import { SESSION_COOKIE } from '../server/src/application/auth/cookie.ts';
import { normalizeVmrCreatePayload, normalizeVmrUpdatePayload, VmrCdrService } from '../server/src/application/vmrCdrService.ts';
import { ClusterRuntimeStore } from '../server/src/domain/clusterStore.ts';
import { assertSafeOrigin, isAllowedOrigin } from '../server/src/http/originPolicy.ts';
import { validateLogoBuffer } from '../server/src/infra/storage/brandingStorage.ts';
import { extractCustomLayoutsFromZip } from '../server/src/infra/zip/extractCustomLayouts.ts';
import { clientIp } from '../shared/node/http.ts';

function mockReq(overrides: {
  method?: string;
  headers?: Record<string, string | undefined>;
  remoteAddress?: string;
}): http.IncomingMessage {
  return {
    method: overrides.method ?? 'POST',
    headers: overrides.headers ?? {},
    socket: { remoteAddress: overrides.remoteAddress ?? '10.0.0.5' },
  } as unknown as http.IncomingMessage;
}

test('originPolicy blocks cross-origin cookie-authenticated mutations and WebSockets, allows same-origin and allowlisted origins', () => {
  const cookieHeader = `${SESSION_COOKIE}=tok_abc`;

  // Same-origin POST -> allowed
  const sameOriginReq = mockReq({
    method: 'POST',
    headers: { host: 'ops.example.local:3000', origin: 'https://ops.example.local:3000', cookie: cookieHeader },
  });
  assert.equal(isAllowedOrigin(sameOriginReq), true);
  assert.doesNotThrow(() => assertSafeOrigin(sameOriginReq));

  // Cross-origin POST -> rejected with 403
  const crossOriginReq = mockReq({
    method: 'POST',
    headers: { host: 'ops.example.local:3000', origin: 'https://evil.attacker', cookie: cookieHeader },
  });
  assert.equal(isAllowedOrigin(crossOriginReq), false);
  assert.throws(() => assertSafeOrigin(crossOriginReq), (err: unknown) => (err as { status?: number }).status === 403);

  // Explicit ALLOWED_ORIGINS entry -> allowed
  assert.equal(isAllowedOrigin(crossOriginReq, { allowedOrigins: ['https://evil.attacker'] }), true);

  // GET request is not mutating -> assertSafeOrigin allows
  const getReq = mockReq({
    method: 'GET',
    headers: { host: 'ops.example.local:3000', origin: 'https://evil.attacker', cookie: cookieHeader },
  });
  assert.doesNotThrow(() => assertSafeOrigin(getReq));

  // WebSocket upgrade from untrusted origin (even without cookie) -> rejected
  const wsBadOrigin = mockReq({
    method: 'GET',
    headers: { host: 'ops.example.local:3000', origin: 'https://evil.attacker' },
  });
  assert.equal(isAllowedOrigin(wsBadOrigin, { requireForWebSocket: true }), false);

  // Null origin -> rejected
  const nullOrigin = mockReq({
    method: 'POST',
    headers: { host: 'ops.example.local:3000', origin: 'null', cookie: cookieHeader },
  });
  assert.equal(isAllowedOrigin(nullOrigin), false);
});

test('clientIp ignores spoofed X-Forwarded-For unless trustProxy is enabled', () => {
  const req = mockReq({
    headers: { 'x-forwarded-for': '127.0.0.1, 203.0.113.9' },
    remoteAddress: '10.20.30.40',
  });
  assert.equal(clientIp(req, false), '10.20.30.40');
  assert.equal(clientIp(req, true), '127.0.0.1');

  const badHeaderReq = mockReq({
    headers: { 'x-forwarded-for': 'not-an-ip' },
    remoteAddress: '10.20.30.40',
  });
  assert.equal(clientIp(badHeaderReq, true), '10.20.30.40');
});

test('validateLogoBuffer enforces magic bytes for PNG/JPEG/WEBP and blocks XSS in SVG', () => {
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const validWebp = Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'ascii');
  const validSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="4"/></svg>');

  assert.doesNotThrow(() => validateLogoBuffer('png', validPng));
  assert.doesNotThrow(() => validateLogoBuffer('jpg', validJpg));
  assert.doesNotThrow(() => validateLogoBuffer('webp', validWebp));
  assert.doesNotThrow(() => validateLogoBuffer('svg', validSvg));

  // Spoofed binary/text claiming to be PNG/JPEG/WEBP
  assert.throws(() => validateLogoBuffer('png', Buffer.from('MZ fake executable')));
  assert.throws(() => validateLogoBuffer('jpg', Buffer.from('<html>not jpg</html>')));
  assert.throws(() => validateLogoBuffer('webp', Buffer.from('RIFF1234AVI ')));

  // Malicious SVGs
  assert.throws(() => validateLogoBuffer('svg', Buffer.from('<svg><script>alert(1)</script></svg>')));
  assert.throws(() => validateLogoBuffer('svg', Buffer.from('<svg onload="fetch(1)"></svg>')));
  assert.throws(() => validateLogoBuffer('svg', Buffer.from('<svg><a href="javascript:alert(1)">x</a></svg>')));
  assert.throws(() => validateLogoBuffer('svg', Buffer.from('<html>not svg</html>')));
});

test('VMR payload normalization rejects invalid call rates and accepts clean payloads', () => {
  const valid = normalizeVmrCreatePayload({
    name: 'Boardroom 1',
    aliases: ['boardroom-1', '1001'],
    max_callrate_in: 2048,
    max_callrate_out: '4096',
    service_type: 'conference',
  });
  assert.equal(valid.name, 'Boardroom 1');
  assert.equal(valid.max_callrate_in, 2048);
  assert.equal(valid.max_callrate_out, 4096);

  assert.throws(() => normalizeVmrCreatePayload({ name: 'Bad', max_callrate_in: 'abc' }));
  assert.throws(() => normalizeVmrCreatePayload({ name: 'Bad', max_callrate_in: -100 }));
  assert.throws(() => normalizeVmrCreatePayload({ name: 'Bad', max_callrate_out: 999_999 }));
  assert.throws(() => normalizeVmrUpdatePayload({ max_callrate_in: 10 }));
  assert.throws(() => normalizeVmrUpdatePayload({ service_type: 'invalid' }));

  const cleared = normalizeVmrUpdatePayload({ max_callrate_in: null, max_callrate_out: '' });
  assert.equal(cleared.max_callrate_in, null);
  assert.equal(cleared.max_callrate_out, null);
});

test('extractCustomLayoutsFromZip rejects ZIP64 sentinel headers explicitly', () => {
  // Minimal buffer with local header signature + EOCD containing ZIP64 totalEntries sentinel 0xffff
  const buf = Buffer.alloc(64);
  buf.writeUInt32LE(0x04034b50, 0); // local header signature
  const eocdOffset = 42;
  buf.writeUInt32LE(0x06054b50, eocdOffset); // EOCD signature
  buf.writeUInt16LE(0xffff, eocdOffset + 10); // ZIP64 totalEntries sentinel

  assert.throws(() => extractCustomLayoutsFromZip(buf), /ZIP64/i);
});

test('VmrCdrService rejects non-numeric VMR IDs on update and delete', async () => {
  const store = new ClusterRuntimeStore({
    platformName: 'Pexip',
    managementNode: '',
    fallbackNodes: [],
    dialLocation: '',
  });
  const svc = new VmrCdrService(store, () => {});
  await assert.rejects(() => svc.updateVmr('../admin', { name: 'x' }), /ID VMR không hợp lệ/);
  await assert.rejects(() => svc.deleteVmr('../admin'), /ID VMR không hợp lệ/);
  await assert.rejects(() => svc.deleteVmr('abc123'), /ID VMR không hợp lệ/);
});
